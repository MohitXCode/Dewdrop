use std::sync::Mutex;

use tauri::{AppHandle, Manager, State};
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::{NotificationExt, PermissionState};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AppPreferences, GlobalShortcutStatus, UpdatePreferencesInput};
use crate::platform::notification_diagnostics::{
    inspect_notification_diagnostics, open_os_notification_settings, NotificationDiagnostics,
};
use crate::services::preferences_service;
use crate::services::reminder_scheduler::{show_native_notification, ReminderScheduler};
use crate::{
    apply_native_backdrop, emit_data_changed, sync_click_through_shortcut, sync_global_shortcut,
    sync_quick_capture_shortcut, RegisteredShortcuts,
};

#[tauri::command]
pub fn get_preferences(db: State<'_, Database>) -> AppResult<AppPreferences> {
    preferences_service::get_preferences(&db)
}

#[tauri::command]
pub fn get_global_shortcut_status(
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.main_status.clone())
}

#[tauri::command]
pub fn retry_global_shortcut(
    app: AppHandle,
    db: State<'_, Database>,
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let prefs = preferences_service::get_preferences(&db)?;
    let _ = sync_global_shortcut(&app, &prefs);
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.main_status.clone())
}

#[tauri::command]
pub fn get_quick_capture_shortcut_status(
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.quick_capture_status.clone())
}

#[tauri::command]
pub fn retry_quick_capture_shortcut(
    app: AppHandle,
    db: State<'_, Database>,
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let prefs = preferences_service::get_preferences(&db)?;
    let _ = sync_quick_capture_shortcut(&app, &prefs);
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.quick_capture_status.clone())
}

#[tauri::command]
pub fn get_click_through_shortcut_status(
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.click_through_status.clone())
}

#[tauri::command]
pub fn retry_click_through_shortcut(
    app: AppHandle,
    db: State<'_, Database>,
    status: State<'_, Mutex<RegisteredShortcuts>>,
) -> AppResult<GlobalShortcutStatus> {
    let prefs = preferences_service::get_preferences(&db)?;
    let _ = sync_click_through_shortcut(&app, &prefs);
    let guard = status
        .lock()
        .map_err(|_| AppError::Window("Failed to read shortcut status".into()))?;
    Ok(guard.click_through_status.clone())
}

#[tauri::command]
pub fn get_notification_permission_state(app: AppHandle) -> String {
    match app.notification().permission_state() {
        Ok(PermissionState::Granted) => "granted".to_string(),
        Ok(PermissionState::Denied) => "denied".to_string(),
        Ok(PermissionState::Prompt | PermissionState::PromptWithRationale) => "prompt".to_string(),
        Err(_) => "unsupported".to_string(),
    }
}

#[tauri::command]
pub fn get_notification_diagnostics(app: AppHandle) -> NotificationDiagnostics {
    let permission = get_notification_permission_state(app.clone());
    inspect_notification_diagnostics(&app.config().identifier, &permission)
}

#[tauri::command]
pub fn open_system_notification_settings() -> AppResult<()> {
    open_os_notification_settings().map_err(AppError::Window)
}

#[tauri::command]
pub fn send_test_notification(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    let prefs = preferences_service::get_preferences(&db)?;
    let state = app.notification().permission_state();
    if matches!(
        state,
        Ok(PermissionState::Prompt | PermissionState::PromptWithRationale)
    ) {
        let _ = app.notification().request_permission();
    }
    let body = if prefs.show_task_title_in_notifications {
        "Sample reminder: Review today's priorities"
    } else {
        "You have a scheduled task reminder."
    };
    show_native_notification(&app, "Dewdrop Reminder", body, prefs.reminder_sound_enabled)
        .map_err(AppError::Window)?;
    Ok(())
}

#[tauri::command]
pub fn update_preferences(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: UpdatePreferencesInput,
) -> AppResult<AppPreferences> {
    let previous = preferences_service::get_preferences(&db)?;

    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    if let Some(enable_autostart) = input.launch_at_startup {
        if enable_autostart && !crate::is_production_identifier(&app.config().identifier) {
            return Err(AppError::Validation(
                "Launch at startup is disabled in Dev and QA builds to protect your system startup settings.".into(),
            ));
        }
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
    let qc_shortcut_changed =
        input.quick_capture_enabled.is_some() || input.quick_capture_shortcut.is_some();
    let note_shortcut_changed =
        input.new_note_shortcut_enabled.is_some() || input.new_note_shortcut.is_some();
    let ct_shortcut_changed = input.click_through_recovery_shortcut_enabled.is_some()
        || input.click_through_recovery_shortcut.is_some();
    let tray_titles_changed = input.show_note_titles_in_tray.is_some();

    let updated = preferences_service::update_preferences(&db, input)?;

    if shortcut_changed {
        if let Err(err) = sync_global_shortcut(&app, &updated) {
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

    if qc_shortcut_changed {
        if let Err(err) = sync_quick_capture_shortcut(&app, &updated) {
            let _ = sync_quick_capture_shortcut(&app, &previous);
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    quick_capture_enabled: Some(previous.quick_capture_enabled),
                    quick_capture_shortcut: Some(previous.quick_capture_shortcut),
                    ..Default::default()
                },
            );
            return Err(err);
        }
    }

    if let Some(window) = app.get_webview_window("main") {
        // Respect the main widget's independently persisted pin state on unrelated global updates.
        let main_pin =
            crate::services::widget_service::get_widget(&db, crate::models::widget::MAIN_WIDGET_ID)
                .ok()
                .flatten()
                .map(|w| w.always_on_top)
                .unwrap_or(updated.always_on_top);
        window
            .set_always_on_top(main_pin)
            .map_err(|err| AppError::Window(err.to_string()))?;
        window
            .set_resizable(!updated.lock_size)
            .map_err(|err| AppError::Window(err.to_string()))?;
        apply_native_backdrop(&window, updated.background_material);
    }

    scheduler.notify();
    if note_shortcut_changed {
        if let Err(err) = crate::sync_new_note_shortcut(&app, &updated) {
            let _ = crate::sync_new_note_shortcut(&app, &previous);
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    new_note_shortcut_enabled: Some(previous.new_note_shortcut_enabled),
                    new_note_shortcut: Some(previous.new_note_shortcut),
                    ..Default::default()
                },
            );
            return Err(err);
        }
    }
    if ct_shortcut_changed {
        if let Err(err) = sync_click_through_shortcut(&app, &updated) {
            let _ = sync_click_through_shortcut(&app, &previous);
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    click_through_recovery_shortcut_enabled: Some(
                        previous.click_through_recovery_shortcut_enabled,
                    ),
                    click_through_recovery_shortcut: Some(previous.click_through_recovery_shortcut),
                    ..Default::default()
                },
            );
            return Err(err);
        }
    }
    if tray_titles_changed {
        crate::rebuild_tray_notes_menu(&app);
    }
    emit_data_changed(&app, "preferences");
    Ok(updated)
}
