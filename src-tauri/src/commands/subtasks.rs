use tauri::State;

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::subtask::{
    CreateSubtaskInput, ReorderSubtasksInput, Subtask, ToggleSubtaskOutcome, UpdateSubtaskInput,
};
use crate::services::reminder_scheduler::ReminderScheduler;
use crate::services::subtask_service;

#[tauri::command]
pub fn list_subtasks(db: State<'_, Database>, task_id: Option<String>) -> AppResult<Vec<Subtask>> {
    subtask_service::list_subtasks(&db, task_id.as_deref())
}

#[tauri::command]
pub fn create_subtask(db: State<'_, Database>, input: CreateSubtaskInput) -> AppResult<Subtask> {
    subtask_service::create_subtask(&db, input)
}

#[tauri::command]
pub fn update_subtask(db: State<'_, Database>, input: UpdateSubtaskInput) -> AppResult<Subtask> {
    subtask_service::update_subtask(&db, input)
}

#[tauri::command]
pub fn toggle_subtask(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
    completed: bool,
) -> AppResult<ToggleSubtaskOutcome> {
    let outcome = subtask_service::toggle_subtask(&db, &id, completed)?;
    if outcome.parent_auto_changed {
        scheduler.notify();
    }
    Ok(outcome)
}

#[tauri::command]
pub fn delete_subtask(db: State<'_, Database>, id: String) -> AppResult<Subtask> {
    subtask_service::delete_subtask(&db, &id)
}

#[tauri::command]
pub fn restore_subtask(db: State<'_, Database>, subtask: Subtask) -> AppResult<Vec<Subtask>> {
    subtask_service::restore_subtask(&db, subtask)
}

#[tauri::command]
pub fn reorder_subtasks(
    db: State<'_, Database>,
    input: ReorderSubtasksInput,
) -> AppResult<Vec<Subtask>> {
    subtask_service::reorder_subtasks(&db, input)
}
