use tauri::{AppHandle, Manager, State};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AppPreferences, UpdatePreferencesInput};
use crate::services::preferences_service;

#[tauri::command]
pub fn get_preferences(db: State<'_, Database>) -> AppResult<AppPreferences> {
    preferences_service::get_preferences(&db)
}

#[tauri::command]
pub fn update_preferences(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdatePreferencesInput,
) -> AppResult<AppPreferences> {
    let updated = preferences_service::update_preferences(&db, input)?;

    if let Some(window) = app.get_webview_window("main") {
        window
            .set_always_on_top(updated.always_on_top)
            .map_err(|err| AppError::Window(err.to_string()))?;
    }

    Ok(updated)
}
