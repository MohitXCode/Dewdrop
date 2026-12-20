use tauri::WebviewWindow;

use crate::models::error::{AppError, AppResult};

#[tauri::command]
pub fn hide_window(window: WebviewWindow) -> AppResult<()> {
    window
        .hide()
        .map_err(|err| AppError::Window(err.to_string()))
}
