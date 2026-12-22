use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::note::{
    CreateNoteInput, ListNotesPage, ListNotesQuery, SaveNoteContentInput, StickyNote,
    StickyNoteSummary, UpdateNoteInput, DEFAULT_NOTE_HEIGHT, DEFAULT_NOTE_WIDTH,
    MAX_NOTE_CONTENT_BYTES, MAX_NOTE_TITLE_CHARS, MIN_NOTE_HEIGHT, MIN_NOTE_WIDTH,
    NOTE_CONTENT_FORMAT_VERSION,
};
use crate::models::window_mode::WindowMode;

const VALID_COLORS: &[&str] = &[
    "sage",
    "yellow",
    "peach",
    "blush",
    "lavender",
    "sky",
    "mint",
    "warm_gray",
    "charcoal",
    "inherit",
];

use crate::models::preferences::AppPreferences;

/// Applies configured note defaults to any unspecified fields on a CreateNoteInput.
pub fn apply_default_note_prefs(
    mut input: CreateNoteInput,
    prefs: &AppPreferences,
) -> CreateNoteInput {
    input.color_preset = input
        .color_preset
        .or_else(|| Some(prefs.default_note_color.clone()));
    if input.theme_override.is_none() && prefs.default_note_theme != "system" {
        input.theme_override = Some(prefs.default_note_theme.clone());
    }
    input.font_size = input
        .font_size
        .or_else(|| Some(prefs.default_note_font_size.clone()));
    input.logical_width = input.logical_width.or(Some(prefs.default_note_width));
    input.logical_height = input.logical_height.or(Some(prefs.default_note_height));
    input.opacity = input.opacity.or(Some(prefs.default_note_opacity));
    input.always_on_top = input
        .always_on_top
        .or(Some(prefs.default_note_always_on_top));
    input.restore_on_startup = input
        .restore_on_startup
        .or(Some(prefs.restore_open_notes_on_startup));
    input
}

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn empty_note_document_json() -> String {
    r#"{"version":1,"blocks":[{"id":"b-1","type":"paragraph","spans":[{"text":""}]}]}"#.to_string()
}

pub fn validate_note_title(raw: &str) -> AppResult<String> {
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.chars().count() > MAX_NOTE_TITLE_CHARS {
        return Err(AppError::Validation(format!(
            "Note title must be {MAX_NOTE_TITLE_CHARS} characters or fewer."
        )));
    }
    Ok(normalized)
}

pub fn validate_color_preset(raw: &str) -> AppResult<String> {
    let normalized = raw.trim().to_ascii_lowercase();
    if VALID_COLORS.contains(&normalized.as_str()) {
        return Ok(normalized);
    }
    Err(AppError::Validation(format!(
        "Invalid note color preset '{raw}'."
    )))
}

pub fn validate_theme_override(raw: &str) -> AppResult<String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "light" => Ok("light".into()),
        "dark" => Ok("dark".into()),
        "system" => Ok("system".into()),
        other => Err(AppError::Validation(format!(
            "Invalid theme override '{other}'."
        ))),
    }
}

pub fn validate_font_size(raw: &str) -> AppResult<String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "sm" => Ok("sm".into()),
        "md" => Ok("md".into()),
        "lg" => Ok("lg".into()),
        other => Err(AppError::Validation(format!(
            "Invalid note font size '{other}'."
        ))),
    }
}

pub fn validate_window_label(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || !trimmed.starts_with("note-")
        || trimmed.len() <= 5
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::Validation(format!(
            "Invalid note window label '{raw}'. Note labels must start with 'note-'."
        )));
    }
    Ok(trimmed.to_string())
}

pub fn validate_opacity(val: f64) -> AppResult<f64> {
    if !val.is_finite() {
        return Err(AppError::Validation(
            "Opacity must be a valid number.".into(),
        ));
    }
    Ok(val.clamp(0.5, 1.0))
}

const MAX_BLOCKS: usize = 5000;
const MAX_SPANS_PER_BLOCK: usize = 200;

