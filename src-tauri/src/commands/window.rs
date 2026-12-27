use tauri::{AppHandle, Manager, State, WebviewWindow};

use crate::models::error::{AppError, AppResult};
use crate::services::quick_capture_lifecycle::{
    QuickCaptureDraftSnapshot, QuickCaptureLifecycleState,
};

#[tauri::command]
pub fn hide_window(window: WebviewWindow) -> AppResult<()> {
    if window.label() == "main" {
        crate::hide_main_window(window.app_handle());
        return Ok(());
    }
    window
        .hide()
        .map_err(|err| AppError::Window(err.to_string()))
}

#[tauri::command]
pub async fn open_quick_capture(app: AppHandle) -> AppResult<()> {
    crate::show_quick_capture(&app)
}

#[tauri::command]
pub fn hide_quick_capture(app: AppHandle, restore_focus: Option<bool>) -> AppResult<()> {
    crate::hide_quick_capture(&app, restore_focus.unwrap_or(true))
}

#[tauri::command]
pub fn set_quick_capture_height(app: AppHandle, height: f64) -> AppResult<()> {
    crate::set_quick_capture_height(&app, height)
}

#[tauri::command]
pub fn get_quick_capture_draft(
    lifecycle: State<'_, QuickCaptureLifecycleState>,
) -> Option<QuickCaptureDraftSnapshot> {
    lifecycle.get_draft()
}

#[tauri::command]
pub fn set_quick_capture_draft(
    lifecycle: State<'_, QuickCaptureLifecycleState>,
    draft: Option<QuickCaptureDraftSnapshot>,
) {
    lifecycle.set_draft(draft);
}

#[tauri::command]
pub fn set_quick_capture_busy(lifecycle: State<'_, QuickCaptureLifecycleState>, busy: bool) {
    lifecycle.set_busy(busy);
}

#[tauri::command]
pub async fn open_settings_window(
    app: AppHandle,
    widget_id: Option<String>,
    section: Option<String>,
) -> AppResult<()> {
    crate::open_settings_window(&app, widget_id, section)
}
