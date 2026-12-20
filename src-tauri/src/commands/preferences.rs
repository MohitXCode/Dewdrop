use tauri::{AppHandle, Manager, State};
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri_plugin_autostart::ManagerExt;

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
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    if let Some(enable_autostart) = input.launch_at_startup {
        let autostart = app.autolaunch();
        let result = if enable_autostart {
            autostart.enable()
        } else {
            autostart.disable()
        };
        result
            .map_err(|err| AppError::Window(format!("Failed to update startup setting: {err}")))?;
    }

    let updated = preferences_service::update_preferences(&db, input)?;

    if let Some(window) = app.get_webview_window("main") {
        window
            .set_always_on_top(updated.always_on_top)
            .map_err(|err| AppError::Window(err.to_string()))?;
    }

    Ok(updated)
}