pub fn validate_content_json(raw: &str) -> AppResult<String> {
    if raw.len() > MAX_NOTE_CONTENT_BYTES {
        return Err(AppError::Validation(format!(
            "Note content exceeds maximum size of {MAX_NOTE_CONTENT_BYTES} bytes."
        )));
    }
    let parsed: serde_json::Value = serde_json::from_str(raw)
        .map_err(|err| AppError::Validation(format!("Invalid note document JSON: {err}")))?;
    let Some(obj) = parsed.as_object() else {
        return Err(AppError::Validation(
            "Note document must be a JSON object.".into(),
        ));
    };
    let version = obj.get("version").and_then(|v| v.as_i64()).unwrap_or(-1);
    if version != NOTE_CONTENT_FORMAT_VERSION {
        return Err(AppError::Validation(format!(
            "Unsupported note document version {version} (expected {NOTE_CONTENT_FORMAT_VERSION})."
        )));
    }
    let Some(blocks) = obj.get("blocks").and_then(|b| b.as_array()) else {
        return Err(AppError::Validation(
            "Note document must contain a 'blocks' array.".into(),
        ));
    };
    if blocks.is_empty() || blocks.len() > MAX_BLOCKS {
        return Err(AppError::Validation(format!(
            "Note document must contain between 1 and {MAX_BLOCKS} blocks."
        )));
    }
    let mut seen_ids = std::collections::HashSet::with_capacity(blocks.len());
    for block in blocks {
        let Some(b) = block.as_object() else {
            return Err(AppError::Validation(
                "Each note block must be a JSON object.".into(),
            ));
        };
        let Some(id) = b
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        else {
            return Err(AppError::Validation(
                "Each note block must have a non-empty string 'id'.".into(),
            ));
        };
        if !seen_ids.insert(id.to_string()) {
            return Err(AppError::Validation(format!(
                "Duplicate note block ID '{id}'."
            )));
        }
        let Some(btype) = b.get("type").and_then(|v| v.as_str()) else {
            return Err(AppError::Validation(
                "Each note block must have a string 'type'.".into(),
            ));
        };
        if !matches!(btype, "paragraph" | "bullet" | "numbered" | "checklist") {
            return Err(AppError::Validation(format!(
                "Unsupported note block type '{btype}'."
            )));
        }
        if let Some(checked) = b.get("checked") {
            if !checked.is_boolean() {
                return Err(AppError::Validation(
                    "Block 'checked' field must be a boolean.".into(),
                ));
            }
        }
        let Some(spans) = b.get("spans").and_then(|v| v.as_array()) else {
            return Err(AppError::Validation(
                "Each note block must contain a 'spans' array.".into(),
            ));
        };
        if spans.is_empty() || spans.len() > MAX_SPANS_PER_BLOCK {
            return Err(AppError::Validation(format!(
                "Each note block must contain between 1 and {MAX_SPANS_PER_BLOCK} spans."
            )));
        }
        for span in spans {
            let Some(s) = span.as_object() else {
                return Err(AppError::Validation(
                    "Each note span must be a JSON object.".into(),
                ));
            };
            if s.get("text").and_then(|v| v.as_str()).is_none() {
                return Err(AppError::Validation(
                    "Each note span must have a string 'text' field.".into(),
                ));
            }
            for flag in ["bold", "italic", "underline", "strike"] {
                if let Some(val) = s.get(flag) {
                    if !val.is_boolean() {
                        return Err(AppError::Validation(format!(
                            "Span formatting flag '{flag}' must be a boolean."
                        )));
                    }
                }
            }
        }
    }
    Ok(raw.to_string())
}

pub fn extract_plain_text_from_validated_json(raw: &str) -> AppResult<String> {
    let parsed: serde_json::Value = serde_json::from_str(raw)
        .map_err(|err| AppError::Validation(format!("Invalid note document JSON: {err}")))?;
    let mut lines = Vec::new();
    if let Some(blocks) = parsed.get("blocks").and_then(|v| v.as_array()) {
        for b in blocks {
            let btype = b
                .get("type")
                .and_then(|v| v.as_str())
                .unwrap_or("paragraph");
            let checked = b.get("checked").and_then(|v| v.as_bool()).unwrap_or(false);
            let mut text = String::new();
            if let Some(spans) = b.get("spans").and_then(|v| v.as_array()) {
                for s in spans {
                    if let Some(t) = s.get("text").and_then(|v| v.as_str()) {
                        text.push_str(t);
                    }
                }
            }
            match btype {
                "checklist" => {
                    lines.push(format!("{} {text}", if checked { "[x]" } else { "[ ]" }))
                }
                "bullet" => lines.push(format!("• {text}")),
                _ => lines.push(text),
            }
        }
    }
    Ok(lines.join("\n").trim().to_string())
}

