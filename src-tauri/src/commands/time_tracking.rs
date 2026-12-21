use tauri::{AppHandle, State};

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::time_tracking::{
    ActiveStopwatchSnapshot, AddManualTimeInput, StartStopwatchInput, TaskTimeHistory,
    TaskTimeTotal, TimeEntry, UpdateTimeEntryInput,
};
use crate::services::focus_service::{emit_focus_snapshot, FocusEngine};
use crate::services::time_tracking_service::{self, emit_stopwatch_snapshot, TimeTrackingEngine};

#[tauri::command]
pub fn get_stopwatch_state(
    db: State<'_, Database>,
    engine: State<'_, TimeTrackingEngine>,
) -> AppResult<ActiveStopwatchSnapshot> {
    engine.get_snapshot(&db)
}

#[tauri::command]
pub fn start_stopwatch(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, TimeTrackingEngine>,
    focus_engine: State<'_, FocusEngine>,
    input: StartStopwatchInput,
) -> AppResult<ActiveStopwatchSnapshot> {
    // Save/end any active Focus session first so Pomodoro and stopwatch never double-count.
    let focus_snap = focus_engine.get_snapshot(&db)?;
    if focus_snap.status == crate::models::focus::FocusSessionStatus::Running
        || focus_snap.status == crate::models::focus::FocusSessionStatus::Paused
    {
        let ended = focus_engine.end_session(&db)?;
        emit_focus_snapshot(&app, &ended);
    }
    let snap = engine.start_stopwatch(&db, input)?;
    emit_stopwatch_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn pause_stopwatch(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, TimeTrackingEngine>,
) -> AppResult<ActiveStopwatchSnapshot> {
    let snap = engine.pause_stopwatch(&db)?;
    emit_stopwatch_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn resume_stopwatch(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, TimeTrackingEngine>,
) -> AppResult<ActiveStopwatchSnapshot> {
    let snap = engine.resume_stopwatch(&db)?;
    emit_stopwatch_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn stop_stopwatch(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, TimeTrackingEngine>,
) -> AppResult<ActiveStopwatchSnapshot> {
    let snap = engine.stop_stopwatch(&db)?;
    emit_stopwatch_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn list_task_time_totals(db: State<'_, Database>) -> AppResult<Vec<TaskTimeTotal>> {
    time_tracking_service::list_task_time_totals(&db)
}

#[tauri::command]
pub fn get_task_time_history(
    db: State<'_, Database>,
    task_id: String,
) -> AppResult<TaskTimeHistory> {
    time_tracking_service::get_task_time_history(&db, &task_id)
}

#[tauri::command]
pub fn add_manual_time_entry(
    db: State<'_, Database>,
    input: AddManualTimeInput,
) -> AppResult<TimeEntry> {
    time_tracking_service::add_manual_time_entry(&db, input)
}

#[tauri::command]
pub fn update_time_entry(
    db: State<'_, Database>,
    input: UpdateTimeEntryInput,
) -> AppResult<TimeEntry> {
    time_tracking_service::update_time_entry(&db, input)
}

#[tauri::command]
pub fn delete_time_entry(db: State<'_, Database>, id: String) -> AppResult<TimeEntry> {
    time_tracking_service::delete_time_entry(&db, &id)
}

#[tauri::command]
pub fn set_task_estimate(
    db: State<'_, Database>,
    task_id: String,
    estimate_ms: Option<i64>,
) -> AppResult<Option<i64>> {
    time_tracking_service::set_task_estimate(&db, &task_id, estimate_ms)
}
