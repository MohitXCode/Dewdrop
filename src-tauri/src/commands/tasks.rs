use tauri::State;

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::task::{CreateTaskInput, Task, UpdateTaskInput};
use crate::services::task_service;

#[tauri::command]
pub fn list_tasks(db: State<'_, Database>) -> AppResult<Vec<Task>> {
    task_service::list_tasks(&db)
}

#[tauri::command]
pub fn create_task(db: State<'_, Database>, input: CreateTaskInput) -> AppResult<Task> {
    task_service::create_task(&db, input)
}

#[tauri::command]
pub fn update_task(db: State<'_, Database>, input: UpdateTaskInput) -> AppResult<Task> {
    task_service::update_task(&db, input)
}

#[tauri::command]
pub fn delete_task(db: State<'_, Database>, id: String) -> AppResult<()> {
    task_service::delete_task(&db, &id)
}

#[tauri::command]
pub fn restore_task(db: State<'_, Database>, task: Task) -> AppResult<Vec<Task>> {
    task_service::restore_task(&db, task)
}

#[tauri::command]
pub fn clear_completed_tasks(
    db: State<'_, Database>,
    list_id: Option<String>,
) -> AppResult<Vec<Task>> {
    task_service::clear_completed_tasks(&db, list_id.as_deref())
}

#[tauri::command]
pub fn reorder_tasks(
    db: State<'_, Database>,
    list_id: Option<String>,
    ordered_ids: Vec<String>,
) -> AppResult<Vec<Task>> {
    task_service::reorder_tasks(&db, list_id.as_deref(), ordered_ids)
}

#[tauri::command]
pub fn move_task_to_list(
    db: State<'_, Database>,
    task_id: String,
    target_list_id: String,
) -> AppResult<Vec<Task>> {
    task_service::move_task_to_list(&db, &task_id, &target_list_id)
}
