use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{
    AppPreferences, UpdatePreferencesInput, DEFAULT_GLOBAL_SHORTCUT, DEFAULT_LIST_ID,
    DEFAULT_LIST_TITLE, DEFAULT_QUICK_CAPTURE_SHORTCUT, MAX_LIST_TITLE_CHARS, MAX_OPACITY,
    MIN_OPACITY, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH, SETTINGS_MIN_HEIGHT, SETTINGS_MIN_WIDTH,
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

fn normalize_hex_color(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() != 7 || !trimmed.starts_with('#') {
        return None;
    }
    if trimmed[1..].bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(trimmed.to_ascii_uppercase())
    } else {
        None
    }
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

    prefs.settings_window_width = prefs.settings_window_width.clamp(SETTINGS_MIN_WIDTH, 3840);
    prefs.settings_window_height = prefs
        .settings_window_height
        .clamp(SETTINGS_MIN_HEIGHT, 2160);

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

    let trimmed_qc_shortcut = prefs.quick_capture_shortcut.trim();
    if trimmed_qc_shortcut.is_empty() {
        prefs.quick_capture_shortcut = DEFAULT_QUICK_CAPTURE_SHORTCUT.to_string();
    } else {
        prefs.quick_capture_shortcut = trimmed_qc_shortcut.to_string();
    }

    prefs.quick_capture_default_list_id = prefs
        .quick_capture_default_list_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);

    prefs.quick_capture_last_list_id = prefs
        .quick_capture_last_list_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);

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
    prefs.custom_accent_color = prefs
        .custom_accent_color
        .as_deref()
        .and_then(normalize_hex_color);

    prefs.window_width = prefs.window_width.max(MIN_WINDOW_WIDTH);
    prefs.window_height = prefs.window_height.max(MIN_WINDOW_HEIGHT);
    prefs.focus_duration_minutes = prefs.focus_duration_minutes.clamp(
        crate::models::focus::MIN_FOCUS_DURATION_MINUTES,
        crate::models::focus::MAX_FOCUS_DURATION_MINUTES,
    );
    prefs.short_break_minutes = prefs.short_break_minutes.clamp(
        crate::models::focus::MIN_SHORT_BREAK_MINUTES,
        crate::models::focus::MAX_SHORT_BREAK_MINUTES,
    );
    prefs.long_break_minutes = prefs.long_break_minutes.clamp(
        crate::models::focus::MIN_LONG_BREAK_MINUTES,
        crate::models::focus::MAX_LONG_BREAK_MINUTES,
    );
    prefs.sessions_before_long_break = prefs.sessions_before_long_break.clamp(
        crate::models::focus::MIN_SESSIONS_BEFORE_LONG_BREAK,
        crate::models::focus::MAX_SESSIONS_BEFORE_LONG_BREAK,
    );
    prefs.background_config = prefs
        .background_config
        .and_then(|cfg| crate::models::background::validate_background_config(&cfg).ok());
    prefs
}

