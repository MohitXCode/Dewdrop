use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{
    AppPreferences, UpdatePreferencesInput, MAX_OPACITY, MIN_OPACITY, MIN_WINDOW_HEIGHT,
    MIN_WINDOW_WIDTH,
};

const PREFERENCES_KEY: &str = "app_preferences";

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

fn sanitize_preferences(mut prefs: AppPreferences) -> AppPreferences {
    if !prefs.opacity.is_finite() {
        prefs.opacity = AppPreferences::default().opacity;
    } else {
        prefs.opacity = prefs.opacity.clamp(MIN_OPACITY, MAX_OPACITY);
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
    use crate::models::preferences::ThemeMode;

    #[test]
    fn returns_defaults_and_persists_sanitized_updates() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let defaults = get_preferences(&db).expect("defaults");
        assert_eq!(defaults, AppPreferences::default());

        let updated = update_preferences(
            &db,
            UpdatePreferencesInput {
                theme: Some(ThemeMode::Dark),
                opacity: Some(0.1),
                always_on_top: Some(true),
                window_width: Some(120),
                ..Default::default()
            },
        )
        .expect("update preferences");

        assert_eq!(updated.theme, ThemeMode::Dark);
        assert_eq!(updated.opacity, MIN_OPACITY);
        assert!(updated.always_on_top);
        assert_eq!(updated.window_width, MIN_WINDOW_WIDTH);

        let reloaded = get_preferences(&db).expect("reload");
        assert_eq!(reloaded, updated);
    }
}