fn map_note_row(row: &Row<'_>) -> rusqlite::Result<StickyNote> {
    let always_on_top = row.get::<_, i64>(10)? != 0;
    let mode_str: String = row.get(22)?;
    let window_mode =
        WindowMode::parse(&mode_str).unwrap_or_else(|| WindowMode::from_legacy_pin(always_on_top));
    let click_through = row.get::<_, i64>(23)? != 0;
    Ok(StickyNote {
        id: row.get(0)?,
        window_label: row.get(1)?,
        title: row.get(2)?,
        content_json: row.get(3)?,
        content_text: row.get(4)?,
        content_format_version: row.get(5)?,
        color_preset: row.get(6)?,
        theme_override: row.get(7)?,
        font_size: row.get(8)?,
        opacity: row.get(9)?,
        background_config: crate::models::background::parse_background_config_opt(row.get(24)?),
        always_on_top: window_mode.is_always_on_top(),
        window_mode,
        click_through,
        pos_x: row.get(11)?,
        pos_y: row.get(12)?,
        logical_width: row.get::<_, i64>(13)?.max(i64::from(MIN_NOTE_WIDTH)) as u32,
        logical_height: row.get::<_, i64>(14)?.max(i64::from(MIN_NOTE_HEIGHT)) as u32,
        visible: row.get::<_, i64>(15)? != 0,
        restore_on_startup: row.get::<_, i64>(16)? != 0,
        archived: row.get::<_, i64>(17)? != 0,
        deleted_at: row.get(18)?,
        revision: row.get(19)?,
        created_at: row.get(20)?,
        updated_at: row.get(21)?,
    })
}

const SELECT_NOTE_COLS: &str = "
    id, window_label, title, content_json, content_text,
    content_format_version, color_preset, theme_override, font_size, opacity,
    always_on_top, pos_x, pos_y, logical_width, logical_height,
    visible, restore_on_startup, archived, deleted_at, revision,
    created_at, updated_at, window_mode, click_through, background_config_json
";

pub fn list_all_open_notes(db: &Database) -> AppResult<Vec<StickyNoteSummary>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "
        SELECT id, window_label, title, SUBSTR(content_text, 1, 180),
               color_preset, theme_override, always_on_top, visible,
               restore_on_startup, archived, deleted_at, revision,
               created_at, updated_at, window_mode, click_through
        FROM sticky_notes
        WHERE deleted_at IS NULL AND archived = 0 AND visible = 1
        ORDER BY updated_at DESC, id ASC
        ",
    )?;
    let rows = stmt.query_map([], |row| {
        let always_on_top = row.get::<_, i64>(6)? != 0;
        let mode_str: String = row.get(14)?;
        let window_mode = WindowMode::parse(&mode_str)
            .unwrap_or_else(|| WindowMode::from_legacy_pin(always_on_top));
        let click_through = row.get::<_, i64>(15)? != 0;
        Ok(StickyNoteSummary {
            id: row.get(0)?,
            window_label: row.get(1)?,
            title: row.get(2)?,
            preview: row.get(3)?,
            color_preset: row.get(4)?,
            theme_override: row.get(5)?,
            always_on_top: window_mode.is_always_on_top(),
            window_mode,
            click_through,
            visible: row.get::<_, i64>(7)? != 0,
            restore_on_startup: row.get::<_, i64>(8)? != 0,
            archived: row.get::<_, i64>(9)? != 0,
            deleted_at: row.get(10)?,
            revision: row.get(11)?,
            created_at: row.get(12)?,
            updated_at: row.get(13)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_all_notes_conn(conn: &Connection) -> AppResult<Vec<StickyNote>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {SELECT_NOTE_COLS} FROM sticky_notes ORDER BY updated_at DESC, id ASC"
    ))?;
    let rows = stmt.query_map([], map_note_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_notes_page(db: &Database, query: ListNotesQuery) -> AppResult<ListNotesPage> {
    let conn = db.lock()?;
    let filter = query.filter.as_deref().unwrap_or("all");
    let search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s.to_ascii_lowercase()));
    let order_by = match query.sort.as_deref() {
        Some("created") => "created_at DESC, id ASC",
        Some("title") => "LOWER(title) ASC, updated_at DESC, id ASC",
        _ => "updated_at DESC, id ASC",
    };
    let where_clause = match filter {
        "open" => "deleted_at IS NULL AND archived = 0 AND visible = 1",
        "pinned" => "deleted_at IS NULL AND archived = 0 AND always_on_top = 1",
        "archived" => "deleted_at IS NULL AND archived = 1",
        "deleted" => "deleted_at IS NOT NULL",
        _ => "deleted_at IS NULL AND archived = 0",
    };
    let limit = i64::from(query.limit.unwrap_or(50).clamp(1, 500));
    let offset = i64::from(query.offset.unwrap_or(0));

    let total_count: i64 = if let Some(ref pattern) = search {
        conn.query_row(
            &format!(
                "SELECT COUNT(*) FROM sticky_notes WHERE {where_clause} AND (LOWER(title) LIKE ?1 OR LOWER(content_text) LIKE ?1)"
            ),
            params![pattern],
            |row| row.get(0),
        )?
    } else {
        conn.query_row(
            &format!("SELECT COUNT(*) FROM sticky_notes WHERE {where_clause}"),
            [],
            |row| row.get(0),
        )?
    };

    let map_summary = |row: &Row<'_>| -> rusqlite::Result<StickyNoteSummary> {
        let always_on_top = row.get::<_, i64>(6)? != 0;
        let mode_str: String = row.get(14)?;
        let window_mode = WindowMode::parse(&mode_str)
            .unwrap_or_else(|| WindowMode::from_legacy_pin(always_on_top));
        let click_through = row.get::<_, i64>(15)? != 0;
        Ok(StickyNoteSummary {
            id: row.get(0)?,
            window_label: row.get(1)?,
            title: row.get(2)?,
            preview: row.get(3)?,
            color_preset: row.get(4)?,
            theme_override: row.get(5)?,
            always_on_top: window_mode.is_always_on_top(),
            window_mode,
            click_through,
            visible: row.get::<_, i64>(7)? != 0,
            restore_on_startup: row.get::<_, i64>(8)? != 0,
            archived: row.get::<_, i64>(9)? != 0,
            deleted_at: row.get(10)?,
            revision: row.get(11)?,
            created_at: row.get(12)?,
            updated_at: row.get(13)?,
        })
    };

    let mut items = Vec::new();
    if let Some(ref pattern) = search {
        let mut stmt = conn.prepare(&format!(
            "
            SELECT id, window_label, title, SUBSTR(content_text, 1, 180),
                   color_preset, theme_override, always_on_top, visible,
                   restore_on_startup, archived, deleted_at, revision,
                   created_at, updated_at, window_mode, click_through
            FROM sticky_notes
            WHERE {where_clause}
              AND (LOWER(title) LIKE ?1 OR LOWER(content_text) LIKE ?1)
            ORDER BY {order_by}
            LIMIT ?2 OFFSET ?3
            "
        ))?;
        let rows = stmt.query_map(params![pattern, limit, offset], map_summary)?;
        for r in rows {
            items.push(r?);
        }
    } else {
        let mut stmt = conn.prepare(&format!(
            "
            SELECT id, window_label, title, SUBSTR(content_text, 1, 180),
                   color_preset, theme_override, always_on_top, visible,
                   restore_on_startup, archived, deleted_at, revision,
                   created_at, updated_at, window_mode, click_through
            FROM sticky_notes
            WHERE {where_clause}
            ORDER BY {order_by}
            LIMIT ?1 OFFSET ?2
            "
        ))?;
        let rows = stmt.query_map(params![limit, offset], map_summary)?;
        for r in rows {
            items.push(r?);
        }
    }

    let total_u64 = total_count.max(0) as u64;
    let has_more = (offset as u64) + (items.len() as u64) < total_u64;
    Ok(ListNotesPage {
        items,
        total_count: total_u64,
        has_more,
    })
}

