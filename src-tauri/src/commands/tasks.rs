use tauri::{AppHandle, State};

use crate::database::Database;
use crate::emit_data_changed;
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
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: CreateTaskInput,
) -> AppResult<Task> {
    if app.config().identifier != "app.dewdrop.desktop" {
        if let Ok(marker_path) = std::env::var("DEWDROP_QA_FAIL_CREATE_TASK_MARKER") {
            let path = std::path::Path::new(&marker_path);
            if path.exists() {
                let _ = std::fs::remove_file(path);
                return Err(crate::models::error::AppError::Io(std::io::Error::other(
                    "Simulated QA task save failure",
                )));
            }
        }
    }
    let had_tags = input.tag_names.as_ref().is_some_and(|v| !v.is_empty())
        || input.tag_ids.as_ref().is_some_and(|v| !v.is_empty());
    let created = task_service::create_task(&db, input)?;
    scheduler.notify();
    emit_data_changed(&app, if had_tags { "tasks+tags" } else { "tasks" });
    Ok(created)
}

#[tauri::command]
pub fn update_task(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: UpdateTaskInput,
) -> AppResult<UpdateTaskOutcome> {
    let outcome = task_service::update_task(&db, input)?;
    scheduler.notify();
    emit_data_changed(&app, "tasks");
    Ok(outcome)
}

#[tauri::command]
pub fn delete_task(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
) -> AppResult<()> {
    task_service::delete_task(&db, &id)?;
    scheduler.notify();
    emit_data_changed(&app, "tasks+tags+subtasks+attachments+time");
    Ok(())
}

#[tauri::command]
pub fn delete_future_occurrences(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    id: String,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::delete_future_occurrences(&db, &id)?;
    scheduler.notify();
    emit_data_changed(&app, "tasks");
    Ok(tasks)
}

#[tauri::command]
pub fn restore_task(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    task: Task,
    subtasks: Option<Vec<crate::models::subtask::Subtask>>,
    tag_ids: Option<Vec<String>>,
    attachments: Option<Vec<crate::models::attachment::TaskAttachment>>,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::restore_task_full(
        &db,
        task,
        subtasks.unwrap_or_default(),
        tag_ids.unwrap_or_default(),
        attachments.unwrap_or_default(),
    )?;
    scheduler.notify();
    emit_data_changed(&app, "tasks+tags+attachments");
    Ok(tasks)
}

#[tauri::command]
pub fn clear_completed_tasks(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    list_id: Option<String>,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::clear_completed_tasks(&db, list_id.as_deref())?;
    scheduler.notify();
    emit_data_changed(&app, "tasks+tags");
    Ok(tasks)
}

#[tauri::command]
pub fn reorder_tasks(
    app: AppHandle,
    db: State<'_, Database>,
    list_id: Option<String>,
    ordered_ids: Vec<String>,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::reorder_tasks(&db, list_id.as_deref(), ordered_ids)?;
    emit_data_changed(&app, "tasks");
    Ok(tasks)
}

#[tauri::command]
pub fn move_task_to_list(
    app: AppHandle,
    db: State<'_, Database>,
    task_id: String,
    target_list_id: String,
) -> AppResult<Vec<Task>> {
    let tasks = task_service::move_task_to_list(&db, &task_id, &target_list_id)?;
    emit_data_changed(&app, "tasks");
    Ok(tasks)
}
