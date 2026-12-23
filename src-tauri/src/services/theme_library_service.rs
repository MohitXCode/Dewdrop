use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::database::Database;
use crate::models::background::{
    validate_background_config, BackgroundConfig, BackgroundMode, GradientKind, GradientStop,
};
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AccentColor, ThemeMode};
use crate::models::theme_library::{
    validate_appearance_snapshot, validate_optional_theme_text, validate_theme_text,
    AppearancePreset, AppearanceSnapshot, DewthemeEmbeddedAsset, DewthemeFile,
    DewthemeImportPreview, FavoriteAppearance, RecentAppearance, ThemeConflictResolution,
    WorkspaceNoteSnapshot, WorkspaceTheme, WorkspaceWidgetSnapshot, DEWTHEME_KIND,
    DEWTHEME_SCHEMA_VERSION, MAX_DEWTHEME_FILE_BYTES, MAX_RECENT_APPEARANCES,
};
use crate::services::background_asset_service::{
    asset_file_path, store_normalized_image, validate_and_normalize_image_bytes,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonalizationLibraryState {
    pub presets: Vec<AppearancePreset>,
    pub favorites: Vec<FavoriteAppearance>,
    pub recents: Vec<RecentAppearance>,
    pub workspaces: Vec<WorkspaceTheme>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceApplyResult {
    pub workspace: WorkspaceTheme,
    pub previous_snapshot: WorkspaceSnapshotPayload,
    pub affected_widgets: usize,
    pub affected_notes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshotPayload {
    pub global_snapshot: AppearanceSnapshot,
    pub widget_snapshots: Vec<WorkspaceWidgetSnapshot>,
    pub note_snapshots: Vec<WorkspaceNoteSnapshot>,
}

fn now_unix_millis() -> AppResult<i64> {
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(dur.as_millis() as i64)
}

fn theme_to_str(t: &ThemeMode) -> &'static str {
    match t {
        ThemeMode::Light => "light",
        ThemeMode::Dark => "dark",
        ThemeMode::System => "system",
    }
}

fn str_to_theme(s: &str) -> ThemeMode {
    match s {
        "light" => ThemeMode::Light,
        "dark" => ThemeMode::Dark,
        _ => ThemeMode::System,
    }
}

fn accent_to_str(a: &AccentColor) -> &'static str {
    match a {
        AccentColor::Sage => "sage",
        AccentColor::Sky => "sky",
        AccentColor::Sand => "sand",
        AccentColor::Slate => "slate",
    }
}

fn str_to_accent(s: &str) -> AccentColor {
    match s {
        "sky" | "ocean" => AccentColor::Sky,
        "sand" | "amber" => AccentColor::Sand,
        "slate" => AccentColor::Slate,
        _ => AccentColor::Sage,
    }
}

pub fn compute_appearance_fingerprint(snapshot: &AppearanceSnapshot) -> String {
    let normalized = serde_json::json!({
        "theme": theme_to_str(&snapshot.theme),
        "accentColor": accent_to_str(&snapshot.accent_color),
        "customAccentHex": snapshot.custom_accent_hex.as_deref().unwrap_or(""),
        "opacity": (snapshot.opacity * 100.0).round() as i64,
        "backgroundConfig": snapshot.background_config,
    });
    let bytes = serde_json::to_vec(&normalized).unwrap_or_default();
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    format!("{:x}", hasher.finalize())
}

fn starter_workspaces(now: i64) -> Vec<WorkspaceTheme> {
    let make_grad = |c1: &str, c2: &str, angle: u16, overlay: f64| BackgroundConfig {
        version: 1,
        mode: BackgroundMode::Gradient,
        gradient_kind: Some(GradientKind::Linear),
        gradient_angle: Some(angle),
        gradient_stops: Some(vec![
            GradientStop {
                color: c1.into(),
                position: 0,
            },
            GradientStop {
                color: c2.into(),
                position: 100,
            },
        ]),
        opacity: 0.96,
        readability_overlay: overlay,
        ..Default::default()
    };

    vec![
        WorkspaceTheme {
            id: "starter-morning-clarity".into(),
            name: "Morning Clarity".into(),
            description: Some("Crisp morning sage gradient with calm light surfaces.".into()),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Light,
                accent_color: AccentColor::Sage,
                custom_accent_hex: None,
                opacity: 0.96,
                background_config: make_grad("#F7FAF8", "#E4EFEA", 145, 0.0),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
        WorkspaceTheme {
            id: "starter-midnight-focus".into(),
            name: "Midnight Focus".into(),
            description: Some("Deep slate-indigo workspace tuned for late-evening focus.".into()),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Dark,
                accent_color: AccentColor::Sky,
                custom_accent_hex: None,
                opacity: 0.96,
                background_config: make_grad("#131822", "#1F293B", 155, 0.06),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
        WorkspaceTheme {
            id: "starter-lavender-dreams".into(),
            name: "Lavender Dreams".into(),
            description: Some("Soft pastel violet gradient for calm planning.".into()),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Light,
                accent_color: AccentColor::Slate,
                custom_accent_hex: Some("#8A6BB8".into()),
                opacity: 0.95,
                background_config: make_grad("#F6F3FB", "#E7DFF4", 140, 0.0),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
        WorkspaceTheme {
            id: "starter-forest-retreat".into(),
            name: "Forest Retreat".into(),
            description: Some(
                "Deep woodland moss and sage tones for distraction-free work.".into(),
            ),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Dark,
                accent_color: AccentColor::Sage,
                custom_accent_hex: None,
                opacity: 0.96,
                background_config: make_grad("#12201C", "#1E362E", 160, 0.04),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
        WorkspaceTheme {
            id: "starter-arctic-minimal".into(),
            name: "Arctic Minimal".into(),
            description: Some("Clean ice-blue daylight surface with crisp sky accents.".into()),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Light,
                accent_color: AccentColor::Sky,
                custom_accent_hex: None,
                opacity: 0.96,
                background_config: make_grad("#F3F8FC", "#E1ECF6", 150, 0.0),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
        WorkspaceTheme {
            id: "starter-warm-studio".into(),
            name: "Warm Studio".into(),
            description: Some("Sunlit sand and warm tones for creative sessions.".into()),
            is_starter: true,
            global_snapshot: AppearanceSnapshot {
                theme: ThemeMode::Light,
                accent_color: AccentColor::Sand,
                custom_accent_hex: None,
                opacity: 0.96,
                background_config: make_grad("#FAF6EF", "#EDE2D0", 145, 0.0),
            },
            widget_snapshots: vec![],
            note_snapshots: vec![],
            created_at: now,
            updated_at: now,
        },
    ]
}

pub fn ensure_starter_workspace_themes(db: &Database) -> AppResult<()> {
    let conn = db.lock()?;
    let now = now_unix_millis()?;
    for ws in starter_workspaces(now) {
        let global_json = serde_json::to_string(&ws.global_snapshot)?;
        conn.execute(
            "INSERT OR IGNORE INTO workspace_themes
             (id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, 1, ?4, '[]', '[]', ?5, ?5)",
            params![ws.id, ws.name, ws.description, global_json, now],
        )?;
    }
    Ok(())
}

pub fn list_presets_conn(conn: &Connection) -> AppResult<Vec<AppearancePreset>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, description, author, source, theme, accent_color, custom_accent_hex, opacity, background_config_json, is_favorite, created_at, updated_at
         FROM appearance_presets ORDER BY is_favorite DESC, updated_at DESC, name ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        let bg_raw: String = row.get(9)?;
        let bg = serde_json::from_str::<BackgroundConfig>(&bg_raw).unwrap_or_default();
        Ok(AppearancePreset {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            author: row.get(3)?,
            source: row.get(4)?,
            theme: str_to_theme(&row.get::<_, String>(5)?),
            accent_color: str_to_accent(&row.get::<_, String>(6)?),
            custom_accent_hex: row.get(7)?,
            opacity: row.get(8)?,
            background_config: bg,
            is_favorite: row.get::<_, i64>(10)? != 0,
            created_at: row.get(11)?,
            updated_at: row.get(12)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_favorites_conn(conn: &Connection) -> AppResult<Vec<FavoriteAppearance>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, fingerprint, preset_id, theme, accent_color, custom_accent_hex, opacity, background_config_json, created_at
         FROM favorite_appearances ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        let bg_raw: String = row.get(8)?;
        let bg = serde_json::from_str::<BackgroundConfig>(&bg_raw).unwrap_or_default();
        Ok(FavoriteAppearance {
            id: row.get(0)?,
            label: row.get(1)?,
            fingerprint: row.get(2)?,
            preset_id: row.get(3)?,
            theme: str_to_theme(&row.get::<_, String>(4)?),
            accent_color: str_to_accent(&row.get::<_, String>(5)?),
            custom_accent_hex: row.get(6)?,
            opacity: row.get(7)?,
            background_config: bg,
            created_at: row.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_recents_conn(conn: &Connection) -> AppResult<Vec<RecentAppearance>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, fingerprint, theme, accent_color, custom_accent_hex, opacity, background_config_json, applied_at
         FROM recent_appearances ORDER BY applied_at DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([MAX_RECENT_APPEARANCES as i64], |row| {
        let bg_raw: String = row.get(7)?;
        let bg = serde_json::from_str::<BackgroundConfig>(&bg_raw).unwrap_or_default();
        Ok(RecentAppearance {
            id: row.get(0)?,
            label: row.get(1)?,
            fingerprint: row.get(2)?,
            theme: str_to_theme(&row.get::<_, String>(3)?),
            accent_color: str_to_accent(&row.get::<_, String>(4)?),
            custom_accent_hex: row.get(5)?,
            opacity: row.get(6)?,
            background_config: bg,
            applied_at: row.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_workspaces_conn(conn: &Connection) -> AppResult<Vec<WorkspaceTheme>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at
         FROM workspace_themes ORDER BY is_starter ASC, updated_at DESC, name ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        let global_raw: String = row.get(4)?;
        let widgets_raw: String = row.get(5)?;
        let notes_raw: String = row.get(6)?;
        let global =
            serde_json::from_str::<AppearanceSnapshot>(&global_raw).unwrap_or(AppearanceSnapshot {
                theme: ThemeMode::System,
                accent_color: AccentColor::Sage,
                custom_accent_hex: None,
                opacity: 0.92,
                background_config: BackgroundConfig::default(),
            });
        let widgets =
            serde_json::from_str::<Vec<WorkspaceWidgetSnapshot>>(&widgets_raw).unwrap_or_default();
        let notes =
            serde_json::from_str::<Vec<WorkspaceNoteSnapshot>>(&notes_raw).unwrap_or_default();
        Ok(WorkspaceTheme {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            is_starter: row.get::<_, i64>(3)? != 0,
            global_snapshot: global,
            widget_snapshots: widgets,
            note_snapshots: notes,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_library_state(db: &Database) -> AppResult<PersonalizationLibraryState> {
    let conn = db.lock()?;
    Ok(PersonalizationLibraryState {
        presets: list_presets_conn(&conn)?,
        favorites: list_favorites_conn(&conn)?,
        recents: list_recents_conn(&conn)?,
        workspaces: list_workspaces_conn(&conn)?,
    })
}

pub fn save_preset(
    db: &Database,
    name: &str,
    description: Option<&str>,
    author: Option<&str>,
    snapshot: &AppearanceSnapshot,
    is_favorite: bool,
) -> AppResult<AppearancePreset> {
    let valid_name = validate_theme_text(name, "Theme name", 60)?;
    let valid_desc = validate_optional_theme_text(description, "Theme description", 200)?;
    let valid_author = validate_optional_theme_text(author, "Author name", 60)?;
    let valid_snap = validate_appearance_snapshot(snapshot)?;
    let bg_json = serde_json::to_string(&valid_snap.background_config)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    conn.execute(
        "INSERT INTO appearance_presets
         (id, name, description, author, source, theme, accent_color, custom_accent_hex, opacity, background_config_json, is_favorite, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'custom', ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)",
        params![
            id,
            valid_name,
            valid_desc,
            valid_author,
            theme_to_str(&valid_snap.theme),
            accent_to_str(&valid_snap.accent_color),
            valid_snap.custom_accent_hex,
            valid_snap.opacity,
            bg_json,
            i64::from(is_favorite),
            now,
        ],
    )?;

    Ok(AppearancePreset {
        id,
        name: valid_name,
        description: valid_desc,
        author: valid_author,
        source: "custom".into(),
        theme: valid_snap.theme,
        accent_color: valid_snap.accent_color,
        custom_accent_hex: valid_snap.custom_accent_hex,
        opacity: valid_snap.opacity,
        background_config: valid_snap.background_config,
        is_favorite,
        created_at: now,
        updated_at: now,
    })
}

pub fn update_preset(
    db: &Database,
    id: &str,
    name: Option<&str>,
    description: Option<&str>,
    snapshot: Option<&AppearanceSnapshot>,
) -> AppResult<AppearancePreset> {
    let conn = db.lock()?;
    let existing = list_presets_conn(&conn)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Theme preset '{id}' not found.")))?;

    let next_name = match name {
        Some(n) => validate_theme_text(n, "Theme name", 60)?,
        None => existing.name,
    };
    let next_desc = match description {
        Some(d) => validate_optional_theme_text(Some(d), "Theme description", 200)?,
        None => existing.description,
    };
    let next_snap = match snapshot {
        Some(s) => validate_appearance_snapshot(s)?,
        None => AppearanceSnapshot {
            theme: existing.theme,
            accent_color: existing.accent_color,
            custom_accent_hex: existing.custom_accent_hex,
            opacity: existing.opacity,
            background_config: existing.background_config,
        },
    };
    let bg_json = serde_json::to_string(&next_snap.background_config)?;
    let now = now_unix_millis()?;
    conn.execute(
        "UPDATE appearance_presets
         SET name = ?1, description = ?2, theme = ?3, accent_color = ?4, custom_accent_hex = ?5, opacity = ?6, background_config_json = ?7, updated_at = ?8
         WHERE id = ?9",
        params![
            next_name,
            next_desc,
            theme_to_str(&next_snap.theme),
            accent_to_str(&next_snap.accent_color),
            next_snap.custom_accent_hex,
            next_snap.opacity,
            bg_json,
            now,
            id,
        ],
    )?;

    Ok(AppearancePreset {
        id: existing.id,
        name: next_name,
        description: next_desc,
        author: existing.author,
        source: existing.source,
        theme: next_snap.theme,
        accent_color: next_snap.accent_color,
        custom_accent_hex: next_snap.custom_accent_hex,
        opacity: next_snap.opacity,
        background_config: next_snap.background_config,
        is_favorite: existing.is_favorite,
        created_at: existing.created_at,
        updated_at: now,
    })
}

pub fn duplicate_preset(db: &Database, id: &str) -> AppResult<AppearancePreset> {
    let conn = db.lock()?;
    let existing = list_presets_conn(&conn)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Theme preset '{id}' not found.")))?;
    drop(conn);
    let copy_name = format!("{} Copy", existing.name);
    let trimmed = if copy_name.chars().count() > 60 {
        copy_name.chars().take(60).collect()
    } else {
        copy_name
    };
    save_preset(
        db,
        &trimmed,
        existing.description.as_deref(),
        existing.author.as_deref(),
        &AppearanceSnapshot {
            theme: existing.theme,
            accent_color: existing.accent_color,
            custom_accent_hex: existing.custom_accent_hex,
            opacity: existing.opacity,
            background_config: existing.background_config,
        },
        false,
    )
}

pub fn delete_preset(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let affected = conn.execute("DELETE FROM appearance_presets WHERE id = ?1", [id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!(
            "Theme preset '{id}' not found."
        )));
    }
    Ok(())
}

pub fn toggle_favorite_preset(db: &Database, id: &str) -> AppResult<bool> {
    let conn = db.lock()?;
    let current: Option<i64> = conn
        .query_row(
            "SELECT is_favorite FROM appearance_presets WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    let Some(cur) = current else {
        return Err(AppError::NotFound(format!(
            "Theme preset '{id}' not found."
        )));
    };
    let next = cur == 0;
    conn.execute(
        "UPDATE appearance_presets SET is_favorite = ?1 WHERE id = ?2",
        params![i64::from(next), id],
    )?;
    Ok(next)
}

pub fn add_favorite_appearance(
    db: &Database,
    label: &str,
    preset_id: Option<&str>,
    snapshot: &AppearanceSnapshot,
) -> AppResult<FavoriteAppearance> {
    let valid_label = validate_theme_text(label, "Favorite label", 60)?;
    let valid_snap = validate_appearance_snapshot(snapshot)?;
    let fingerprint = compute_appearance_fingerprint(&valid_snap);
    let bg_json = serde_json::to_string(&valid_snap.background_config)?;
    let now = now_unix_millis()?;
    let conn = db.lock()?;

    if let Some(existing) = list_favorites_conn(&conn)?
        .into_iter()
        .find(|f| f.fingerprint == fingerprint)
    {
        return Ok(existing);
    }

    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO favorite_appearances
         (id, label, fingerprint, preset_id, theme, accent_color, custom_accent_hex, opacity, background_config_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            valid_label,
            fingerprint,
            preset_id,
            theme_to_str(&valid_snap.theme),
            accent_to_str(&valid_snap.accent_color),
            valid_snap.custom_accent_hex,
            valid_snap.opacity,
            bg_json,
            now,
        ],
    )?;
    Ok(FavoriteAppearance {
        id,
        label: valid_label,
        fingerprint,
        preset_id: preset_id.map(str::to_string),
        theme: valid_snap.theme,
        accent_color: valid_snap.accent_color,
        custom_accent_hex: valid_snap.custom_accent_hex,
        opacity: valid_snap.opacity,
        background_config: valid_snap.background_config,
        created_at: now,
    })
}

pub fn remove_favorite_appearance(db: &Database, id_or_fingerprint: &str) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute(
        "DELETE FROM favorite_appearances WHERE id = ?1 OR fingerprint = ?1",
        [id_or_fingerprint],
    )?;
    Ok(())
}

pub fn record_recent_appearance(
    db: &Database,
    label: &str,
    snapshot: &AppearanceSnapshot,
) -> AppResult<RecentAppearance> {
    let valid_label = validate_theme_text(label, "Recent label", 60)?;
    let valid_snap = validate_appearance_snapshot(snapshot)?;
    let fingerprint = compute_appearance_fingerprint(&valid_snap);
    let bg_json = serde_json::to_string(&valid_snap.background_config)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;
    tx.execute(
        "DELETE FROM recent_appearances WHERE fingerprint = ?1",
        [&fingerprint],
    )?;
    tx.execute(
        "INSERT INTO recent_appearances
         (id, label, fingerprint, theme, accent_color, custom_accent_hex, opacity, background_config_json, applied_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id,
            valid_label,
            fingerprint,
            theme_to_str(&valid_snap.theme),
            accent_to_str(&valid_snap.accent_color),
            valid_snap.custom_accent_hex,
            valid_snap.opacity,
            bg_json,
            now,
        ],
    )?;
    tx.execute(
        "DELETE FROM recent_appearances WHERE id NOT IN (
            SELECT id FROM recent_appearances ORDER BY applied_at DESC LIMIT ?1
         )",
        [MAX_RECENT_APPEARANCES as i64],
    )?;
    tx.commit()?;

    Ok(RecentAppearance {
        id,
        label: valid_label,
        fingerprint,
        theme: valid_snap.theme,
        accent_color: valid_snap.accent_color,
        custom_accent_hex: valid_snap.custom_accent_hex,
        opacity: valid_snap.opacity,
        background_config: valid_snap.background_config,
        applied_at: now,
    })
}

pub fn remove_recent_appearance(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute("DELETE FROM recent_appearances WHERE id = ?1", [id])?;
    Ok(())
}

pub fn clear_recent_appearances(db: &Database) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute("DELETE FROM recent_appearances", [])?;
    Ok(())
}

pub fn promote_recent_to_preset(
    db: &Database,
    recent_id: &str,
    name: &str,
) -> AppResult<AppearancePreset> {
    let conn = db.lock()?;
    let recent = list_recents_conn(&conn)?
        .into_iter()
        .find(|r| r.id == recent_id)
        .ok_or_else(|| AppError::NotFound(format!("Recent appearance '{recent_id}' not found.")))?;
    drop(conn);
    save_preset(
        db,
        name,
        None,
        None,
        &AppearanceSnapshot {
            theme: recent.theme,
            accent_color: recent.accent_color,
            custom_accent_hex: recent.custom_accent_hex,
            opacity: recent.opacity,
            background_config: recent.background_config,
        },
        false,
    )
}

pub fn apply_appearance_to_targets(
    db: &Database,
    snapshot: &AppearanceSnapshot,
    scope: &str,
    widget_ids: &[String],
    note_ids: &[String],
) -> AppResult<()> {
    let valid_snap = validate_appearance_snapshot(snapshot)?;
    let bg_json = serde_json::to_string(&valid_snap.background_config)?;
    let now = now_unix_millis()?;
    let theme_s = theme_to_str(&valid_snap.theme);
    let accent_s = accent_to_str(&valid_snap.accent_color);

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;
    match scope {
        "global" => {
            let mut prefs = crate::services::preferences_service::get_preferences_conn(&tx)?;
            prefs.theme = valid_snap.theme;
            prefs.accent_color = valid_snap.accent_color;
            prefs.custom_accent_color = valid_snap.custom_accent_hex;
            prefs.opacity = valid_snap.opacity;
            prefs.background_config = Some(valid_snap.background_config);
            crate::services::preferences_service::write_preferences_conn(&tx, prefs, now)?;
        }
        "widget" | "selected_widgets" => {
            for wid in widget_ids {
                tx.execute(
                    "UPDATE desktop_widgets
                     SET theme_override = ?1, accent_override = ?2, opacity_override = ?3, background_config_json = ?4, updated_at = ?5
                     WHERE id = ?6",
                    params![theme_s, accent_s, valid_snap.opacity, bg_json, now, wid],
                )?;
            }
        }
        "note" => {
            for nid in note_ids {
                tx.execute(
                    "UPDATE sticky_notes
                     SET theme_override = ?1, opacity = ?2, background_config_json = ?3, updated_at = ?4
                     WHERE id = ?5",
                    params![theme_s, valid_snap.opacity, bg_json, now, nid],
                )?;
            }
        }
        other => {
            return Err(AppError::Validation(format!(
                "Unsupported appearance apply scope: {other}"
            )));
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn capture_current_workspace_snapshot_conn(
    conn: &Connection,
) -> AppResult<WorkspaceSnapshotPayload> {
    let prefs = crate::services::preferences_service::get_preferences_conn(conn)?;
    let global_snapshot = AppearanceSnapshot {
        theme: prefs.theme,
        accent_color: prefs.accent_color,
        custom_accent_hex: prefs.custom_accent_color,
        opacity: prefs.opacity,
        background_config: prefs.background_config.unwrap_or_default(),
    };

    let mut w_stmt = conn.prepare(
        "SELECT id, name, theme_override, accent_override, opacity_override, background_config_json
         FROM desktop_widgets ORDER BY sort_order ASC, created_at ASC",
    )?;
    let w_rows = w_stmt.query_map([], |row| {
        let bg_raw: Option<String> = row.get(5)?;
        let bg = bg_raw
            .as_deref()
            .and_then(|s| serde_json::from_str::<BackgroundConfig>(s).ok());
        Ok(WorkspaceWidgetSnapshot {
            widget_id: row.get(0)?,
            widget_name: row.get(1)?,
            theme_override: row
                .get::<_, Option<String>>(2)?
                .as_deref()
                .map(str_to_theme),
            accent_override: row
                .get::<_, Option<String>>(3)?
                .as_deref()
                .map(str_to_accent),
            opacity_override: row.get(4)?,
            background_config: bg,
        })
    })?;
    let mut widget_snapshots = Vec::new();
    for r in w_rows {
        widget_snapshots.push(r?);
    }

    let mut n_stmt = conn.prepare(
        "SELECT id, title, theme_override, opacity, background_config_json
         FROM sticky_notes WHERE deleted_at IS NULL ORDER BY updated_at DESC",
    )?;
    let n_rows = n_stmt.query_map([], |row| {
        let bg_raw: Option<String> = row.get(4)?;
        let bg = bg_raw
            .as_deref()
            .and_then(|s| serde_json::from_str::<BackgroundConfig>(s).ok());
        Ok(WorkspaceNoteSnapshot {
            note_id: row.get(0)?,
            note_title: row
                .get::<_, Option<String>>(1)?
                .unwrap_or_else(|| "Untitled note".into()),
            theme_override: row
                .get::<_, Option<String>>(2)?
                .as_deref()
                .map(str_to_theme),
            opacity: row.get::<_, f64>(3)?,
            background_config: bg,
        })
    })?;
    let mut note_snapshots = Vec::new();
    for r in n_rows {
        note_snapshots.push(r?);
    }

    Ok(WorkspaceSnapshotPayload {
        global_snapshot,
        widget_snapshots,
        note_snapshots,
    })
}

pub fn save_workspace_theme(
    db: &Database,
    name: &str,
    description: Option<&str>,
) -> AppResult<WorkspaceTheme> {
    let valid_name = validate_theme_text(name, "Workspace theme name", 60)?;
    let valid_desc = validate_optional_theme_text(description, "Workspace description", 200)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    let snap = capture_current_workspace_snapshot_conn(&conn)?;
    let g_json = serde_json::to_string(&snap.global_snapshot)?;
    let w_json = serde_json::to_string(&snap.widget_snapshots)?;
    let n_json = serde_json::to_string(&snap.note_snapshots)?;

    conn.execute(
        "INSERT INTO workspace_themes
         (id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?7)",
        params![id, valid_name, valid_desc, g_json, w_json, n_json, now],
    )?;

    Ok(WorkspaceTheme {
        id,
        name: valid_name,
        description: valid_desc,
        is_starter: false,
        global_snapshot: snap.global_snapshot,
        widget_snapshots: snap.widget_snapshots,
        note_snapshots: snap.note_snapshots,
        created_at: now,
        updated_at: now,
    })
}

pub fn rename_workspace_theme(db: &Database, id: &str, name: &str) -> AppResult<()> {
    let valid_name = validate_theme_text(name, "Workspace theme name", 60)?;
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let affected = conn.execute(
        "UPDATE workspace_themes SET name = ?1, updated_at = ?2 WHERE id = ?3 AND is_starter = 0",
        params![valid_name, now, id],
    )?;
    if affected == 0 {
        return Err(AppError::Validation(
            "Workspace theme not found or is a protected starter theme.".into(),
        ));
    }
    Ok(())
}

pub fn duplicate_workspace_theme(db: &Database, id: &str) -> AppResult<WorkspaceTheme> {
    let conn = db.lock()?;
    let existing = list_workspaces_conn(&conn)?
        .into_iter()
        .find(|w| w.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Workspace theme '{id}' not found.")))?;
    let now = now_unix_millis()?;
    let new_id = Uuid::new_v4().to_string();
    let copy_name: String = format!("{} Copy", existing.name).chars().take(60).collect();
    let g_json = serde_json::to_string(&existing.global_snapshot)?;
    let w_json = serde_json::to_string(&existing.widget_snapshots)?;
    let n_json = serde_json::to_string(&existing.note_snapshots)?;
    conn.execute(
        "INSERT INTO workspace_themes
         (id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?7)",
        params![new_id, copy_name, existing.description, g_json, w_json, n_json, now],
    )?;
    Ok(WorkspaceTheme {
        id: new_id,
        name: copy_name,
        description: existing.description,
        is_starter: false,
        global_snapshot: existing.global_snapshot,
        widget_snapshots: existing.widget_snapshots,
        note_snapshots: existing.note_snapshots,
        created_at: now,
        updated_at: now,
    })
}

pub fn delete_workspace_theme(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let affected = conn.execute(
        "DELETE FROM workspace_themes WHERE id = ?1 AND is_starter = 0",
        [id],
    )?;
    if affected == 0 {
        return Err(AppError::Validation(
            "Workspace theme not found or is a protected starter theme.".into(),
        ));
    }
    Ok(())
}

pub fn apply_workspace_snapshot_conn(
    tx: &Connection,
    snap: &WorkspaceSnapshotPayload,
    now: i64,
    clear_unmatched: bool,
) -> AppResult<(usize, usize)> {
    let mut prefs = crate::services::preferences_service::get_preferences_conn(tx)?;
    prefs.theme = snap.global_snapshot.theme;
    prefs.accent_color = snap.global_snapshot.accent_color;
    prefs.custom_accent_color = snap.global_snapshot.custom_accent_hex.clone();
    prefs.opacity = snap.global_snapshot.opacity;
    prefs.background_config = Some(snap.global_snapshot.background_config.clone());
    crate::services::preferences_service::write_preferences_conn(tx, prefs, now)?;

    let mut w_map: HashMap<&str, &WorkspaceWidgetSnapshot> = HashMap::new();
    for w in &snap.widget_snapshots {
        w_map.insert(w.widget_id.as_str(), w);
    }

    let mut w_stmt = tx.prepare("SELECT id FROM desktop_widgets")?;
    let widget_ids: Vec<String> = w_stmt
        .query_map([], |r| r.get(0))?
        .collect::<Result<Vec<_>, _>>()?;
    drop(w_stmt);

    let mut affected_widgets = 0usize;
    for wid in widget_ids {
        if let Some(w_snap) = w_map.get(wid.as_str()) {
            let theme_opt = w_snap.theme_override.as_ref().map(theme_to_str);
            let accent_opt = w_snap.accent_override.as_ref().map(accent_to_str);
            let bg_opt = w_snap
                .background_config
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?;
            tx.execute(
                "UPDATE desktop_widgets
                 SET theme_override = ?1, accent_override = ?2, opacity_override = ?3, background_config_json = ?4, updated_at = ?5
                 WHERE id = ?6",
                params![
                    theme_opt,
                    accent_opt,
                    w_snap.opacity_override,
                    bg_opt,
                    now,
                    wid,
                ],
            )?;
            affected_widgets += 1;
        } else if clear_unmatched {
            tx.execute(
                "UPDATE desktop_widgets
                 SET theme_override = NULL, accent_override = NULL, opacity_override = NULL, background_config_json = NULL, updated_at = ?1
                 WHERE id = ?2",
                params![now, wid],
            )?;
            affected_widgets += 1;
        }
    }

    let mut affected_notes = 0usize;
    for n in &snap.note_snapshots {
        let theme_opt = n.theme_override.as_ref().map(theme_to_str);
        let bg_opt = n
            .background_config
            .as_ref()
            .map(serde_json::to_string)
            .transpose()?;
        let changed = tx.execute(
            "UPDATE sticky_notes
             SET theme_override = ?1, opacity = ?2, background_config_json = ?3, updated_at = ?4
             WHERE id = ?5 AND deleted_at IS NULL",
            params![theme_opt, n.opacity, bg_opt, now, n.note_id],
        )?;
        affected_notes += changed;
    }

    Ok((affected_widgets, affected_notes))
}

pub fn apply_workspace_theme(db: &Database, id: &str) -> AppResult<WorkspaceApplyResult> {
    let mut conn = db.lock()?;
    let ws = list_workspaces_conn(&conn)?
        .into_iter()
        .find(|w| w.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Workspace theme '{id}' not found.")))?;
    let previous_snapshot = capture_current_workspace_snapshot_conn(&conn)?;
    let now = now_unix_millis()?;
    let payload = WorkspaceSnapshotPayload {
        global_snapshot: ws.global_snapshot.clone(),
        widget_snapshots: ws.widget_snapshots.clone(),
        note_snapshots: ws.note_snapshots.clone(),
    };
    let tx = conn.transaction()?;
    let (affected_widgets, affected_notes) =
        apply_workspace_snapshot_conn(&tx, &payload, now, ws.is_starter)?;
    tx.commit()?;

    Ok(WorkspaceApplyResult {
        workspace: ws,
        previous_snapshot,
        affected_widgets,
        affected_notes,
    })
}

pub fn restore_workspace_snapshot(
    db: &Database,
    snapshot: &WorkspaceSnapshotPayload,
) -> AppResult<(usize, usize)> {
    let mut conn = db.lock()?;
    let now = now_unix_millis()?;
    let tx = conn.transaction()?;
    let counts = apply_workspace_snapshot_conn(&tx, snapshot, now, false)?;
    tx.commit()?;
    Ok(counts)
}

pub fn export_preset_to_dewtheme_str(
    db: &Database,
    bg_dir: Option<&Path>,
    preset_id: &str,
) -> AppResult<String> {
    let conn = db.lock()?;
    let preset = list_presets_conn(&conn)?
        .into_iter()
        .find(|p| p.id == preset_id)
        .ok_or_else(|| AppError::NotFound(format!("Theme preset '{preset_id}' not found.")))?;

    let mut embedded_assets = Vec::new();
    let mut exported_bg = preset.background_config;
    if exported_bg.mode == BackgroundMode::Image {
        if let (Some(dir), Some(asset_id)) = (bg_dir, exported_bg.image_asset_id.clone()) {
            let row: Option<(String, String, u32, u32, i64)> = conn
                .query_row(
                    "SELECT sha256, mime_type, width, height, byte_size FROM background_assets WHERE id = ?1",
                    [&asset_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
                .optional()?;
            if let Some((sha256, mime_type, width, height, byte_size)) = row {
                let path = asset_file_path(dir, &asset_id, &mime_type)?;
                if path.is_file() {
                    let bytes = fs::read(path)?;
                    // Replace internal DB asset UUID with an anonymous portable reference ID
                    let portable_id = "asset-1".to_string();
                    exported_bg.image_asset_id = Some(portable_id.clone());
                    embedded_assets.push(DewthemeEmbeddedAsset {
                        id: portable_id,
                        sha256,
                        mime_type,
                        width,
                        height,
                        byte_size: byte_size as u64,
                        data_base64: base64::engine::general_purpose::STANDARD.encode(bytes),
                    });
                }
            }
        }
    }

    let file = DewthemeFile {
        schema_version: DEWTHEME_SCHEMA_VERSION,
        kind: DEWTHEME_KIND.to_string(),
        name: preset.name,
        description: preset.description,
        author: preset.author,
        theme: preset.theme,
        accent_color: preset.accent_color,
        custom_accent_hex: preset.custom_accent_hex,
        opacity: preset.opacity,
        background_config: exported_bg,
        embedded_assets,
    };
    Ok(serde_json::to_string_pretty(&file)?)
}

fn validate_dewtheme_raw(raw: &str) -> AppResult<DewthemeFile> {
    if raw.len() > MAX_DEWTHEME_FILE_BYTES {
        return Err(AppError::Validation(
            "Theme file exceeds the 20 MB maximum size limit.".into(),
        ));
    }
    let parsed: DewthemeFile = serde_json::from_str(raw)
        .map_err(|err| AppError::Validation(format!("Invalid .dewtheme file structure: {err}")))?;
    if parsed.schema_version != DEWTHEME_SCHEMA_VERSION {
        return Err(AppError::Validation(format!(
            "Unsupported .dewtheme schemaVersion {}.",
            parsed.schema_version
        )));
    }
    if parsed.kind != DEWTHEME_KIND {
        return Err(AppError::Validation(format!(
            "Invalid .dewtheme kind '{}'.",
            parsed.kind
        )));
    }
    let name = validate_theme_text(&parsed.name, "Theme name", 60)?;
    let description =
        validate_optional_theme_text(parsed.description.as_deref(), "Theme description", 200)?;
    let author = validate_optional_theme_text(parsed.author.as_deref(), "Author name", 60)?;
    let snap = validate_appearance_snapshot(&AppearanceSnapshot {
        theme: parsed.theme,
        accent_color: parsed.accent_color,
        custom_accent_hex: parsed.custom_accent_hex.clone(),
        opacity: parsed.opacity,
        background_config: parsed.background_config.clone(),
    })?;
    let bg = validate_background_config(&snap.background_config)?;

    for asset in &parsed.embedded_assets {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(asset.data_base64.trim())
            .map_err(|_| {
                AppError::Validation("Corrupted base64 image in .dewtheme file.".into())
            })?;
        let mut hasher = Sha256::new();
        hasher.update(&bytes);
        let actual_sha = format!("{:x}", hasher.finalize());
        if !actual_sha.eq_ignore_ascii_case(asset.sha256.trim()) {
            return Err(AppError::Validation(
                "Embedded image failed SHA-256 integrity verification.".into(),
            ));
        }
        let _ = validate_and_normalize_image_bytes(&bytes)?;
    }

    Ok(DewthemeFile {
        schema_version: DEWTHEME_SCHEMA_VERSION,
        kind: DEWTHEME_KIND.to_string(),
        name,
        description,
        author,
        theme: snap.theme,
        accent_color: snap.accent_color,
        custom_accent_hex: snap.custom_accent_hex,
        opacity: snap.opacity,
        background_config: bg,
        embedded_assets: parsed.embedded_assets,
    })
}

pub fn preview_dewtheme_str(db: &Database, raw: &str) -> AppResult<DewthemeImportPreview> {
    let valid = validate_dewtheme_raw(raw)?;
    let conn = db.lock()?;
    let conflict = list_presets_conn(&conn)?
        .into_iter()
        .find(|p| p.name.eq_ignore_ascii_case(&valid.name));
    Ok(DewthemeImportPreview {
        name: valid.name,
        description: valid.description,
        author: valid.author,
        theme: valid.theme,
        accent_color: valid.accent_color,
        custom_accent_hex: valid.custom_accent_hex,
        opacity: valid.opacity,
        background_config: valid.background_config,
        embedded_asset_count: valid.embedded_assets.len(),
        has_name_conflict: conflict.is_some(),
        conflicting_preset_id: conflict.map(|c| c.id),
    })
}

pub fn import_dewtheme_str(
    db: &Database,
    bg_dir: Option<&Path>,
    raw: &str,
    resolution: ThemeConflictResolution,
) -> AppResult<Option<AppearancePreset>> {
    if resolution == ThemeConflictResolution::Cancel {
        return Ok(None);
    }
    let valid = validate_dewtheme_raw(raw)?;
    let mut id_remap: HashMap<String, String> = HashMap::new();
    if let Some(dir) = bg_dir {
        for asset in &valid.embedded_assets {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(asset.data_base64.trim())
                .map_err(|_| AppError::Validation("Invalid base64 image.".into()))?;
            let norm = validate_and_normalize_image_bytes(&bytes)?;
            let stored = store_normalized_image(db, dir, norm)?;
            id_remap.insert(asset.id.clone(), stored.asset.id);
        }
    }

    let mut conn = db.lock()?;
    let conflict = list_presets_conn(&conn)?
        .into_iter()
        .find(|p| p.name.eq_ignore_ascii_case(&valid.name));

    let tx = conn.transaction()?;

    let mut final_bg = valid.background_config.clone();
    if final_bg.mode == BackgroundMode::Image {
        if let Some(old_id) = &final_bg.image_asset_id {
            if let Some(new_id) = id_remap.get(old_id) {
                final_bg.image_asset_id = Some(new_id.clone());
            }
        }
    }
    let bg_json = serde_json::to_string(&final_bg)?;
    let now = now_unix_millis()?;

    let final_preset = if let (ThemeConflictResolution::Replace, Some(existing)) =
        (resolution, conflict.as_ref())
    {
        tx.execute(
            "UPDATE appearance_presets
             SET description = ?1, author = ?2, source = 'imported', theme = ?3, accent_color = ?4, custom_accent_hex = ?5, opacity = ?6, background_config_json = ?7, updated_at = ?8
             WHERE id = ?9",
            params![
                valid.description,
                valid.author,
                theme_to_str(&valid.theme),
                accent_to_str(&valid.accent_color),
                valid.custom_accent_hex,
                valid.opacity,
                bg_json,
                now,
                existing.id,
            ],
        )?;
        AppearancePreset {
            id: existing.id.clone(),
            name: existing.name.clone(),
            description: valid.description,
            author: valid.author,
            source: "imported".into(),
            theme: valid.theme,
            accent_color: valid.accent_color,
            custom_accent_hex: valid.custom_accent_hex,
            opacity: valid.opacity,
            background_config: final_bg,
            is_favorite: existing.is_favorite,
            created_at: existing.created_at,
            updated_at: now,
        }
    } else {
        let mut final_name = valid.name.clone();
        if conflict.is_some() {
            let base: String = final_name.chars().take(48).collect();
            final_name = format!("{base} (Imported)");
        }
        let new_id = Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO appearance_presets
             (id, name, description, author, source, theme, accent_color, custom_accent_hex, opacity, background_config_json, is_favorite, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'imported', ?5, ?6, ?7, ?8, ?9, 0, ?10, ?10)",
            params![
                new_id,
                final_name,
                valid.description,
                valid.author,
                theme_to_str(&valid.theme),
                accent_to_str(&valid.accent_color),
                valid.custom_accent_hex,
                valid.opacity,
                bg_json,
                now,
            ],
        )?;
        AppearancePreset {
            id: new_id,
            name: final_name,
            description: valid.description,
            author: valid.author,
            source: "imported".into(),
            theme: valid.theme,
            accent_color: valid.accent_color,
            custom_accent_hex: valid.custom_accent_hex,
            opacity: valid.opacity,
            background_config: final_bg,
            is_favorite: false,
            created_at: now,
            updated_at: now,
        }
    };

    tx.commit()?;
    Ok(Some(final_preset))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::widget::CreateWidgetInput;
    use crate::services::{background_asset_service, widget_service};
    use image::{ImageBuffer, Rgb};
    use std::io::Cursor;

    struct TestTempDir(std::path::PathBuf);
    impl TestTempDir {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!("dewdrop-lib-test-{}", Uuid::new_v4()));
            fs::create_dir_all(&p).unwrap();
            Self(p)
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TestTempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn make_png_bytes(w: u32, h: u32) -> Vec<u8> {
        let mut img = ImageBuffer::<Rgb<u8>, Vec<u8>>::new(w, h);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = Rgb([(x % 255) as u8, (y % 255) as u8, 130]);
        }
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    #[test]
    fn presets_favorites_recents_and_asset_protection_work_end_to_end() {
        let db = Database::open_in_memory().unwrap();
        let dir = TestTempDir::new();
        ensure_starter_workspace_themes(&db).unwrap();
        assert_eq!(get_library_state(&db).unwrap().workspaces.len(), 6);

        let imported = background_asset_service::store_normalized_image(
            &db,
            dir.path(),
            validate_and_normalize_image_bytes(&make_png_bytes(48, 48)).unwrap(),
        )
        .unwrap();

        let snap = AppearanceSnapshot {
            theme: ThemeMode::Dark,
            accent_color: AccentColor::Sky,
            custom_accent_hex: None,
            opacity: 0.94,
            background_config: BackgroundConfig {
                mode: BackgroundMode::Image,
                image_asset_id: Some(imported.asset.id.clone()),
                ..Default::default()
            },
        };

        let preset =
            save_preset(&db, "Ocean Photo", Some("Calm ocean"), None, &snap, true).unwrap();
        let dup = duplicate_preset(&db, &preset.id).unwrap();
        assert_eq!(dup.name, "Ocean Photo Copy");

        // Favorites deduplicate by fingerprint
        let f1 = add_favorite_appearance(&db, "Ocean Fav", Some(&preset.id), &snap).unwrap();
        let f2 = add_favorite_appearance(&db, "Ocean Fav 2", Some(&preset.id), &snap).unwrap();
        assert_eq!(f1.id, f2.id);

        // Recents deduplicate and cap at 12
        for i in 0..15 {
            let s = AppearanceSnapshot {
                theme: ThemeMode::Light,
                accent_color: AccentColor::Sage,
                custom_accent_hex: None,
                opacity: 0.92,
                background_config: BackgroundConfig {
                    mode: BackgroundMode::Solid,
                    solid_color: Some(format!("#{:02X}F0E8", 16 + i)),
                    ..Default::default()
                },
            };
            record_recent_appearance(&db, &format!("Recent {i}"), &s).unwrap();
        }
        assert_eq!(get_library_state(&db).unwrap().recents.len(), 12);

        // Image referenced by preset + favorite cannot be cleaned up
        assert_eq!(
            background_asset_service::cleanup_unused_background_assets(&db, dir.path(), &[])
                .unwrap(),
            0
        );

        // Deleting preset does not alter widgets already using its copied background
        let w = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "W1".into(),
                background_config: Some(snap.background_config.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        delete_preset(&db, &preset.id).unwrap();
        delete_preset(&db, &dup.id).unwrap();
        assert_eq!(
            widget_service::get_widget(&db, &w.id)
                .unwrap()
                .unwrap()
                .background_config,
            Some(snap.background_config)
        );
    }

    #[test]
    fn dewtheme_roundtrip_conflict_resolution_and_security_validation() {
        let db1 = Database::open_in_memory().unwrap();
        let dir1 = TestTempDir::new();
        let imported = background_asset_service::store_normalized_image(
            &db1,
            dir1.path(),
            validate_and_normalize_image_bytes(&make_png_bytes(40, 40)).unwrap(),
        )
        .unwrap();
        let snap = AppearanceSnapshot {
            theme: ThemeMode::Dark,
            accent_color: AccentColor::Sage,
            custom_accent_hex: Some("#467A6B".into()),
            opacity: 0.95,
            background_config: BackgroundConfig {
                mode: BackgroundMode::Image,
                image_asset_id: Some(imported.asset.id),
                ..Default::default()
            },
        };
        let p = save_preset(
            &db1,
            "Emerald Mist",
            Some("Portable test"),
            Some("Mohit"),
            &snap,
            false,
        )
        .unwrap();
        let exported = export_preset_to_dewtheme_str(&db1, Some(dir1.path()), &p.id).unwrap();

        let db2 = Database::open_in_memory().unwrap();
        let dir2 = TestTempDir::new();
        let preview = preview_dewtheme_str(&db2, &exported).unwrap();
        assert_eq!(preview.name, "Emerald Mist");
        assert_eq!(preview.embedded_asset_count, 1);
        assert!(!preview.has_name_conflict);

        let imported_p = import_dewtheme_str(
            &db2,
            Some(dir2.path()),
            &exported,
            ThemeConflictResolution::KeepBoth,
        )
        .unwrap()
        .unwrap();
        assert_eq!(imported_p.name, "Emerald Mist");
        assert!(imported_p.background_config.image_asset_id.is_some());

        // Conflict KeepBoth creates "(Imported)" and Cancel returns None
        let preview2 = preview_dewtheme_str(&db2, &exported).unwrap();
        assert!(preview2.has_name_conflict);
        assert!(import_dewtheme_str(
            &db2,
            Some(dir2.path()),
            &exported,
            ThemeConflictResolution::Cancel
        )
        .unwrap()
        .is_none());
        let dup_p = import_dewtheme_str(
            &db2,
            Some(dir2.path()),
            &exported,
            ThemeConflictResolution::KeepBoth,
        )
        .unwrap()
        .unwrap();
        assert!(dup_p.name.contains("(Imported)"));

        // Rejects unknown fields, script tags, remote URLs, and wrong schemaVersion
        assert!(
            preview_dewtheme_str(&db2, r#"{"schemaVersion":2,"kind":"dewdrop-theme"}"#).is_err()
        );
        let bad_script = exported.replace("Emerald Mist", "<script>alert(1)</script>");
        assert!(preview_dewtheme_str(&db2, &bad_script).is_err());
        let bad_url = exported.replace("Portable test", "https://evil.example/a.css");
        assert!(preview_dewtheme_str(&db2, &bad_url).is_err());
    }

    #[test]
    fn workspace_themes_apply_and_restore_without_touching_bounds_or_modes() {
        let db = Database::open_in_memory().unwrap();
        ensure_starter_workspace_themes(&db).unwrap();
        let w = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Focus".into(),
                window_mode: Some(crate::models::window_mode::WindowMode::Desktop),
                pos_x: Some(120),
                pos_y: Some(240),
                ..Default::default()
            },
        )
        .unwrap();
        let saved_ws = save_workspace_theme(&db, "My Space", None).unwrap();
        let applied = apply_workspace_theme(&db, "starter-midnight-focus").unwrap();
        assert!(applied.affected_widgets >= 1);

        let w_after = widget_service::get_widget(&db, &w.id).unwrap().unwrap();
        assert_eq!(
            w_after.window_mode,
            crate::models::window_mode::WindowMode::Desktop
        );
        assert_eq!(w_after.pos_x, Some(120));

        restore_workspace_snapshot(&db, &applied.previous_snapshot).unwrap();
        let w_restored = widget_service::get_widget(&db, &w.id).unwrap().unwrap();
        assert_eq!(
            w_restored.window_mode,
            crate::models::window_mode::WindowMode::Desktop
        );
        delete_workspace_theme(&db, &saved_ws.id).unwrap();
    }

    #[test]
    fn workspace_restore_preserves_inheritance_unmatched_widgets_and_skips_deleted() {
        let db = Database::open_in_memory().unwrap();
        ensure_starter_workspace_themes(&db).unwrap();

        // Inheriting widget (all overrides None) + custom widget (explicit background override)
        let inheriting = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Inheriting".into(),
                ..Default::default()
            },
        )
        .unwrap();
        let custom_bg = BackgroundConfig {
            mode: BackgroundMode::Solid,
            solid_color: Some("#223344".into()),
            ..Default::default()
        };
        let custom = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Custom".into(),
                background_config: Some(custom_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();

        let saved_user_ws = save_workspace_theme(&db, "User Space", None).unwrap();

        // Apply starter workspace -> clears overrides on existing widgets
        let applied_starter = apply_workspace_theme(&db, "starter-midnight-focus").unwrap();

        // Create a brand new widget AFTER applying starter workspace
        let newly_created_bg = BackgroundConfig {
            mode: BackgroundMode::Solid,
            solid_color: Some("#445566".into()),
            ..Default::default()
        };
        let newly_created = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "NewWidget".into(),
                background_config: Some(newly_created_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();

        // Restore Previous -> inheriting stays inheriting (None!), custom restores custom_bg,
        // and newly_created (unmatched) retains its own custom background!
        restore_workspace_snapshot(&db, &applied_starter.previous_snapshot).unwrap();

        let inh_after = widget_service::get_widget(&db, &inheriting.id)
            .unwrap()
            .unwrap();
        assert!(inh_after.theme_override.is_none());
        assert!(inh_after.accent_override.is_none());
        assert!(inh_after.opacity_override.is_none());
        assert!(inh_after.background_config.is_none());

        let cust_after = widget_service::get_widget(&db, &custom.id)
            .unwrap()
            .unwrap();
        assert_eq!(cust_after.background_config, Some(custom_bg));

        let new_after = widget_service::get_widget(&db, &newly_created.id)
            .unwrap()
            .unwrap();
        assert_eq!(new_after.background_config, Some(newly_created_bg.clone()));

        // Delete inheriting widget, then apply saved user workspace -> deleted widget skipped safely,
        // newly_created still preserved!
        widget_service::delete_widget(&db, &inheriting.id).unwrap();
        let applied_user = apply_workspace_theme(&db, &saved_user_ws.id).unwrap();
        assert_eq!(applied_user.affected_widgets, 1);
        let new_after_user = widget_service::get_widget(&db, &newly_created.id)
            .unwrap()
            .unwrap();
        assert_eq!(new_after_user.background_config, Some(newly_created_bg));
    }
}
