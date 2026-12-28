use tauri::{AppHandle, State};

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::AppResult;
use crate::models::task::{CreateTaskInput, Task, UpdateTaskInput};
use crate::services::reminder_scheduler::ReminderScheduler;
use crate::services::task_service::{self, UpdateTaskOutcome};

#[cfg(any(test, feature = "qa-fault-injection"))]
const QA_APP_IDENTIFIER: &str = "app.dewdrop.desktop.qa";
#[cfg(any(test, feature = "qa-fault-injection"))]
const QA_CREATE_TASK_FAIL_MARKER: &str = "qa-fail-next-create-task.marker";
#[cfg(any(test, feature = "qa-fault-injection"))]
static QA_FAIL_NEXT_CREATE_TASK: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

#[cfg(any(test, feature = "qa-fault-injection"))]
fn maybe_inject_qa_create_task_failure_for(
    identifier: &str,
    qa_data_dir: Option<&std::path::Path>,
) -> AppResult<()> {
    if identifier != QA_APP_IDENTIFIER {
        return Ok(());
    }
    if QA_FAIL_NEXT_CREATE_TASK.swap(false, std::sync::atomic::Ordering::SeqCst) {
        return Err(crate::models::error::AppError::Io(std::io::Error::other(
            "Simulated QA task save failure",
        )));
    }
    if let Some(dir) = qa_data_dir {
        let marker_path = dir.join(QA_CREATE_TASK_FAIL_MARKER);
        if marker_path.is_file() {
            let _ = std::fs::remove_file(&marker_path);
            return Err(crate::models::error::AppError::Io(std::io::Error::other(
                "Simulated QA task save failure",
            )));
        }
    }
    Ok(())
}

#[cfg(any(test, feature = "qa-fault-injection"))]
fn maybe_inject_qa_create_task_failure(app: &AppHandle) -> AppResult<()> {
    use tauri::Manager;
    let qa_data_dir = app.path().app_data_dir().ok();
    maybe_inject_qa_create_task_failure_for(&app.config().identifier, qa_data_dir.as_deref())
}

#[cfg(not(any(test, feature = "qa-fault-injection")))]
#[inline]
fn maybe_inject_qa_create_task_failure(_app: &AppHandle) -> AppResult<()> {
    Ok(())
}

#[tauri::command]
pub fn list_tasks(db: State<'_, Database>, list_id: Option<String>) -> AppResult<Vec<Task>> {
    match list_id {
        Some(id) if !id.trim().is_empty() => task_service::list_tasks_by_list(&db, id.trim()),
        _ => task_service::list_tasks(&db),
    }
}

#[tauri::command]
pub fn create_task(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    input: CreateTaskInput,
) -> AppResult<Task> {
    maybe_inject_qa_create_task_failure(&app)?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Database;
    use crate::models::task::CreateTaskInput;

    static QA_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[test]
    fn production_identifier_never_triggers_qa_fault_injection() {
        let _guard = QA_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("dewdrop-prod-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join(QA_CREATE_TASK_FAIL_MARKER);
        std::fs::write(&marker, "1").unwrap();
        QA_FAIL_NEXT_CREATE_TASK.store(true, std::sync::atomic::Ordering::SeqCst);

        let result = maybe_inject_qa_create_task_failure_for("app.dewdrop.desktop", Some(&dir));
        assert!(
            result.is_ok(),
            "production build must ignore QA fault injection"
        );
        assert!(
            marker.exists(),
            "production check must not delete marker file"
        );

        let dev_result =
            maybe_inject_qa_create_task_failure_for("app.dewdrop.desktop.dev", Some(&dir));
        assert!(
            dev_result.is_ok(),
            "dev build must ignore QA fault injection"
        );

        // Reset flag and clean up temp dir
        QA_FAIL_NEXT_CREATE_TASK.store(false, std::sync::atomic::Ordering::SeqCst);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn qa_one_shot_flag_fails_once_and_allows_retry() {
        let _guard = QA_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        QA_FAIL_NEXT_CREATE_TASK.store(true, std::sync::atomic::Ordering::SeqCst);

        let first = maybe_inject_qa_create_task_failure_for(QA_APP_IDENTIFIER, None);
        assert!(first.is_err());
        let retry = maybe_inject_qa_create_task_failure_for(QA_APP_IDENTIFIER, None);
        assert!(retry.is_ok());

        let db = Database::open_in_memory().unwrap();
        let created = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Production task".into(),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(created.title, "Production task");
    }

    #[test]
    fn qa_marker_in_isolated_dir_fails_once_and_cleans_up() {
        let _guard = QA_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        QA_FAIL_NEXT_CREATE_TASK.store(false, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("dewdrop-qa-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let marker = dir.join(QA_CREATE_TASK_FAIL_MARKER);
        std::fs::write(&marker, "1").unwrap();

        let first = maybe_inject_qa_create_task_failure_for(QA_APP_IDENTIFIER, Some(&dir));
        assert!(first.is_err());
        assert!(!marker.exists());

        let retry = maybe_inject_qa_create_task_failure_for(QA_APP_IDENTIFIER, Some(&dir));
        assert!(retry.is_ok());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
