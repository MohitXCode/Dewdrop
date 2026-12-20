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
pub fn clear_completed_tasks(db: State<'_, Database>) -> AppResult<Vec<Task>> {
    task_service::clear_completed_tasks(&db)
}

#[tauri::command]
pub fn reorder_tasks(db: State<'_, Database>, ordered_ids: Vec<String>) -> AppResult<Vec<Task>> {
    task_service::reorder_tasks(&db, ordered_ids)
}