pub fn list_notes(db: &Database, query: ListNotesQuery) -> AppResult<Vec<StickyNoteSummary>> {
    let conn = db.lock()?;
    let filter = query.filter.as_deref().unwrap_or("all");
    let search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s.to_ascii_lowercase()));
    let order_by = match query.sort.as_deref() {
        Some("created") => "created_at DESC, id ASC",
        Some("title") => "LOWER(title) ASC, updated_at DESC",
        _ => "updated_at DESC, id ASC",
    };
    let where_clause = match filter {
        "open" => "deleted_at IS NULL AND archived = 0 AND visible = 1",
        "pinned" => "deleted_at IS NULL AND archived = 0 AND always_on_top = 1",
        "archived" => "deleted_at IS NULL AND archived = 1",
        "deleted" => "deleted_at IS NOT NULL",
        _ => "deleted_at IS NULL AND archived = 0",
    };
    let limit = i64::from(query.limit.unwrap_or(500).clamp(1, 2000));

    let sql = if search.is_some() {
        format!(
            "
            SELECT id, window_label, title, SUBSTR(content_text, 1, 180),
                   color_preset, theme_override, always_on_top, visible,
                   restore_on_startup, archived, deleted_at, revision,
                   created_at, updated_at, window_mode, click_through
            FROM sticky_notes
            WHERE {where_clause}
              AND (LOWER(title) LIKE ?1 OR LOWER(content_text) LIKE ?1)
            ORDER BY {order_by}
            LIMIT ?2
            "
        )
    } else {
        format!(
            "
            SELECT id, window_label, title, SUBSTR(content_text, 1, 180),
                   color_preset, theme_override, always_on_top, visible,
                   restore_on_startup, archived, deleted_at, revision,
                   created_at, updated_at, window_mode, click_through
            FROM sticky_notes
            WHERE {where_clause}
            ORDER BY {order_by}
            LIMIT ?1
            "
        )
    };

    let map_summary = |row: &Row<'_>| -> rusqlite::Result<StickyNoteSummary> {
        let always_on_top = row.get::<_, i64>(6)? != 0;
        let mode_str: String = row.get(14)?;
        let window_mode = WindowMode::parse(&mode_str)
            .unwrap_or_else(|| WindowMode::from_legacy_pin(always_on_top));
        let click_through = row.get::<_, i64>(15)? != 0;
        Ok(StickyNoteSummary {
            id: row.get(0)?,
            window_label: row.get(1)?,
            title: row.get(2)?,
            preview: row.get(3)?,
            color_preset: row.get(4)?,
            theme_override: row.get(5)?,
            always_on_top: window_mode.is_always_on_top(),
            window_mode,
            click_through,
            visible: row.get::<_, i64>(7)? != 0,
            restore_on_startup: row.get::<_, i64>(8)? != 0,
            archived: row.get::<_, i64>(9)? != 0,
            deleted_at: row.get(10)?,
            revision: row.get(11)?,
            created_at: row.get(12)?,
            updated_at: row.get(13)?,
        })
    };

    let mut stmt = conn.prepare(&sql)?;
    let mut out = Vec::new();
    if let Some(ref pattern) = search {
        let rows = stmt.query_map(params![pattern, limit], map_summary)?;
        for r in rows {
            out.push(r?);
        }
    } else {
        let rows = stmt.query_map(params![limit], map_summary)?;
        for r in rows {
            out.push(r?);
        }
    }
    Ok(out)
}

