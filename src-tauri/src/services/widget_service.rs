use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::widget::{
    CreateWidgetInput, DesktopWidget, UpdateWidgetInput, DEFAULT_WIDGET_HEIGHT,
    DEFAULT_WIDGET_WIDTH, MAIN_WIDGET_ID, MAIN_WIDGET_LABEL, MIN_WIDGET_HEIGHT, MIN_WIDGET_WIDTH,
};
use crate::models::window_mode::WindowMode;
use crate::services::preferences_service;

const MAX_WIDGET_NAME_LEN: usize = 60;
const WIDGET_OFFSET_PX: i32 = 36;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_widget_name(raw: &str) -> AppResult<String> {
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return Err(AppError::Validation("Widget name cannot be empty.".into()));
    }
    if normalized.chars().count() > MAX_WIDGET_NAME_LEN {
        return Err(AppError::Validation(format!(
            "Widget name must be {MAX_WIDGET_NAME_LEN} characters or fewer."
        )));
    }
    Ok(normalized)
}

fn validate_theme_override(raw: &str) -> AppResult<String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "light" => Ok("light".into()),
        "dark" => Ok("dark".into()),
        "system" => Ok("system".into()),
        other => Err(AppError::Validation(format!(
            "Invalid theme override '{other}'."
        ))),
    }
}

fn validate_accent_override(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    match trimmed.to_ascii_lowercase().as_str() {
        "sage" | "sky" | "sand" | "slate" => return Ok(trimmed.to_ascii_lowercase()),
        _ => {}
    }
    if trimmed.len() == 7
        && trimmed.starts_with('#')
        && trimmed[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        return Ok(trimmed.to_ascii_uppercase());
    }
    Err(AppError::Validation(format!(
        "Invalid accent override '{trimmed}'. Use sage, sky, sand, slate, or #RRGGBB."
    )))
}

fn validate_opacity_override(val: f64) -> AppResult<f64> {
    if !val.is_finite() {
        return Err(AppError::Validation(
            "Opacity must be a valid number.".into(),
        ));
    }
    Ok(val.clamp(0.45, 1.0))
}

fn resolve_existing_list_id(
    conn: &Connection,
    requested: Option<&str>,
) -> AppResult<Option<String>> {
    if let Some(id) = requested.filter(|s| !s.trim().is_empty()) {
        let exists: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
            [id],
            |row| row.get(0),
        )?;
        if exists {
            return Ok(Some(id.to_string()));
        }
        return Err(AppError::Validation(format!("List '{id}' does not exist.")));
    }
    let first: Option<String> = conn
        .query_row(
            "SELECT id FROM lists ORDER BY position ASC, created_at ASC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    Ok(first)
}

fn map_widget_row(row: &Row<'_>) -> rusqlite::Result<DesktopWidget> {
    let always_on_top = row.get::<_, i64>(8)? != 0;
    let mode_str: String = row.get(18)?;
    let window_mode =
        WindowMode::parse(&mode_str).unwrap_or_else(|| WindowMode::from_legacy_pin(always_on_top));
    let click_through = row.get::<_, i64>(19)? != 0;
    Ok(DesktopWidget {
        id: row.get(0)?,
        window_label: row.get(1)?,
        name: row.get(2)?,
        list_id: row.get(3)?,
        pos_x: row.get(4)?,
        pos_y: row.get(5)?,
        logical_width: row.get::<_, i64>(6)?.max(i64::from(MIN_WIDGET_WIDTH)) as u32,
        logical_height: row.get::<_, i64>(7)?.max(i64::from(MIN_WIDGET_HEIGHT)) as u32,
        always_on_top: window_mode.is_always_on_top(),
        window_mode,
        click_through,
        visible: row.get::<_, i64>(9)? != 0,
        restore_on_startup: row.get::<_, i64>(10)? != 0,
        theme_override: row.get(11)?,
        accent_override: row.get(12)?,
        opacity_override: row.get(13)?,
        background_config: crate::models::background::parse_background_config_opt(row.get(20)?),
        show_completed: row.get::<_, i64>(14)? != 0,
        sort_order: row.get(15)?,
        created_at: row.get(16)?,
        updated_at: row.get(17)?,
    })
}

