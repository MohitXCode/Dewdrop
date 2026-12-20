use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{
    AppPreferences, UpdatePreferencesInput, DEFAULT_GLOBAL_SHORTCUT, DEFAULT_LIST_ID,
    DEFAULT_LIST_TITLE, MAX_LIST_TITLE_CHARS, MAX_OPACITY, MIN_OPACITY, MIN_WINDOW_HEIGHT,
    MIN_WINDOW_WIDTH,
};

const PREFERENCES_KEY: &str = "app_preferences";

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

fn validate_list_title(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("List title cannot be empty".into()));
    }
    if trimmed.chars().count() > MAX_LIST_TITLE_CHARS {
        return Err(AppError::Validation(format!(
            "List title cannot exceed {MAX_LIST_TITLE_CHARS} characters"
        )));
    }
    Ok(trimmed.to_string())
}

fn is_valid_hhmm(raw: &str) -> bool {
    let Some((hh, mm)) = raw.split_once(':') else {
        return false;
    };
    if hh.len() != 2 || mm.len() != 2 {
        return false;
    }
    matches!(
        (hh.parse::<u32>(), mm.parse::<u32>()),
        (Ok(h), Ok(m)) if h < 24 && m < 60
    )
}

fn sanitize_preferences(mut prefs: AppPreferences) -> AppPreferences {
    if !prefs.opacity.is_finite() {
        prefs.opacity = AppPreferences::default().opacity;
    } else {
        prefs.opacity = prefs.opacity.clamp(MIN_OPACITY, MAX_OPACITY);
    }

    let trimmed_title = prefs.list_title.trim();
    if trimmed_title.is_empty() {
        prefs.list_title = DEFAULT_LIST_TITLE.to_string();
    } else {
        prefs.list_title = trimmed_title.chars().take(MAX_LIST_TITLE_CHARS).collect();
    }

    let trimmed_shortcut = prefs.global_shortcut.trim();
    if trimmed_shortcut.is_empty() {
        prefs.global_shortcut = DEFAULT_GLOBAL_SHORTCUT.to_string();
    } else {
        prefs.global_shortcut = trimmed_shortcut.to_string();
    }

    let trimmed_selected = prefs.selected_list_id.trim();
    if trimmed_selected.is_empty() {
        prefs.selected_list_id = DEFAULT_LIST_ID.to_string();
    } else {
        prefs.selected_list_id = trimmed_selected.to_string();
    }

    if !is_valid_hhmm(&prefs.default_reminder_time) {
        prefs.default_reminder_time = "09:00".to_string();
    }
    if !is_valid_hhmm(&prefs.quiet_hours_start) {
        prefs.quiet_hours_start = "22:00".to_string();
    }
    if !is_valid_hhmm(&prefs.quiet_hours_end) {
        prefs.quiet_hours_end = "08:00".to_string();
    }

    prefs.window_width = prefs.window_width.max(MIN_WINDOW_WIDTH);
    prefs.window_height = prefs.window_height.max(MIN_WINDOW_HEIGHT);
    prefs
}

pub fn get_preferences(db: &Database) -> AppResult<AppPreferences> {
    let conn = db.lock()?;
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            [PREFERENCES_KEY],
            |row| row.get(0),
        )
        .optional()?;

    match raw {
        Some(json) => {
            let parsed: AppPreferences = serde_json::from_str(&json)?;
            Ok(sanitize_preferences(parsed))
        }
        None => Ok(AppPreferences::default()),
    }
}

