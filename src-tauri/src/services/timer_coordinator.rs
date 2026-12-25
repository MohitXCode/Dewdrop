use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::AppHandle;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::focus::{FocusTimerSnapshot, StartFocusInput};
use crate::models::time_tracking::{ActiveStopwatchSnapshot, StartStopwatchInput};
use crate::services::focus_service::{
    self, duration_ms_for_type, emit_focus_snapshot, insert_focus_row_in_tx, FocusEngine,
};
use crate::services::preferences_service;
use crate::services::time_tracking_service::{
    emit_stopwatch_snapshot, insert_stopwatch_row_in_tx, TimeTrackingEngine,
};

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

/// Serializes all cross-timer transitions between Focus Mode and the task stopwatch.
/// Both the previous timer save/cancel and the replacement timer insert execute inside a
/// single SQLite transaction. Runtime anchors and IPC events update only after commit.
#[derive(Clone, Default)]
pub struct TimerCoordinator {
    lock: Arc<Mutex<()>>,
}

impl TimerCoordinator {
    pub fn new() -> Self {
        Self {
            lock: Arc::new(Mutex::new(())),
        }
    }

    pub fn start_stopwatch_atomic(
        &self,
        db: &Database,
        focus_engine: &FocusEngine,
        sw_engine: &TimeTrackingEngine,
        input: StartStopwatchInput,
    ) -> AppResult<(ActiveStopwatchSnapshot, Option<FocusTimerSnapshot>)> {
        self.start_stopwatch_inner(db, focus_engine, sw_engine, input, false)
    }