pub(crate) fn get_preferences_conn(conn: &rusqlite::Connection) -> AppResult<AppPreferences> {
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

pub(crate) fn write_preferences_conn(
    conn: &rusqlite::Connection,
    prefs: AppPreferences,
    now: i64,
) -> AppResult<AppPreferences> {
    let sanitized = sanitize_preferences(prefs);
    let json = serde_json::to_string(&sanitized)?;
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

pub fn get_preferences(db: &Database) -> AppResult<AppPreferences> {
    let conn = db.lock()?;
    get_preferences_conn(&conn)
}

pub fn update_preferences(
    db: &Database,
    input: UpdatePreferencesInput,
) -> AppResult<AppPreferences> {
    let conn = db.lock()?;
    update_preferences_conn(&conn, input)
}

pub(crate) fn update_preferences_conn(
    conn: &rusqlite::Connection,
    input: UpdatePreferencesInput,
) -> AppResult<AppPreferences> {
    let mut current = get_preferences_conn(conn)?;

    if let Some(theme) = input.theme {
        current.theme = theme;
    }
    if let Some(theme_preset) = input.theme_preset {
        current.theme_preset = theme_preset;
    }
    if let Some(accent_color) = input.accent_color {
        current.accent_color = accent_color;
    }
    if input.clear_custom_accent_color.unwrap_or(false) {
        current.custom_accent_color = None;
    } else if let Some(raw_hex) = input.custom_accent_color {
        let normalized = normalize_hex_color(&raw_hex).ok_or_else(|| {
            AppError::Validation("Custom accent color must be a #RRGGBB hex value".into())
        })?;
        current.custom_accent_color = Some(normalized);
    }
    if let Some(opacity) = input.opacity {
        if !opacity.is_finite() {
            return Err(AppError::Validation(
                "Opacity must be a finite number".into(),
            ));
        }
        current.opacity = opacity;
    }
    if let Some(background_material) = input.background_material {
        current.background_material = background_material;
    }
    if let Some(corner_radius) = input.corner_radius {
        current.corner_radius = corner_radius;
    }
    if let Some(font_family) = input.font_family {
        current.font_family = font_family;
    }
    if let Some(font_size) = input.font_size {
        current.font_size = font_size;
    }
    if let Some(task_density) = input.task_density {
        current.task_density = task_density;
    }
    if let Some(reduce_motion) = input.reduce_motion {
        current.reduce_motion = reduce_motion;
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
    if let Some(lock_position) = input.lock_position {
        current.lock_position = lock_position;
    }
    if let Some(lock_size) = input.lock_size {
        current.lock_size = lock_size;
    }
    if let Some(auto_focus_composer) = input.auto_focus_composer {
        current.auto_focus_composer = auto_focus_composer;
    }
    if let Some(show_task_count) = input.show_task_count {
        current.show_task_count = show_task_count;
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
    if let Some(enabled) = input.quick_capture_enabled {
        current.quick_capture_enabled = enabled;
    }
    if let Some(qc_shortcut) = input.quick_capture_shortcut {
        let trimmed = qc_shortcut.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation(
                "Quick Capture shortcut cannot be empty".into(),
            ));
        }
        current.quick_capture_shortcut = trimmed.to_string();
    }
    if input.clear_quick_capture_default_list_id.unwrap_or(false) {
        current.quick_capture_default_list_id = None;
    } else if let Some(list_id) = input.quick_capture_default_list_id {
        let trimmed = list_id.trim();
        current.quick_capture_default_list_id = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
    if let Some(remember) = input.quick_capture_remember_last_list {
        current.quick_capture_remember_last_list = remember;
    }
    if let Some(last_list) = input.quick_capture_last_list_id {
        let trimmed = last_list.trim();
        current.quick_capture_last_list_id = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
    if let Some(keep_open) = input.quick_capture_keep_open {
        current.quick_capture_keep_open = keep_open;
    }
    if let Some(preserve_draft) = input.quick_capture_preserve_draft {
        current.quick_capture_preserve_draft = preserve_draft;
    }
    if let Some(v) = input.focus_duration_minutes {
        if !(crate::models::focus::MIN_FOCUS_DURATION_MINUTES
            ..=crate::models::focus::MAX_FOCUS_DURATION_MINUTES)
            .contains(&v)
        {
            return Err(AppError::Validation(
                "Focus duration must be between 1 and 180 minutes".into(),
            ));
        }
        current.focus_duration_minutes = v;
    }
    if let Some(v) = input.short_break_minutes {
        if !(crate::models::focus::MIN_SHORT_BREAK_MINUTES
            ..=crate::models::focus::MAX_SHORT_BREAK_MINUTES)
            .contains(&v)
        {
            return Err(AppError::Validation(
                "Short break duration must be between 1 and 60 minutes".into(),
            ));
        }
        current.short_break_minutes = v;
    }
    if let Some(v) = input.long_break_minutes {
        if !(crate::models::focus::MIN_LONG_BREAK_MINUTES
            ..=crate::models::focus::MAX_LONG_BREAK_MINUTES)
            .contains(&v)
        {
            return Err(AppError::Validation(
                "Long break duration must be between 1 and 90 minutes".into(),
            ));
        }
        current.long_break_minutes = v;
    }
    if let Some(v) = input.sessions_before_long_break {
        if !(crate::models::focus::MIN_SESSIONS_BEFORE_LONG_BREAK
            ..=crate::models::focus::MAX_SESSIONS_BEFORE_LONG_BREAK)
            .contains(&v)
        {
            return Err(AppError::Validation(
                "Sessions before long break must be between 1 and 12".into(),
            ));
        }
        current.sessions_before_long_break = v;
    }
    if let Some(v) = input.focus_auto_start_breaks {
        current.focus_auto_start_breaks = v;
    }
    if let Some(v) = input.focus_auto_start_next {
        current.focus_auto_start_next = v;
    }
    if let Some(v) = input.focus_notifications_enabled {
        current.focus_notifications_enabled = v;
    }
    if let Some(v) = input.focus_sound_enabled {
        current.focus_sound_enabled = v;
    }
    if let Some(v) = input.show_tracked_time_on_tasks {
        current.show_tracked_time_on_tasks = v;
    }
    if let Some(ref c) = input.default_note_color {
        current.default_note_color = crate::services::note_service::validate_color_preset(c)?;
    }
    if let Some(ref t) = input.default_note_theme {
        current.default_note_theme = crate::services::note_service::validate_theme_override(t)?;
    }
    if let Some(ref f) = input.default_note_font_size {
        current.default_note_font_size = crate::services::note_service::validate_font_size(f)?;
    }
    if let Some(w) = input.default_note_width {
        current.default_note_width = w.clamp(crate::models::note::MIN_NOTE_WIDTH, 1200);
    }
    if let Some(h) = input.default_note_height {
        current.default_note_height = h.clamp(crate::models::note::MIN_NOTE_HEIGHT, 1200);
    }
    if let Some(o) = input.default_note_opacity {
        current.default_note_opacity = crate::services::note_service::validate_opacity(o)?;
    }
    if let Some(v) = input.default_note_always_on_top {
        current.default_note_always_on_top = v;
    }
    if let Some(v) = input.restore_open_notes_on_startup {
        current.restore_open_notes_on_startup = v;
    }
    if let Some(v) = input.show_note_titles_in_tray {
        current.show_note_titles_in_tray = v;
    }
    if let Some(v) = input.new_note_shortcut_enabled {
        current.new_note_shortcut_enabled = v;
    }
    if let Some(ref s) = input.new_note_shortcut {
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            current.new_note_shortcut = trimmed.to_string();
        }
    }
    if let Some(v) = input.restore_click_through_on_startup {
        current.restore_click_through_on_startup = v;
    }
    if let Some(v) = input.click_through_recovery_shortcut_enabled {
        current.click_through_recovery_shortcut_enabled = v;
    }
    if let Some(ref s) = input.click_through_recovery_shortcut {
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            current.click_through_recovery_shortcut = trimmed.to_string();
        }
    }
    if input.clear_background_config.unwrap_or(false) {
        current.background_config = None;
    } else if let Some(cfg) = input.background_config {
        current.background_config =
            Some(crate::models::background::validate_background_config(&cfg)?);
    }
    if let Some(v) = input.show_task_estimates {
        current.show_task_estimates = v;
    }
    if let Some(v) = input.show_estimate_progress {
        current.show_estimate_progress = v;
    }
    if let Some(v) = input.empty_guidance_dismissed {
        current.empty_guidance_dismissed = v;
    }
    if let Some(v) = input.tray_close_explained {
        current.tray_close_explained = v;
    }
    if let Some(v) = input.include_focus_in_time_totals {
        current.include_focus_in_time_totals = v;
    }
    if let Some(v) = input.confirm_timer_switch {
        current.confirm_timer_switch = v;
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
    if let Some(smart_hashtags_enabled) = input.smart_hashtags_enabled {
        current.smart_hashtags_enabled = smart_hashtags_enabled;
    }
    if let Some(show_tags_on_tasks) = input.show_tags_on_tasks {
        current.show_tags_on_tasks = show_tags_on_tasks;
    }
    if let Some(auto_complete_parent_on_subtasks) = input.auto_complete_parent_on_subtasks {
        current.auto_complete_parent_on_subtasks = auto_complete_parent_on_subtasks;
    }
    if let Some(show_subtask_progress) = input.show_subtask_progress {
        current.show_subtask_progress = show_subtask_progress;
    }
    if let Some(expanded_task_ids) = input.expanded_task_ids {
        let mut seen = std::collections::HashSet::new();
        current.expanded_task_ids = expanded_task_ids
            .into_iter()
            .map(|id| id.trim().to_string())
            .filter(|id| !id.is_empty() && seen.insert(id.clone()))
            .collect();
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
    if let Some(window_bounds_version) = input.window_bounds_version {
        current.window_bounds_version = window_bounds_version;
    }
    if let Some(x) = input.settings_window_x {
        current.settings_window_x = Some(x);
    }
    if let Some(y) = input.settings_window_y {
        current.settings_window_y = Some(y);
    }
    if let Some(width) = input.settings_window_width {
        current.settings_window_width = width;
    }
    if let Some(height) = input.settings_window_height {
        current.settings_window_height = height;
    }

    let now = now_unix_millis()?;
    write_preferences_conn(conn, current, now)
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
        assert_eq!(loaded.list_title, "Inbox");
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

    #[test]
    fn persists_and_clamps_settings_window_bounds() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let updated = update_preferences(
            &db,
            UpdatePreferencesInput {
                settings_window_x: Some(120),
                settings_window_y: Some(80),
                settings_window_width: Some(300),
                settings_window_height: Some(5000),
                ..Default::default()
            },
        )
        .expect("update settings bounds");
        assert_eq!(updated.settings_window_x, Some(120));
        assert_eq!(updated.settings_window_y, Some(80));
        assert_eq!(updated.settings_window_width, SETTINGS_MIN_WIDTH);
        assert_eq!(updated.settings_window_height, 2160);
    }
}
