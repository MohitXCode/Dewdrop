use tauri::{AppHandle, Manager, State};

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::AppResult;
use crate::models::list::{CreateListInput, RenameListInput, TaskList};
use crate::services::list_service;

#[tauri::command]
pub fn list_lists(db: State<'_, Database>) -> AppResult<Vec<TaskList>> {
    list_service::list_lists(&db)
}

#[tauri::command]
pub fn create_list(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateListInput,
) -> AppResult<TaskList> {
    let created = list_service::create_list(&db, input)?;
    emit_data_changed(&app, "lists");
    Ok(created)
}

#[tauri::command]
pub fn rename_list(
    app: AppHandle,
    db: State<'_, Database>,
    input: RenameListInput,
) -> AppResult<TaskList> {
    let updated = list_service::rename_list(&db, input)?;
    if let Ok(widgets) = crate::services::widget_service::list_widgets(&db) {
        let title = crate::platform::window_title::format_window_title(&app, Some(&updated.name));
        for w in widgets {
            if w.list_id.as_deref() == Some(updated.id.as_str()) {
                if let Some(win) = app.get_webview_window(&w.window_label) {
                    let _ = win.set_title(&title);
                }
            }
        }
    }
    emit_data_changed(&app, "lists");
    Ok(updated)
}

#[tauri::command]
pub fn delete_list(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<Vec<TaskList>> {
    let remaining = list_service::delete_list(&db, &id)?;
    emit_data_changed(&app, "lists+tasks");
    Ok(remaining)
}
