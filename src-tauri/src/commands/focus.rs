use tauri::{AppHandle, State};

use crate::database::Database;
use crate::models::error::AppResult;
use crate::models::focus::{FocusSession, FocusTimerSnapshot, StartFocusInput};
use crate::services::focus_service::{self, emit_focus_snapshot, FocusEngine};

#[tauri::command]
pub fn get_focus_state(
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    engine.get_snapshot(&db)
}

#[tauri::command]
pub fn start_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
    input: Option<StartFocusInput>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.start_session(&db, input.unwrap_or_default())?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn pause_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.pause_session(&db)?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn resume_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.resume_session(&db)?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn restart_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.restart_session(&db)?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn skip_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.skip_session(&db)?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn end_focus(
    app: AppHandle,
    db: State<'_, Database>,
    engine: State<'_, FocusEngine>,
) -> AppResult<FocusTimerSnapshot> {
    let snap = engine.end_session(&db)?;
    emit_focus_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn list_focus_sessions(
    db: State<'_, Database>,
    limit: Option<u32>,
) -> AppResult<Vec<FocusSession>> {
    focus_service::list_focus_sessions(&db, limit)
}