const SELECT_WIDGET_COLS: &str = "
    id, window_label, name, list_id, pos_x, pos_y,
    logical_width, logical_height, always_on_top, visible,
    restore_on_startup, theme_override, accent_override, opacity_override,
    show_completed, sort_order, created_at, updated_at, window_mode, click_through,
    background_config_json
";

/// Idempotently seeds the default `'main'` widget from existing single-widget preferences
/// when the `desktop_widgets` table is empty. Never duplicates existing widgets.
pub fn ensure_default_widget(db: &Database) -> AppResult<DesktopWidget> {
    let prefs = preferences_service::get_preferences(db)?;
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let count: i64 =
        conn.query_row("SELECT COUNT(*) FROM desktop_widgets", [], |row| row.get(0))?;
    if count > 0 {
        let existing: Option<DesktopWidget> = conn
            .query_row(
                &format!(
                    "SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets ORDER BY CASE WHEN id = 'main' THEN 0 ELSE 1 END, sort_order ASC, created_at ASC LIMIT 1"
                ),
                [],
                map_widget_row,
            )
            .optional()?;
        if let Some(w) = existing {
            return Ok(w);
        }
    }

    let list_id = resolve_existing_list_id(&conn, Some(&prefs.selected_list_id))
        .unwrap_or_else(|_| resolve_existing_list_id(&conn, None).ok().flatten());
    let name = if prefs.list_title.trim().is_empty() {
        "Inbox".to_string()
    } else {
        prefs
            .list_title
            .trim()
            .chars()
            .take(MAX_WIDGET_NAME_LEN)
            .collect()
    };
    let width = prefs.window_width.max(MIN_WIDGET_WIDTH);
    let height = prefs.window_height.max(MIN_WIDGET_HEIGHT);

    let default_mode = WindowMode::from_legacy_pin(prefs.always_on_top);
    conn.execute(
        "
        INSERT OR IGNORE INTO desktop_widgets (
            id, window_label, name, list_id, pos_x, pos_y,
            logical_width, logical_height, always_on_top, window_mode, visible,
            restore_on_startup, theme_override, accent_override, opacity_override,
            show_completed, sort_order, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, 1, NULL, NULL, NULL, ?11, 0, ?12, ?12)
        ",
        params![
            MAIN_WIDGET_ID,
            MAIN_WIDGET_LABEL,
            name,
            list_id,
            prefs.window_x,
            prefs.window_y,
            i64::from(width),
            i64::from(height),
            if default_mode.is_always_on_top() {
                1_i64
            } else {
                0_i64
            },
            default_mode.as_str(),
            if prefs.show_completed { 1_i64 } else { 0_i64 },
            now
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets WHERE id = ?1"),
        [MAIN_WIDGET_ID],
        map_widget_row,
    )
    .map_err(Into::into)
}

pub fn list_widgets_conn(conn: &Connection) -> AppResult<Vec<DesktopWidget>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets ORDER BY sort_order ASC, created_at ASC, id ASC"
    ))?;
    let rows = stmt.query_map([], map_widget_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_widgets(db: &Database) -> AppResult<Vec<DesktopWidget>> {
    let conn = db.lock()?;
    list_widgets_conn(&conn)
}

pub fn get_widget(db: &Database, id_or_label: &str) -> AppResult<Option<DesktopWidget>> {
    let conn = db.lock()?;
    conn.query_row(
        &format!("SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets WHERE id = ?1 OR window_label = ?1 LIMIT 1"),
        [id_or_label],
        map_widget_row,
    )
    .optional()
    .map_err(Into::into)
}

pub fn create_widget(db: &Database, input: CreateWidgetInput) -> AppResult<DesktopWidget> {
    let name = validate_widget_name(&input.name)?;
    let theme_override = input
        .theme_override
        .as_deref()
        .map(validate_theme_override)
        .transpose()?;
    let accent_override = input
        .accent_override
        .as_deref()
        .map(validate_accent_override)
        .transpose()?;
    let opacity_override = input
        .opacity_override
        .map(validate_opacity_override)
        .transpose()?;
    let width = input
        .logical_width
        .unwrap_or(DEFAULT_WIDGET_WIDTH)
        .clamp(MIN_WIDGET_WIDTH, 1600);
    let height = input
        .logical_height
        .unwrap_or(DEFAULT_WIDGET_HEIGHT)
        .clamp(MIN_WIDGET_HEIGHT, 1600);
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();
    let short_id = &id[..8];
    let window_label = format!("widget-{short_id}");

    let conn = db.lock()?;
    let list_id = resolve_existing_list_id(&conn, input.list_id.as_deref())?;
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM desktop_widgets",
        [],
        |row| row.get(0),
    )?;

    let window_mode =
        WindowMode::resolve(input.window_mode, input.always_on_top, WindowMode::Normal);
    let click_through = input.click_through.unwrap_or(false);
    let background_config_json = input
        .background_config
        .as_ref()
        .map(crate::models::background::serialize_background_config)
        .transpose()?;
    conn.execute(
        "
        INSERT INTO desktop_widgets (
            id, window_label, name, list_id, pos_x, pos_y,
            logical_width, logical_height, always_on_top, window_mode, click_through, visible,
            restore_on_startup, theme_override, accent_override, opacity_override,
            background_config_json, show_completed, sort_order, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, 1, ?18, ?19, ?19)
        ",
        params![
            id,
            window_label,
            name,
            list_id,
            input.pos_x,
            input.pos_y,
            i64::from(width),
            i64::from(height),
            if window_mode.is_always_on_top() {
                1_i64
            } else {
                0_i64
            },
            window_mode.as_str(),
            if click_through { 1_i64 } else { 0_i64 },
            if input.visible.unwrap_or(true) {
                1_i64
            } else {
                0_i64
            },
            if input.restore_on_startup.unwrap_or(true) {
                1_i64
            } else {
                0_i64
            },
            theme_override,
            accent_override,
            opacity_override,
            background_config_json,
            next_order,
            now
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets WHERE id = ?1"),
        [&id],
        map_widget_row,
    )
    .map_err(Into::into)
}

pub fn update_widget(db: &Database, input: UpdateWidgetInput) -> AppResult<DesktopWidget> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let current: DesktopWidget = conn
        .query_row(
            &format!("SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets WHERE id = ?1"),
            [&input.id],
            map_widget_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Widget '{}' not found.", input.id)))?;

    let name = match input.name {
        Some(n) => validate_widget_name(&n)?,
        None => current.name,
    };
    let list_id = match input.list_id {
        Some(lid) => resolve_existing_list_id(&conn, Some(&lid))?,
        None => current.list_id,
    };
    let (pos_x, pos_y) = if input.clear_position.unwrap_or(false) {
        (None, None)
    } else {
        (input.pos_x.or(current.pos_x), input.pos_y.or(current.pos_y))
    };
    let logical_width = input
        .logical_width
        .unwrap_or(current.logical_width)
        .clamp(MIN_WIDGET_WIDTH, 1600);
    let logical_height = input
        .logical_height
        .unwrap_or(current.logical_height)
        .clamp(MIN_WIDGET_HEIGHT, 1600);
    let theme_override = if input.clear_theme_override.unwrap_or(false) {
        None
    } else {
        match input.theme_override {
            Some(t) => Some(validate_theme_override(&t)?),
            None => current.theme_override,
        }
    };
    let accent_override = if input.clear_accent_override.unwrap_or(false) {
        None
    } else {
        match input.accent_override {
            Some(a) => Some(validate_accent_override(&a)?),
            None => current.accent_override,
        }
    };
    let opacity_override = if input.clear_opacity_override.unwrap_or(false) {
        None
    } else {
        match input.opacity_override {
            Some(o) => Some(validate_opacity_override(o)?),
            None => current.opacity_override,
        }
    };
    let background_config_json = if input.clear_background_config.unwrap_or(false) {
        None
    } else {
        match input.background_config.as_ref() {
            Some(cfg) => Some(crate::models::background::serialize_background_config(cfg)?),
            None => current
                .background_config
                .as_ref()
                .map(crate::models::background::serialize_background_config)
                .transpose()?,
        }
    };

    let next_mode =
        WindowMode::resolve(input.window_mode, input.always_on_top, current.window_mode);
    let click_through = input.click_through.unwrap_or(current.click_through);
    conn.execute(
        "
        UPDATE desktop_widgets
        SET name = ?1, list_id = ?2, pos_x = ?3, pos_y = ?4,
            logical_width = ?5, logical_height = ?6,
            always_on_top = ?7, window_mode = ?8, click_through = ?9, visible = ?10, restore_on_startup = ?11,
            theme_override = ?12, accent_override = ?13, opacity_override = ?14,
            background_config_json = ?15, show_completed = ?16, updated_at = ?17
        WHERE id = ?18
        ",
        params![
            name,
            list_id,
            pos_x,
            pos_y,
            i64::from(logical_width),
            i64::from(logical_height),
            if next_mode.is_always_on_top() {
                1_i64
            } else {
                0_i64
            },
            next_mode.as_str(),
            if click_through { 1_i64 } else { 0_i64 },
            if input.visible.unwrap_or(current.visible) {
                1_i64
            } else {
                0_i64
            },
            if input
                .restore_on_startup
                .unwrap_or(current.restore_on_startup)
            {
                1_i64
            } else {
                0_i64
            },
            theme_override,
            accent_override,
            opacity_override,
            background_config_json,
            if input.show_completed.unwrap_or(current.show_completed) {
                1_i64
            } else {
                0_i64
            },
            now,
            input.id
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_WIDGET_COLS} FROM desktop_widgets WHERE id = ?1"),
        [&input.id],
        map_widget_row,
    )
    .map_err(Into::into)
}

/// Atomically updates global background preferences and clears all individual widget overrides
/// inside a single SQLite transaction so every widget inherits the new global background,
/// preserving visibility, window modes, click-through state, and Sticky Notes.
pub fn apply_background_to_all_widgets(
    db: &Database,
    config: Option<&crate::models::background::BackgroundConfig>,
) -> AppResult<(
    crate::models::preferences::AppPreferences,
    Vec<DesktopWidget>,
)> {
    let validated = config
        .map(crate::models::background::validate_background_config)
        .transpose()?;
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let mut prefs = crate::services::preferences_service::get_preferences_conn(&tx)?;
    prefs.background_config = validated;
    let saved_prefs =
        crate::services::preferences_service::write_preferences_conn(&tx, prefs, now)?;

    tx.execute(
        "UPDATE desktop_widgets SET background_config_json = NULL, updated_at = ?1",
        params![now],
    )?;
    tx.commit()?;
    drop(conn);

    let widgets = list_widgets(db)?;
    Ok((saved_prefs, widgets))
}

pub fn duplicate_widget(db: &Database, id: &str) -> AppResult<DesktopWidget> {
    let source = get_widget(db, id)?
        .ok_or_else(|| AppError::NotFound(format!("Widget '{id}' not found.")))?;
    let copy_name = {
        let candidate = format!("{} Copy", source.name);
        if candidate.chars().count() <= MAX_WIDGET_NAME_LEN {
            candidate
        } else {
            source.name.chars().take(MAX_WIDGET_NAME_LEN).collect()
        }
    };
    create_widget(
        db,
        CreateWidgetInput {
            name: copy_name,
            list_id: source.list_id,
            accent_override: source.accent_override,
            theme_override: source.theme_override,
            opacity_override: source.opacity_override,
            background_config: source.background_config,
            always_on_top: Some(source.window_mode.is_always_on_top()),
            window_mode: Some(source.window_mode),
            click_through: Some(false),
            visible: Some(true),
            restore_on_startup: Some(source.restore_on_startup),
            pos_x: source.pos_x.map(|x| x.saturating_add(WIDGET_OFFSET_PX)),
            pos_y: source.pos_y.map(|y| y.saturating_add(WIDGET_OFFSET_PX)),
            logical_width: Some(source.logical_width),
            logical_height: Some(source.logical_height),
        },
    )
}

/// Removes a widget configuration while preserving its list, tasks, and all history.
/// Protects the primary `'main'` host widget and refuses to delete the final remaining widget
/// so Dewdrop always remains recoverable.
pub fn delete_widget(db: &Database, id: &str) -> AppResult<()> {
    if id == MAIN_WIDGET_ID {
        return Err(AppError::Validation(
            "The main Dewdrop widget cannot be removed. Hide it instead if you want it out of sight."
                .into(),
        ));
    }
    let conn = db.lock()?;
    let total: i64 =
        conn.query_row("SELECT COUNT(*) FROM desktop_widgets", [], |row| row.get(0))?;
    if total <= 1 {
        return Err(AppError::Validation(
            "You must keep at least one widget. Hide it instead if you want it out of sight."
                .into(),
        ));
    }
    let deleted = conn.execute("DELETE FROM desktop_widgets WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!("Widget '{id}' not found.")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::list::CreateListInput;
    use crate::models::task::CreateTaskInput;
    use crate::services::{list_service, task_service};

    #[test]
    fn migrates_single_widget_preferences_idempotently_and_never_duplicates() {
        let db = Database::open_in_memory().expect("db");
        let first = ensure_default_widget(&db).expect("seed");
        assert_eq!(first.id, MAIN_WIDGET_ID);
        assert_eq!(first.window_label, MAIN_WIDGET_LABEL);

        let second = ensure_default_widget(&db).expect("idempotent");
        assert_eq!(second.id, MAIN_WIDGET_ID);
        assert_eq!(list_widgets(&db).expect("list").len(), 1);
    }

    #[test]
    fn creates_updates_duplicates_shares_lists_and_protects_last_widget() {
        let db = Database::open_in_memory().expect("db");
        let main = ensure_default_widget(&db).expect("main");
        let work = list_service::create_list(
            &db,
            CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("work");
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                list_id: Some(work.id.clone()),
                title: "Shared task".into(),
                ..Default::default()
            },
        )
        .expect("task");

        let w1 = create_widget(
            &db,
            CreateWidgetInput {
                name: "Work Board".into(),
                list_id: Some(work.id.clone()),
                accent_override: Some("sky".into()),
                theme_override: Some("dark".into()),
                opacity_override: Some(0.92),
                always_on_top: Some(true),
                ..Default::default()
            },
        )
        .expect("w1");
        assert!(w1.window_label.starts_with("widget-"));
        assert_eq!(w1.list_id.as_deref(), Some(work.id.as_str()));
        assert_eq!(w1.accent_override.as_deref(), Some("sky"));
        assert_eq!(w1.theme_override.as_deref(), Some("dark"));
        assert!(w1.always_on_top);

        // Duplicate shares the same list independently.
        let w2 = duplicate_widget(&db, &w1.id).expect("dup");
        assert_ne!(w2.id, w1.id);
        assert_ne!(w2.window_label, w1.window_label);
        assert_eq!(w2.list_id, w1.list_id);

        // Removing w2 must NOT delete the list or its tasks.
        delete_widget(&db, &w2.id).expect("delete w2");
        let tasks = task_service::list_tasks(&db).expect("tasks");
        assert!(tasks.iter().any(|t| t.id == task.id));

        // Reset appearance overrides back to global.
        let cleared = update_widget(
            &db,
            UpdateWidgetInput {
                id: w1.id.clone(),
                clear_accent_override: Some(true),
                clear_theme_override: Some(true),
                clear_opacity_override: Some(true),
                ..Default::default()
            },
        )
        .expect("clear overrides");
        assert_eq!(cleared.accent_override, None);
        assert_eq!(cleared.theme_override, None);
        assert_eq!(cleared.opacity_override, None);

        // Deleting the associated list nulls list_id without deleting the widget.
        list_service::delete_list(&db, &work.id).expect("delete list");
        let after = get_widget(&db, &w1.id).expect("get").expect("exists");
        assert_eq!(after.list_id, None);

        // Protect the main host widget even while secondary widgets exist.
        let main_err = delete_widget(&db, &main.id).expect_err("cannot delete main host");
        assert!(matches!(main_err, AppError::Validation(_)));

        // Secondary widgets can be removed cleanly without affecting main or task data.
        delete_widget(&db, &w1.id).expect("delete w1");
        assert_eq!(list_widgets(&db).expect("remaining").len(), 1);
    }

    #[test]
    fn transitions_window_modes_independently_and_keeps_legacy_pin_in_sync() {
        let db = Database::open_in_memory().expect("db");
        let main = ensure_default_widget(&db).expect("main");
        let secondary = create_widget(
            &db,
            CreateWidgetInput {
                name: "Desktop Tasks".into(),
                window_mode: Some(WindowMode::Desktop),
                ..Default::default()
            },
        )
        .expect("secondary");
        assert_eq!(secondary.window_mode, WindowMode::Desktop);
        assert!(!secondary.always_on_top);
        assert_eq!(main.window_mode, WindowMode::Normal);

        // Switching secondary to AlwaysOnTop sets always_on_top = true without touching main.
        let pinned = update_widget(
            &db,
            UpdateWidgetInput {
                id: secondary.id.clone(),
                window_mode: Some(WindowMode::AlwaysOnTop),
                ..Default::default()
            },
        )
        .expect("pin");
        assert_eq!(pinned.window_mode, WindowMode::AlwaysOnTop);
        assert!(pinned.always_on_top);
        assert_eq!(
            get_widget(&db, &main.id).unwrap().unwrap().window_mode,
            WindowMode::Normal
        );

        // Legacy always_on_top = false maps cleanly to Normal.
        let reset = update_widget(
            &db,
            UpdateWidgetInput {
                id: secondary.id.clone(),
                always_on_top: Some(false),
                ..Default::default()
            },
        )
        .expect("reset");
        assert_eq!(reset.window_mode, WindowMode::Normal);
        assert!(!reset.always_on_top);
    }

    #[test]
    fn click_through_is_independent_of_window_mode_and_resets_on_duplicate() {
        let db = Database::open_in_memory().expect("db");
        let w = create_widget(
            &db,
            CreateWidgetInput {
                name: "Ghost Board".into(),
                window_mode: Some(WindowMode::Desktop),
                click_through: Some(true),
                ..Default::default()
            },
        )
        .expect("create");
        assert!(w.click_through);
        assert_eq!(w.window_mode, WindowMode::Desktop);

        let moved = update_widget(
            &db,
            UpdateWidgetInput {
                id: w.id.clone(),
                window_mode: Some(WindowMode::AlwaysOnTop),
                ..Default::default()
            },
        )
        .expect("switch mode");
        assert_eq!(moved.window_mode, WindowMode::AlwaysOnTop);
        assert!(moved.click_through);

        // Duplicating a click-through widget creates an interactive copy to avoid accidental lockouts.
        let copy = duplicate_widget(&db, &w.id).expect("dup");
        assert!(!copy.click_through);
        assert_eq!(copy.window_mode, WindowMode::AlwaysOnTop);
    }

    #[test]
    fn apply_background_to_all_is_atomic_and_preserves_hidden_widgets() {
        let db = Database::open_in_memory().expect("db");
        ensure_default_widget(&db).unwrap();
        let initial_bg = crate::models::background::BackgroundConfig {
            version: 1,
            mode: crate::models::background::BackgroundMode::Solid,
            preset_id: Some("warm-sand".into()),
            solid_color: Some("#FBF7F0".into()),
            gradient_kind: None,
            gradient_angle: None,
            gradient_stops: None,
            glass_tint: None,
            glass_blur_px: None,
            opacity: 0.96,
            readability_overlay: 0.0,
            ..Default::default()
        };
        let hidden = create_widget(
            &db,
            CreateWidgetInput {
                name: "Hidden".into(),
                visible: Some(false),
                window_mode: Some(WindowMode::Desktop),
                background_config: Some(initial_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();

        // Inject a failure trigger on desktop_widgets UPDATE to prove preferences roll back too.
        {
            let conn = db.lock().unwrap();
            conn.execute(
                "CREATE TEMP TRIGGER fail_widget_bg BEFORE UPDATE ON desktop_widgets BEGIN SELECT RAISE(ABORT, 'injected failure'); END;",
                [],
            )
            .unwrap();
        }
        let target_bg = crate::models::background::BackgroundConfig {
            solid_color: Some("#181A1E".into()),
            preset_id: Some("graphite".into()),
            ..initial_bg.clone()
        };
        assert!(apply_background_to_all_widgets(&db, Some(&target_bg)).is_err());
        assert!(crate::services::preferences_service::get_preferences(&db)
            .unwrap()
            .background_config
            .is_none());
        assert_eq!(
            get_widget(&db, &hidden.id)
                .unwrap()
                .unwrap()
                .background_config,
            Some(initial_bg)
        );

        // Drop trigger and confirm atomic commit updates global prefs, clears widget overrides, and preserves hidden visibility + Desktop mode.
        {
            let conn = db.lock().unwrap();
            conn.execute("DROP TRIGGER fail_widget_bg", []).unwrap();
        }
        let (prefs, widgets) = apply_background_to_all_widgets(&db, Some(&target_bg)).unwrap();
        assert_eq!(prefs.background_config, Some(target_bg));
        let updated_hidden = widgets.into_iter().find(|w| w.id == hidden.id).unwrap();
        assert!(updated_hidden.background_config.is_none());
        assert!(!updated_hidden.visible);
        assert_eq!(updated_hidden.window_mode, WindowMode::Desktop);
    }
}