pub fn list_startup_notes(db: &Database) -> AppResult<Vec<StickyNote>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {SELECT_NOTE_COLS} FROM sticky_notes
         WHERE deleted_at IS NULL AND archived = 0 AND visible = 1 AND restore_on_startup = 1
         ORDER BY updated_at ASC"
    ))?;
    let rows = stmt.query_map([], map_note_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_note(db: &Database, id_or_label: &str) -> AppResult<Option<StickyNote>> {
    let conn = db.lock()?;
    conn.query_row(
        &format!(
            "SELECT {SELECT_NOTE_COLS} FROM sticky_notes
             WHERE id = ?1 OR window_label = ?1 LIMIT 1"
        ),
        [id_or_label],
        map_note_row,
    )
    .optional()
    .map_err(Into::into)
}

pub fn create_note(db: &Database, input: CreateNoteInput) -> AppResult<StickyNote> {
    let title = match input.title {
        Some(t) => validate_note_title(&t)?,
        None => String::new(),
    };
    let content_json = match input.content_json {
        Some(j) => validate_content_json(&j)?,
        None => empty_note_document_json(),
    };
    let content_text = input.content_text.unwrap_or_default();
    let color_preset = match input.color_preset {
        Some(c) => validate_color_preset(&c)?,
        None => "sage".to_string(),
    };
    let theme_override = input
        .theme_override
        .as_deref()
        .map(validate_theme_override)
        .transpose()?;
    let font_size = match input.font_size {
        Some(f) => validate_font_size(&f)?,
        None => "md".to_string(),
    };
    let opacity = validate_opacity(input.opacity.unwrap_or(0.96))?;
    let width = input
        .logical_width
        .unwrap_or(DEFAULT_NOTE_WIDTH)
        .clamp(MIN_NOTE_WIDTH, 1200);
    let height = input
        .logical_height
        .unwrap_or(DEFAULT_NOTE_HEIGHT)
        .clamp(MIN_NOTE_HEIGHT, 1200);
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();
    let window_label = format!("note-{id}");

    let window_mode =
        WindowMode::resolve(input.window_mode, input.always_on_top, WindowMode::Normal);
    let click_through = input.click_through.unwrap_or(false);
    let background_config_json = input
        .background_config
        .as_ref()
        .map(crate::models::background::serialize_background_config)
        .transpose()?;
    let conn = db.lock()?;
    conn.execute(
        "
        INSERT INTO sticky_notes (
            id, window_label, title, content_json, content_text,
            content_format_version, color_preset, theme_override, font_size, opacity,
            always_on_top, window_mode, click_through, pos_x, pos_y, logical_width, logical_height,
            visible, restore_on_startup, archived, deleted_at, revision,
            created_at, updated_at, background_config_json
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, 0, NULL, 1, ?20, ?20, ?21)
        ",
        params![
            id,
            window_label,
            title,
            content_json,
            content_text,
            NOTE_CONTENT_FORMAT_VERSION,
            color_preset,
            theme_override,
            font_size,
            opacity,
            if window_mode.is_always_on_top() { 1_i64 } else { 0_i64 },
            window_mode.as_str(),
            if click_through { 1_i64 } else { 0_i64 },
            input.pos_x,
            input.pos_y,
            i64::from(width),
            i64::from(height),
            if input.visible.unwrap_or(true) { 1_i64 } else { 0_i64 },
            if input.restore_on_startup.unwrap_or(true) { 1_i64 } else { 0_i64 },
            now,
            background_config_json
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
        [&id],
        map_note_row,
    )
    .map_err(Into::into)
}

pub fn save_note_content(db: &Database, input: SaveNoteContentInput) -> AppResult<StickyNote> {
    let content_json = validate_content_json(&input.content_json)?;
    if input.content_text.len() > MAX_NOTE_CONTENT_BYTES {
        return Err(AppError::Validation(
            "Note plain text exceeds maximum allowed size.".into(),
        ));
    }
    let content_text = extract_plain_text_from_validated_json(&content_json)?;
    let title_opt = input
        .title
        .as_deref()
        .map(validate_note_title)
        .transpose()?;
    let now = now_unix_millis()?;
    let version = input
        .content_format_version
        .unwrap_or(NOTE_CONTENT_FORMAT_VERSION);

    let conn = db.lock()?;
    let current: StickyNote = conn
        .query_row(
            &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
            [&input.id],
            map_note_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Note '{}' not found.", input.id)))?;

    if let Some(expected) = input.expected_revision {
        if current.revision != expected {
            return Err(AppError::Validation(format!(
                "Stale save rejected (expected revision {expected}, current {}).",
                current.revision
            )));
        }
    }

    let next_title = title_opt.unwrap_or(current.title);
    let next_rev = current.revision + 1;

    conn.execute(
        "
        UPDATE sticky_notes
        SET title = ?2,
            content_json = ?3,
            content_text = ?4,
            content_format_version = ?5,
            revision = ?6,
            updated_at = ?7
        WHERE id = ?1
        ",
        params![
            input.id,
            next_title,
            content_json,
            content_text,
            version,
            next_rev,
            now
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
        [&input.id],
        map_note_row,
    )
    .map_err(Into::into)
}

pub fn update_note(db: &Database, input: UpdateNoteInput) -> AppResult<StickyNote> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let current: StickyNote = conn
        .query_row(
            &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
            [&input.id],
            map_note_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Note '{}' not found.", input.id)))?;

    let title = match input.title {
        Some(t) => validate_note_title(&t)?,
        None => current.title,
    };
    let color_preset = match input.color_preset {
        Some(c) => validate_color_preset(&c)?,
        None => current.color_preset,
    };
    let theme_override = if input.clear_theme_override.unwrap_or(false) {
        None
    } else {
        match input.theme_override {
            Some(t) => Some(validate_theme_override(&t)?),
            None => current.theme_override,
        }
    };
    let font_size = match input.font_size {
        Some(f) => validate_font_size(&f)?,
        None => current.font_size,
    };
    let opacity = match input.opacity {
        Some(o) => validate_opacity(o)?,
        None => current.opacity,
    };
    let (pos_x, pos_y) = if input.clear_position.unwrap_or(false) {
        (None, None)
    } else {
        (input.pos_x.or(current.pos_x), input.pos_y.or(current.pos_y))
    };
    let logical_width = input
        .logical_width
        .unwrap_or(current.logical_width)
        .clamp(MIN_NOTE_WIDTH, 1200);
    let logical_height = input
        .logical_height
        .unwrap_or(current.logical_height)
        .clamp(MIN_NOTE_HEIGHT, 1200);
    let next_mode =
        WindowMode::resolve(input.window_mode, input.always_on_top, current.window_mode);
    let click_through = input.click_through.unwrap_or(current.click_through);
    let archived = input.archived.unwrap_or(current.archived);
    let visible = if archived {
        false
    } else {
        input.visible.unwrap_or(current.visible)
    };
    let restore_on_startup = input
        .restore_on_startup
        .unwrap_or(current.restore_on_startup);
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

    conn.execute(
        "
        UPDATE sticky_notes
        SET title = ?2, color_preset = ?3, theme_override = ?4, font_size = ?5, opacity = ?6,
            always_on_top = ?7, window_mode = ?8, click_through = ?9, pos_x = ?10, pos_y = ?11, logical_width = ?12, logical_height = ?13,
            visible = ?14, restore_on_startup = ?15, archived = ?16, updated_at = ?17,
            background_config_json = ?18
        WHERE id = ?1
        ",
        params![
            input.id,
            title,
            color_preset,
            theme_override,
            font_size,
            opacity,
            if next_mode.is_always_on_top() { 1_i64 } else { 0_i64 },
            next_mode.as_str(),
            if click_through { 1_i64 } else { 0_i64 },
            pos_x,
            pos_y,
            i64::from(logical_width),
            i64::from(logical_height),
            if visible { 1_i64 } else { 0_i64 },
            if restore_on_startup { 1_i64 } else { 0_i64 },
            if archived { 1_i64 } else { 0_i64 },
            now,
            background_config_json
        ],
    )?;

    conn.query_row(
        &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
        [&input.id],
        map_note_row,
    )
    .map_err(Into::into)
}

pub fn duplicate_note(db: &Database, id: &str) -> AppResult<StickyNote> {
    let source =
        get_note(db, id)?.ok_or_else(|| AppError::NotFound(format!("Note '{id}' not found.")))?;
    let next_title = if source.title.is_empty() {
        String::new()
    } else {
        let candidate = format!("{} (Copy)", source.title);
        candidate
            .chars()
            .take(MAX_NOTE_TITLE_CHARS)
            .collect::<String>()
    };
    create_note(
        db,
        CreateNoteInput {
            title: Some(next_title),
            content_json: Some(source.content_json),
            content_text: Some(source.content_text),
            color_preset: Some(source.color_preset),
            theme_override: source.theme_override,
            font_size: Some(source.font_size),
            opacity: Some(source.opacity),
            background_config: source.background_config,
            always_on_top: Some(source.window_mode.is_always_on_top()),
            window_mode: Some(source.window_mode),
            click_through: Some(false),
            visible: Some(true),
            restore_on_startup: Some(source.restore_on_startup),
            pos_x: source.pos_x.map(|x| x.saturating_add(32)),
            pos_y: source.pos_y.map(|y| y.saturating_add(32)),
            logical_width: Some(source.logical_width),
            logical_height: Some(source.logical_height),
        },
    )
}

pub fn soft_delete_note(db: &Database, id: &str) -> AppResult<StickyNote> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let updated = conn.execute(
        "UPDATE sticky_notes SET deleted_at = ?2, visible = 0, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Note '{id}' not found.")));
    }
    conn.query_row(
        &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
        [id],
        map_note_row,
    )
    .map_err(Into::into)
}

