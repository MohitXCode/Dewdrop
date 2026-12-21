use tauri::State;

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::task::{CreateTaskInput, Task, UpdateTaskInput};
use crate::services::reminder_scheduler::ReminderScheduler;
use crate::services::task_service::{self, UpdateTaskOutcome};

#[tauri::command]
pub fn list_tasks(db: State<'_, Database>) -> AppResult<Vec<Task>> {
    task_service::list_tasks(&db)
}

#[tauri::command]
pub fn create_task(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: CreateTaskInput,
) -> AppResult<Task> {
    let created = task_service::create_task(&db, input)?;
    scheduler.notify();
    Ok(created)
}

#[tauri::command]
pub fn update_task(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: UpdateTaskInput,
) -> AppResult<UpdateTaskOutcome> {
    let outcome = task_service::update_task(&db, input)?;
    scheduler.notify();
    Ok(outcome)
}

#[tauri::command]
pub fn delete_task(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
) -> AppResult<()> {
    task_service::delete_task(&db, &id)?;
    scheduler.notify();
    Ok(())
}

#[tauri::command]
pub fn delete_future_occurrences(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::delete_future_occurrences(&db, &id)?;
    scheduler.notify();
    Ok(tasks)
}

#[tauri::command]
pub fn restore_task(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    task: Task,
    subtasks: Option<Vec<crate::models::subtask::Subtask>>,
    tag_ids: Option<Vec<String>>,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::restore_task_full(
        &db,
        task,
        subtasks.unwrap_or_default(),
        tag_ids.unwrap_or_default(),
    )?;
    scheduler.notify();
    Ok(tasks)
}

#[tauri::command]
pub fn clear_completed_tasks(
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    list_id: Option<String>,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::clear_completed_tasks(&db, list_id.as_deref())?;
    scheduler.notify();
    Ok(tasks)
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
