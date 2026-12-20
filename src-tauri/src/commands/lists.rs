use tauri::State;

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::list::{CreateListInput, RenameListInput, TaskList};
use crate::services::list_service;

#[tauri::command]
pub fn list_lists(db: State<'_, Database>) -> AppResult<Vec<TaskList>> {
    list_service::list_lists(&db)
}

#[tauri::command]
pub fn create_list(db: State<'_, Database>, input: CreateListInput) -> AppResult<TaskList> {
    list_service::create_list(&db, input)
}

#[tauri::command]
pub fn rename_list(db: State<'_, Database>, input: RenameListInput) -> AppResult<TaskList> {
    list_service::rename_list(&db, input)
}

#[tauri::command]
pub fn delete_list(db: State<'_, Database>, id: String) -> AppResult<Vec<TaskList>> {
    list_service::delete_list(&db, &id)
}