pub fn update_preferences(
    db: &Database,
    input: UpdatePreferencesInput,
) -> AppResult<AppPreferences> {
    let mut current = get_preferences(db)?;

    if let Some(theme) = input.theme {
        current.theme = theme;
    }
    if let Some(accent_color) = input.accent_color {
        current.accent_color = accent_color;
    }
    if let Some(opacity) = input.opacity {
        if !opacity.is_finite() {
            return Err(AppError::Validation(
                "Opacity must be a finite number".into(),
            ));
        }
        current.opacity = opacity;
    }
    if let Some(always_on_top) = input.always_on_top {
        current.always_on_top = always_on_top;
    }
    if let Some(launch_at_startup) = input.launch_at_startup {
        current.launch_at_startup = launch_at_startup;
    }
    if let Some(remember_position) = input.remember_position {
        current.remember_position = remember_position;
    }
    if let Some(remember_size) = input.remember_size {
        current.remember_size = remember_size;
    }
    if let Some(show_completed) = input.show_completed {
        current.show_completed = show_completed;
    }
    if let Some(move_completed_to_bottom) = input.move_completed_to_bottom {
        current.move_completed_to_bottom = move_completed_to_bottom;
    }
    if let Some(sort_by_priority) = input.sort_by_priority {
        current.sort_by_priority = sort_by_priority;
    }
    if let Some(selected_list_id) = input.selected_list_id {
        let trimmed = selected_list_id.trim();
        if !trimmed.is_empty() {
            current.selected_list_id = trimmed.to_string();
        }
    }
    if let Some(global_shortcut_enabled) = input.global_shortcut_enabled {
        current.global_shortcut_enabled = global_shortcut_enabled;
    }
    if let Some(global_shortcut) = input.global_shortcut {
        let trimmed = global_shortcut.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation(
                "Global shortcut cannot be empty".into(),
            ));
        }
        current.global_shortcut = trimmed.to_string();
    }
    if let Some(list_title) = input.list_title {
        current.list_title = validate_list_title(&list_title)?;
    }
    if let Some(reminders_enabled) = input.reminders_enabled {
        current.reminders_enabled = reminders_enabled;
    }
    if let Some(default_reminder_time) = input.default_reminder_time {
        let trimmed = default_reminder_time.trim();
        if !is_valid_hhmm(trimmed) {
            return Err(AppError::Validation(
                "Default reminder time must use HH:MM 24-hour format".into(),
            ));
        }
        current.default_reminder_time = trimmed.to_string();
    }
    if let Some(reminder_sound_enabled) = input.reminder_sound_enabled {
        current.reminder_sound_enabled = reminder_sound_enabled;
    }
    if let Some(quiet_hours_enabled) = input.quiet_hours_enabled {
        current.quiet_hours_enabled = quiet_hours_enabled;
    }
    if let Some(quiet_hours_start) = input.quiet_hours_start {
        let trimmed = quiet_hours_start.trim();
        if !is_valid_hhmm(trimmed) {
            return Err(AppError::Validation(
                "Quiet hours start must use HH:MM 24-hour format".into(),
            ));
        }
        current.quiet_hours_start = trimmed.to_string();
    }
    if let Some(quiet_hours_end) = input.quiet_hours_end {
        let trimmed = quiet_hours_end.trim();
        if !is_valid_hhmm(trimmed) {
            return Err(AppError::Validation(
                "Quiet hours end must use HH:MM 24-hour format".into(),
            ));
        }
        current.quiet_hours_end = trimmed.to_string();
    }
    if let Some(missed_reminder_behavior) = input.missed_reminder_behavior {
        current.missed_reminder_behavior = missed_reminder_behavior;
    }
    if let Some(show_task_title_in_notifications) = input.show_task_title_in_notifications {
        current.show_task_title_in_notifications = show_task_title_in_notifications;
    }
    if let Some(smart_parsing_enabled) = input.smart_parsing_enabled {
        current.smart_parsing_enabled = smart_parsing_enabled;
    }
    if let Some(x) = input.window_x {
        current.window_x = Some(x);
    }
    if let Some(y) = input.window_y {
        current.window_y = Some(y);
    }
    if let Some(width) = input.window_width {
        current.window_width = width;
    }
    if let Some(height) = input.window_height {
        current.window_height = height;
    }

    let sanitized = sanitize_preferences(current);
    let json = serde_json::to_string(&sanitized)?;
    let now = now_unix_millis()?;

    let conn = db.lock()?;
    conn.execute(
        "
        INSERT INTO preferences (key, value, updated_at)
        VALUES (?1, ?2, ?3)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        ",
        params![PREFERENCES_KEY, json, now],
    )?;

    Ok(sanitized)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::preferences::{AccentColor, ThemeMode};

    #[test]
    fn returns_defaults_and_persists_sanitized_updates() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let defaults = get_preferences(&db).expect("defaults");
        assert_eq!(defaults, AppPreferences::default());

        let updated = update_preferences(
            &db,
            UpdatePreferencesInput {
                theme: Some(ThemeMode::Dark),
                accent_color: Some(AccentColor::Sky),
                opacity: Some(0.1),
                always_on_top: Some(true),
                launch_at_startup: Some(true),
                show_completed: Some(false),
                list_title: Some("  Focus Queue  ".into()),
                window_width: Some(120),
                ..Default::default()
            },
        )
        .expect("update preferences");

        assert_eq!(updated.theme, ThemeMode::Dark);
        assert_eq!(updated.accent_color, AccentColor::Sky);
        assert_eq!(updated.opacity, MIN_OPACITY);
        assert!(updated.always_on_top);
        assert!(updated.launch_at_startup);
        assert!(!updated.show_completed);
        assert_eq!(updated.list_title, "Focus Queue");
        assert_eq!(updated.window_width, MIN_WINDOW_WIDTH);

        let reloaded = get_preferences(&db).expect("reload");
        assert_eq!(reloaded, updated);
    }

    #[test]
    fn deserializes_legacy_preferences_payload_with_defaults() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let legacy_json = r#"{"theme":"dark","opacity":0.9,"alwaysOnTop":true,"windowX":10,"windowY":20,"windowWidth":380,"windowHeight":540}"#;
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO preferences (key, value, updated_at) VALUES (?1, ?2, 1)",
                params![PREFERENCES_KEY, legacy_json],
            )
            .expect("insert legacy prefs");
        }

        let loaded = get_preferences(&db).expect("load legacy prefs");
        assert_eq!(loaded.theme, ThemeMode::Dark);
        assert_eq!(loaded.accent_color, AccentColor::Sage);
        assert_eq!(loaded.list_title, "Today");
        assert!(!loaded.launch_at_startup);
        assert!(loaded.remember_position);
        assert!(loaded.remember_size);
        assert!(loaded.show_completed);
        assert!(loaded.move_completed_to_bottom);
    }

    #[test]
    fn rejects_empty_list_title() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let err = update_preferences(
            &db,
            UpdatePreferencesInput {
                list_title: Some("   ".into()),
                ..Default::default()
            },
        )
        .expect_err("empty title should fail");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn surfaces_serialization_error_without_wiping_corrupt_preferences_row() {
        let db = Database::open_in_memory().expect("in-memory DB");
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO preferences (key, value, updated_at) VALUES (?1, ?2, 1)",
                params![PREFERENCES_KEY, "{not valid json"],
            )
            .expect("insert corrupt prefs");
        }

        let err = get_preferences(&db).expect_err("corrupt json should error");
        assert!(matches!(err, AppError::Serialization(_)));

        // Corrupt row remains intact rather than being silently overwritten.
        let conn = db.lock().expect("lock");
        let raw: String = conn
            .query_row(
                "SELECT value FROM preferences WHERE key = ?1",
                [PREFERENCES_KEY],
                |row| row.get(0),
            )
            .expect("row still exists");
        assert_eq!(raw, "{not valid json");
    }
}
