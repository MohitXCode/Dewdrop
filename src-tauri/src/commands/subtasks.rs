use tauri::{AppHandle, State};

use crate::database::Database;
use crate::emit_data_changed;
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
pub fn create_subtask(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateSubtaskInput,
) -> AppResult<Subtask> {
    let created = subtask_service::create_subtask(&db, input)?;
    emit_data_changed(&app, "subtasks");
    Ok(created)
}

#[tauri::command]
pub fn update_subtask(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateSubtaskInput,
) -> AppResult<Subtask> {
    let updated = subtask_service::update_subtask(&db, input)?;
    emit_data_changed(&app, "subtasks");
    Ok(updated)
}

#[tauri::command]
pub fn toggle_subtask(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
    completed: bool,
) -> AppResult<ToggleSubtaskOutcome> {
    let outcome = subtask_service::toggle_subtask(&db, &id, completed)?;
    if outcome.parent_auto_changed {
        scheduler.notify();
        emit_data_changed(&app, "tasks,subtasks");
    } else {
        emit_data_changed(&app, "subtasks");
    }
    Ok(outcome)
}

#[tauri::command]
pub fn delete_subtask(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Subtask> {
    let deleted = subtask_service::delete_subtask(&db, &id)?;
    emit_data_changed(&app, "subtasks");
    Ok(deleted)
}

#[tauri::command]
pub fn restore_subtask(
    app: AppHandle,
    db: State<'_, Database>,
    subtask: Subtask,
) -> AppResult<Vec<Subtask>> {
    let restored = subtask_service::restore_subtask(&db, subtask)?;
    emit_data_changed(&app, "subtasks");
    Ok(restored)
}

#[tauri::command]
pub fn reorder_subtasks(
    app: AppHandle,
    db: State<'_, Database>,
    input: ReorderSubtasksInput,
) -> AppResult<Vec<Subtask>> {
    let reordered = subtask_service::reorder_subtasks(&db, input)?;
    emit_data_changed(&app, "subtasks");
    Ok(reordered)
}
