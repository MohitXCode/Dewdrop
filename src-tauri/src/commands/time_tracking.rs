use tauri::{AppHandle, State};

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::AppResult;
use crate::models::time_tracking::{
    ActiveStopwatchSnapshot, AddManualTimeInput, StartStopwatchInput, TaskTimeHistory,
    TaskTimeTotal, TimeEntry, UpdateTimeEntryInput,
};
use crate::services::focus_service::FocusEngine;
use crate::services::time_tracking_service::{self, emit_stopwatch_snapshot, TimeTrackingEngine};
use crate::services::timer_coordinator::TimerCoordinator;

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
    coordinator: State<'_, TimerCoordinator>,
    input: StartStopwatchInput,
) -> AppResult<ActiveStopwatchSnapshot> {
    let (snap, ended_focus) =
        coordinator.start_stopwatch_atomic(&db, &focus_engine, &engine, input)?;
    TimerCoordinator::emit_both(&app, ended_focus.as_ref(), Some(&snap));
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
    emit_data_changed(&app, "time");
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
    app: AppHandle,
    db: State<'_, Database>,
    input: AddManualTimeInput,
) -> AppResult<TimeEntry> {
    let entry = time_tracking_service::add_manual_time_entry(&db, input)?;
    emit_data_changed(&app, "time");
    Ok(entry)
}

#[tauri::command]
pub fn update_time_entry(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateTimeEntryInput,
) -> AppResult<TimeEntry> {
    let entry = time_tracking_service::update_time_entry(&db, input)?;
    emit_data_changed(&app, "time");
    Ok(entry)
}

#[tauri::command]
pub fn delete_time_entry(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<TimeEntry> {
    let entry = time_tracking_service::delete_time_entry(&db, &id)?;
    emit_data_changed(&app, "time");
    Ok(entry)
}

#[tauri::command]
pub fn restore_time_entry(
    app: AppHandle,
    db: State<'_, Database>,
    entry: TimeEntry,
) -> AppResult<TimeEntry> {
    let restored = time_tracking_service::restore_time_entry(&db, entry)?;
    emit_data_changed(&app, "time");
    Ok(restored)
}

#[tauri::command]
pub fn set_task_estimate(
    app: AppHandle,
    db: State<'_, Database>,
    task_id: String,
    estimate_ms: Option<i64>,
) -> AppResult<Option<i64>> {
    let estimate = time_tracking_service::set_task_estimate(&db, &task_id, estimate_ms)?;
    emit_data_changed(&app, "tasks,time");
    Ok(estimate)
}