    fn start_stopwatch_inner(
        &self,
        db: &Database,
        focus_engine: &FocusEngine,
        sw_engine: &TimeTrackingEngine,
        input: StartStopwatchInput,
        #[cfg_attr(not(test), allow(unused_variables))] fail_before_insert: bool,
    ) -> AppResult<(ActiveStopwatchSnapshot, Option<FocusTimerSnapshot>)> {
        let _guard = self
            .lock
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;

        let tid = input.task_id.trim();
        if tid.is_empty() {
            return Err(AppError::Validation(
                "Task ID is required to start tracking.".into(),
            ));
        }

        let now = now_unix_millis()?;
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;

        // 1. Validate target task before modifying any active timer.
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
            [tid],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound("Task not found.".into()));
        }

        // 2. End/save any active Focus session and any active stopwatch inside the same TX.
        let ended_focus_in_tx = focus_engine.end_active_in_tx(&tx, now)?;
        let _stopped_sw_in_tx = sw_engine.stop_active_in_tx(&tx, now)?;

        if fail_before_insert {
            return Err(AppError::Validation("Injected switch failure".into()));
        }

        // 3. Insert replacement stopwatch row and commit atomically.
        let new_id = insert_stopwatch_row_in_tx(&tx, tid, now)?;
        tx.commit()?;
        drop(conn);

        // 4. Update in-memory runtime anchors ONLY after SQLite commit succeeds.
        if ended_focus_in_tx {
            focus_engine.apply_ended_anchor();
        }
        sw_engine.apply_started_anchor(new_id);

        let sw_snap = sw_engine.get_snapshot(db)?;
        let focus_snap = if ended_focus_in_tx {
            Some(focus_engine.get_snapshot(db)?)
        } else {
            None
        };
        Ok((sw_snap, focus_snap))
    }

    pub fn start_focus_atomic(
        &self,
        db: &Database,
        focus_engine: &FocusEngine,
        sw_engine: &TimeTrackingEngine,
        input: StartFocusInput,
    ) -> AppResult<(FocusTimerSnapshot, Option<ActiveStopwatchSnapshot>)> {
        self.start_focus_inner(db, focus_engine, sw_engine, input, false)
    }

    fn start_focus_inner(
        &self,
        db: &Database,
        focus_engine: &FocusEngine,
        sw_engine: &TimeTrackingEngine,
        input: StartFocusInput,
        #[cfg_attr(not(test), allow(unused_variables))] fail_before_insert: bool,
    ) -> AppResult<(FocusTimerSnapshot, Option<ActiveStopwatchSnapshot>)> {
        let _guard = self
            .lock
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;

        let now = now_unix_millis()?;
        let prefs = preferences_service::get_preferences(db)?;
        let (default_type, cycle_position) = focus_engine.runtime_defaults()?;
        let session_type = input.session_type.unwrap_or(default_type);
        let planned_ms = duration_ms_for_type(session_type, &prefs);

        let mut conn = db.lock()?;
        let tx = conn.transaction()?;

        // 1. Stop/save any active stopwatch and end any active Focus session in the same TX.
        let stopped_sw_in_tx = sw_engine.stop_active_in_tx(&tx, now)?;
        let _ended_focus_in_tx = focus_engine.end_active_in_tx(&tx, now)?;

        if fail_before_insert {
            return Err(AppError::Validation("Injected switch failure".into()));
        }

        // 2. Insert replacement Focus session and commit atomically.
        let new_id =
            insert_focus_row_in_tx(&tx, &input, session_type, planned_ms, cycle_position, now)?;
        tx.commit()?;
        drop(conn);

        // 3. Update in-memory runtime anchors ONLY after SQLite commit succeeds.
        if stopped_sw_in_tx {
            sw_engine.apply_stopped_anchor();
        }
        focus_engine.apply_started_anchor(new_id, session_type);

        let focus_snap = focus_engine.get_snapshot(db)?;
        let sw_snap = if stopped_sw_in_tx {
            Some(sw_engine.get_snapshot(db)?)
        } else {
            None
        };
        Ok((focus_snap, sw_snap))
    }

    pub fn emit_both(
        app: &AppHandle,
        focus: Option<&FocusTimerSnapshot>,
        sw: Option<&ActiveStopwatchSnapshot>,
    ) {
        if let Some(f) = focus {
            emit_focus_snapshot(app, f);
        }
        if let Some(s) = sw {
            emit_stopwatch_snapshot(app, s);
        }
        if focus.is_some() || sw.is_some() {
            crate::emit_data_changed(app, "focus,time");
        }
    }

    #[allow(dead_code)]
    pub fn has_active_stopwatch(db: &Database) -> AppResult<bool> {
        Ok(focus_service::load_active_session(db)?.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::focus::{FocusSessionStatus, FocusSessionType};
    use crate::models::task::CreateTaskInput;
    use crate::services::task_service;

    #[test]
    fn failed_stopwatch_start_rolls_back_and_preserves_focus_session() {
        let db = Database::open_in_memory().expect("db");
        let coordinator = TimerCoordinator::new();
        let focus = FocusEngine::new();
        let sw = TimeTrackingEngine::new();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Rollback target".into(),
                ..Default::default()
            },
        )
        .expect("task");

        let (started_focus, _) = coordinator
            .start_focus_atomic(
                &db,
                &focus,
                &sw,
                StartFocusInput {
                    task_id: Some(task.id.clone()),
                    task_title: Some("Deep work".into()),
                    session_type: Some(FocusSessionType::Focus),
                },
            )
            .expect("start focus");
        assert_eq!(started_focus.status, FocusSessionStatus::Running);

        // Failure injection AFTER focus UPDATE but BEFORE stopwatch INSERT.
        let err = coordinator.start_stopwatch_inner(
            &db,
            &focus,
            &sw,
            StartStopwatchInput {
                task_id: task.id.clone(),
            },
            true,
        );
        assert!(err.is_err());

        // Both SQLite AND runtime state must remain rolled back to the original Focus session!
        let still_running = focus.get_snapshot(&db).expect("focus snap");
        assert_eq!(still_running.status, FocusSessionStatus::Running);
        assert_eq!(
            still_running.active_session_id,
            started_focus.active_session_id
        );
        assert_eq!(sw.get_snapshot(&db).expect("sw snap").status, "idle");
    }

    #[test]
    fn failed_focus_start_rolls_back_and_preserves_running_stopwatch() {
        let db = Database::open_in_memory().expect("db");
        let coordinator = TimerCoordinator::new();
        let focus = FocusEngine::new();
        let sw = TimeTrackingEngine::new();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Rollback sw".into(),
                ..Default::default()
            },
        )
        .expect("task");

        let (started_sw, _) = coordinator
            .start_stopwatch_atomic(
                &db,
                &focus,
                &sw,
                StartStopwatchInput {
                    task_id: task.id.clone(),
                },
            )
            .expect("start sw");
        assert_eq!(started_sw.status, "running");

        // Failure injection AFTER stopwatch UPDATE but BEFORE focus INSERT.
        let err = coordinator.start_focus_inner(
            &db,
            &focus,
            &sw,
            StartFocusInput {
                task_id: Some(task.id.clone()),
                task_title: Some(task.title.clone()),
                session_type: Some(FocusSessionType::Focus),
            },
            true,
        );
        assert!(err.is_err());

        let still_sw = sw.get_snapshot(&db).expect("sw snap");
        assert_eq!(still_sw.status, "running");
        assert_eq!(still_sw.active_entry_id, started_sw.active_entry_id);
        assert_eq!(
            focus.get_snapshot(&db).expect("focus snap").status,
            FocusSessionStatus::Idle
        );
    }

    #[test]
    fn auto_start_focus_refuses_to_override_active_stopwatch() {
        let db = Database::open_in_memory().expect("db");
        let coordinator = TimerCoordinator::new();
        let focus = FocusEngine::new();
        let sw = TimeTrackingEngine::new();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Conflict check".into(),
                ..Default::default()
            },
        )
        .expect("task");

        coordinator
            .start_stopwatch_atomic(
                &db,
                &focus,
                &sw,
                StartStopwatchInput {
                    task_id: task.id.clone(),
                },
            )
            .expect("start sw");

        let started = focus
            .auto_start_if_no_conflict(
                &db,
                StartFocusInput {
                    task_id: Some(task.id.clone()),
                    task_title: Some(task.title.clone()),
                    session_type: Some(FocusSessionType::ShortBreak),
                },
            )
            .expect("auto start");
        assert!(!started);
        assert_eq!(sw.get_snapshot(&db).expect("sw").status, "running");
        assert_eq!(
            focus.get_snapshot(&db).expect("focus").status,
            FocusSessionStatus::Idle
        );
    }
}
