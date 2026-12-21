use std::sync::{Arc, Mutex};

use tauri::AppHandle;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::focus::{FocusSessionStatus, FocusTimerSnapshot, StartFocusInput};
use crate::models::time_tracking::{ActiveStopwatchSnapshot, StartStopwatchInput};
use crate::services::focus_service::{emit_focus_snapshot, FocusEngine};
use crate::services::time_tracking_service::{self, emit_stopwatch_snapshot, TimeTrackingEngine};

/// Serializes all cross-timer transitions between Focus Mode and the task stopwatch.
/// Guarantees at most one productive timer runs at any instant and that a failed start
/// never stops or discards an already-running timer.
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
        let _guard = self
            .lock
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;

        // 1. Validate target task BEFORE touching any active Focus session.
        let tid = input.task_id.trim();
        if tid.is_empty() {
            return Err(AppError::Validation(
                "Task ID is required to start tracking.".into(),
            ));
        }
        let exists: bool = {
            let conn = db.lock()?;
            conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
                [tid],
                |row| row.get(0),
            )?
        };
        if !exists {
            return Err(AppError::NotFound("Task not found.".into()));
        }

        // 2. Now safely end any active Focus session (preserving elapsed focus time).
        let focus_snap = focus_engine.get_snapshot(db)?;
        let ended_focus = if focus_snap.status == FocusSessionStatus::Running
            || focus_snap.status == FocusSessionStatus::Paused
        {
            Some(focus_engine.end_session(db)?)
        } else {
            None
        };

        // 3. Start the stopwatch. If this fails unexpectedly, Focus remains cleanly saved.
        let sw_snap = sw_engine.start_stopwatch(db, input)?;
        Ok((sw_snap, ended_focus))
    }

    pub fn start_focus_atomic(
        &self,
        db: &Database,
        focus_engine: &FocusEngine,
        sw_engine: &TimeTrackingEngine,
        input: StartFocusInput,
    ) -> AppResult<(FocusTimerSnapshot, Option<ActiveStopwatchSnapshot>)> {
        let _guard = self
            .lock
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;

        // 1. Save/stop any active stopwatch before starting Focus.
        let sw_snap = sw_engine.get_snapshot(db)?;
        let stopped_sw = if sw_snap.status == "running" || sw_snap.status == "paused" {
            Some(sw_engine.stop_stopwatch(db)?)
        } else {
            None
        };

        // 2. Start Focus session.
        let focus_snap = focus_engine.start_session(db, input)?;
        Ok((focus_snap, stopped_sw))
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
    }

    pub fn has_active_stopwatch(db: &Database) -> AppResult<bool> {
        Ok(time_tracking_service::load_active_entry(db)?.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::services::task_service;

    #[test]
    fn failed_stopwatch_start_preserves_running_focus_session() {
        let db = Database::open_in_memory().expect("db");
        let coordinator = TimerCoordinator::new();
        let focus = FocusEngine::new();
        let sw = TimeTrackingEngine::new();

        let (started_focus, _) = coordinator
            .start_focus_atomic(
                &db,
                &focus,
                &sw,
                StartFocusInput {
                    task_id: None,
                    task_title: Some("Deep work".into()),
                    session_type: Some(crate::models::focus::FocusSessionType::Focus),
                },
            )
            .expect("start focus");
        assert_eq!(started_focus.status, FocusSessionStatus::Running);

        // Starting stopwatch on nonexistent task must fail and leave Focus running!
        let err = coordinator.start_stopwatch_atomic(
            &db,
            &focus,
            &sw,
            StartStopwatchInput {
                task_id: "does-not-exist".into(),
            },
        );
        assert!(err.is_err());

        let still_running = focus.get_snapshot(&db).expect("focus snap");
        assert_eq!(still_running.status, FocusSessionStatus::Running);
        assert_eq!(
            still_running.active_session_id,
            started_focus.active_session_id
        );
        assert_eq!(sw.get_snapshot(&db).expect("sw snap").status, "idle");
    }

    #[test]
    fn atomic_switch_between_focus_and_stopwatch_never_overlaps() {
        let db = Database::open_in_memory().expect("db");
        let coordinator = TimerCoordinator::new();
        let focus = FocusEngine::new();
        let sw = TimeTrackingEngine::new();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Atomic task".into(),
                ..Default::default()
            },
        )
        .expect("task");

        // Focus -> Stopwatch
        coordinator
            .start_focus_atomic(
                &db,
                &focus,
                &sw,
                StartFocusInput {
                    task_id: Some(task.id.clone()),
                    task_title: Some(task.title.clone()),
                    session_type: Some(crate::models::focus::FocusSessionType::Focus),
                },
            )
            .expect("focus");
        let (sw_snap, ended_focus) = coordinator
            .start_stopwatch_atomic(
                &db,
                &focus,
                &sw,
                StartStopwatchInput {
                    task_id: task.id.clone(),
                },
            )
            .expect("switch to sw");
        assert_eq!(sw_snap.status, "running");
        assert_eq!(
            ended_focus.expect("ended focus").status,
            FocusSessionStatus::Idle
        );

        // Stopwatch -> Focus
        let (focus_snap, stopped_sw) = coordinator
            .start_focus_atomic(
                &db,
                &focus,
                &sw,
                StartFocusInput {
                    task_id: Some(task.id.clone()),
                    task_title: Some(task.title.clone()),
                    session_type: Some(crate::models::focus::FocusSessionType::Focus),
                },
            )
            .expect("switch back to focus");
        assert_eq!(focus_snap.status, FocusSessionStatus::Running);
        assert_eq!(stopped_sw.expect("stopped sw").status, "idle");
    }
}
