use tauri::{AppHandle, Manager, State};
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri_plugin_autostart::ManagerExt;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AppPreferences, UpdatePreferencesInput};
use crate::services::preferences_service;
use crate::sync_global_shortcut;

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
    let previous = preferences_service::get_preferences(&db)?;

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

    let shortcut_changed =
        input.global_shortcut_enabled.is_some() || input.global_shortcut.is_some();

    let updated = preferences_service::update_preferences(&db, input)?;

    if shortcut_changed {
        if let Err(err) = sync_global_shortcut(&app, &updated) {
            // Restore previous shortcut registration and persisted preference on conflict/error.
            let _ = sync_global_shortcut(&app, &previous);
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    global_shortcut_enabled: Some(previous.global_shortcut_enabled),
                    global_shortcut: Some(previous.global_shortcut),
                    ..Default::default()
                },
            );
            return Err(err);
        }
    }

    if let Some(window) = app.get_webview_window("main") {
        window
            .set_always_on_top(updated.always_on_top)
            .map_err(|err| AppError::Window(err.to_string()))?;
    }

    Ok(updated)
}