pub fn restore_note(db: &Database, id: &str) -> AppResult<StickyNote> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let updated = conn.execute(
        "UPDATE sticky_notes SET deleted_at = NULL, archived = 0, visible = 1, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Note '{id}' not found.")));
    }
    conn.query_row(
        &format!("SELECT {SELECT_NOTE_COLS} FROM sticky_notes WHERE id = ?1"),
        [id],
        map_note_row,
    )
    .map_err(Into::into)
}

pub fn delete_note_permanently(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let deleted = conn.execute("DELETE FROM sticky_notes WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!("Note '{id}' not found.")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_saves_with_revision_check_and_rejects_stale_overwrite() {
        let db = Database::open_in_memory().unwrap();
        let note = create_note(
            &db,
            CreateNoteInput {
                title: Some("Ideas".into()),
                color_preset: Some("lavender".into()),
                content_text: Some("Initial".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(note.revision, 1);
        assert_eq!(note.color_preset, "lavender");

        let saved = save_note_content(
            &db,
            SaveNoteContentInput {
                id: note.id.clone(),
                title: Some("Ideas Updated".into()),
                content_json: r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Hello 🚀 世界"}]}]}"#.into(),
                content_text: "Hello 🚀 世界".into(),
                expected_revision: Some(1),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(saved.revision, 2);
        assert_eq!(saved.content_text, "Hello 🚀 世界");

        let stale = save_note_content(
            &db,
            SaveNoteContentInput {
                id: note.id.clone(),
                content_json: r#"{"version":1,"blocks":[{"id":"b-1","type":"paragraph","spans":[{"text":"Stale"}]}]}"#.into(),
                content_text: "Stale".into(),
                expected_revision: Some(1),
                ..Default::default()
            },
        );
        assert!(stale.is_err());
    }

    #[test]
    fn validates_note_document_structure_and_rejects_malformed_or_unsupported_versions() {
        assert!(validate_content_json(
            r#"{"version":2,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"hi"}]}]}"#
        )
        .is_err());
        assert!(validate_content_json(
            r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"a"}]},{"id":"1","type":"paragraph","spans":[{"text":"b"}]}]}"#
        )
        .is_err());
        assert!(validate_content_json(
            r#"{"version":1,"blocks":[{"id":"1","type":"html","spans":[{"text":"<script>"}]}]}"#
        )
        .is_err());
        assert!(validate_content_json(
            r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":123}]}]}"#
        )
        .is_err());
        assert!(validate_content_json(
            r#"{"version":1,"blocks":[{"id":"1","type":"checklist","checked":true,"spans":[{"text":"done","bold":true}]}]}"#
        )
        .is_ok());
    }

    #[test]
    fn supports_archive_soft_delete_restore_duplicate_and_search() {
        let db = Database::open_in_memory().unwrap();
        let a = create_note(
            &db,
            CreateNoteInput {
                title: Some("Meeting Notes".into()),
                content_text: Some("Quarterly roadmap review".into()),
                always_on_top: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        let b = duplicate_note(&db, &a.id).unwrap();
        assert!(b.title.contains("(Copy)"));

        let hits = list_notes(
            &db,
            ListNotesQuery {
                search: Some("roadmap".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(hits.len(), 2);

        let archived = update_note(
            &db,
            UpdateNoteInput {
                id: a.id.clone(),
                archived: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(archived.archived);
        assert!(!archived.visible);

        let deleted = soft_delete_note(&db, &b.id).unwrap();
        assert!(deleted.deleted_at.is_some());
        assert!(!deleted.visible);
        assert_eq!(list_startup_notes(&db).unwrap().len(), 0);

        let restored = restore_note(&db, &b.id).unwrap();
        assert!(restored.deleted_at.is_none());
        assert!(restored.visible);

        delete_note_permanently(&db, &a.id).unwrap();
        assert!(get_note(&db, &a.id).unwrap().is_none());
    }

    #[test]
    fn rejects_invalid_document_json_and_color_presets() {
        let db = Database::open_in_memory().unwrap();
        assert!(create_note(
            &db,
            CreateNoteInput {
                content_json: Some("not-json".into()),
                ..Default::default()
            }
        )
        .is_err());
        assert!(create_note(
            &db,
            CreateNoteInput {
                color_preset: Some("neon-purple".into()),
                ..Default::default()
            }
        )
        .is_err());
    }

    #[test]
    fn paginates_over_2000_notes_with_accurate_totals_and_reaches_oldest_note() {
        let db = Database::open_in_memory().unwrap();
        let json = empty_note_document_json();
        {
            let mut conn = db.lock().unwrap();
            let tx = conn.transaction().unwrap();
            for i in 0..2_050_i64 {
                let id = format!("pg-{i:04}");
                tx.execute(
                    "
                    INSERT INTO sticky_notes (
                        id, window_label, title, content_json, content_text,
                        content_format_version, color_preset, theme_override, font_size, opacity,
                        always_on_top, pos_x, pos_y, logical_width, logical_height,
                        visible, restore_on_startup, archived, deleted_at, revision,
                        created_at, updated_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, 1, 'sage', NULL, 'md', 0.96, 0, NULL, NULL, 280, 300, 0, 0, 0, NULL, 1, ?6, ?6)
                    ",
                    params![
                        id,
                        format!("note-{id}"),
                        format!("Note {i:04}"),
                        json,
                        format!("Body {i:04}"),
                        1_700_000_000_000_i64 + i
                    ],
                )
                .unwrap();
            }
            tx.commit().unwrap();
        }

        let first = list_notes_page(
            &db,
            ListNotesQuery {
                filter: Some("all".into()),
                limit: Some(50),
                offset: Some(0),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(first.total_count, 2_050);
        assert_eq!(first.items.len(), 50);
        assert!(first.has_more);
        assert_eq!(first.items[0].id, "pg-2049");

        // Reach the very last page containing the oldest note.
        let last = list_notes_page(
            &db,
            ListNotesQuery {
                filter: Some("all".into()),
                limit: Some(50),
                offset: Some(2_000),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(last.total_count, 2_050);
        assert_eq!(last.items.len(), 50);
        assert!(!last.has_more);
        assert_eq!(last.items.last().unwrap().id, "pg-0000");

        // Search across the entire collection finds the oldest note directly.
        let search_hit = list_notes_page(
            &db,
            ListNotesQuery {
                filter: Some("all".into()),
                search: Some("Body 0000".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(search_hit.total_count, 1);
        assert_eq!(search_hit.items[0].id, "pg-0000");
    }

    #[test]
    fn applies_configured_note_defaults_without_overriding_explicit_values() {
        let prefs = AppPreferences {
            default_note_color: "lavender".into(),
            default_note_theme: "dark".into(),
            default_note_font_size: "lg".into(),
            default_note_width: 340,
            default_note_height: 360,
            default_note_opacity: 0.9,
            default_note_always_on_top: true,
            restore_open_notes_on_startup: false,
            ..Default::default()
        };

        let defaulted = apply_default_note_prefs(CreateNoteInput::default(), &prefs);
        assert_eq!(defaulted.color_preset.as_deref(), Some("lavender"));
        assert_eq!(defaulted.theme_override.as_deref(), Some("dark"));
        assert_eq!(defaulted.font_size.as_deref(), Some("lg"));
        assert_eq!(defaulted.logical_width, Some(340));
        assert_eq!(defaulted.logical_height, Some(360));
        assert_eq!(defaulted.opacity, Some(0.9));
        assert_eq!(defaulted.always_on_top, Some(true));
        assert_eq!(defaulted.restore_on_startup, Some(false));

        let explicit = apply_default_note_prefs(
            CreateNoteInput {
                color_preset: Some("yellow".into()),
                always_on_top: Some(false),
                ..Default::default()
            },
            &prefs,
        );
        assert_eq!(explicit.color_preset.as_deref(), Some("yellow"));
        assert_eq!(explicit.always_on_top, Some(false));
        assert_eq!(explicit.font_size.as_deref(), Some("lg"));
    }
}
