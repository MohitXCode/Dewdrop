use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::focus::{
    FocusSession, FocusSessionStatus, FocusSessionType, FocusTimerSnapshot, StartFocusInput,
};
use crate::models::preferences::AppPreferences;
use crate::services::preferences_service;
use crate::services::reminder_scheduler::show_native_notification;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn duration_ms_for_type(session_type: FocusSessionType, prefs: &AppPreferences) -> i64 {
    let minutes = match session_type {
        FocusSessionType::Focus => prefs.focus_duration_minutes,
        FocusSessionType::ShortBreak => prefs.short_break_minutes,
        FocusSessionType::LongBreak => prefs.long_break_minutes,
    };
    i64::from(minutes.max(1)) * 60_000
}

pub fn compute_remaining_ms(planned_ms: i64, elapsed_ms: i64) -> i64 {
    (planned_ms - elapsed_ms.max(0)).max(0)
}

/// Returns `(next_session_type, next_cycle_position, next_completed_focus_count)`.
pub fn next_session_after_completion(
    completed_type: FocusSessionType,
    cycle_position: u32,
    completed_focus_count: u32,
    sessions_before_long_break: u32,
) -> (FocusSessionType, u32, u32) {
    let threshold = sessions_before_long_break.max(1);
    match completed_type {
        FocusSessionType::Focus => {
            let next_completed = completed_focus_count.saturating_add(1);
            if cycle_position >= threshold {
                (FocusSessionType::LongBreak, cycle_position, next_completed)
            } else {
                (FocusSessionType::ShortBreak, cycle_position, next_completed)
            }
        }
        FocusSessionType::ShortBreak => (
            FocusSessionType::Focus,
            cycle_position.saturating_add(1).min(threshold),
            completed_focus_count,
        ),
        FocusSessionType::LongBreak => (FocusSessionType::Focus, 1, 0),
    }
}

#[derive(Debug, Clone)]
struct RunningTimerAnchor {
    session_id: String,
    base_elapsed_ms: i64,
    started_instant: Instant,
}

#[derive(Debug)]
struct RuntimeState {
    anchor: Option<RunningTimerAnchor>,
    session_type: FocusSessionType,
    cycle_position: u32,
    completed_focus_count: u32,
    last_completed_type: Option<FocusSessionType>,
    last_notified_session_id: Option<String>,
}

impl Default for RuntimeState {
    fn default() -> Self {
        Self {
            anchor: None,
            session_type: FocusSessionType::Focus,
            cycle_position: 1,
            completed_focus_count: 0,
            last_completed_type: None,
            last_notified_session_id: None,
        }
    }
}

#[derive(Clone)]
pub struct FocusEngine {
    runtime: Arc<Mutex<RuntimeState>>,
    signal: Arc<(Mutex<bool>, Condvar)>,
}

impl Default for FocusEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl FocusEngine {
    pub fn new() -> Self {
        Self {
            runtime: Arc::new(Mutex::new(RuntimeState::default())),
            signal: Arc::new((Mutex::new(false), Condvar::new())),
        }
    }

    pub fn notify(&self) {
        let (lock, cvar) = &*self.signal;
        if let Ok(mut dirty) = lock.lock() {
            *dirty = true;
            cvar.notify_one();
        }
    }

    pub fn start_worker(&self, app: AppHandle, db_path: std::path::PathBuf) -> AppResult<()> {
        let engine = self.clone();
        std::thread::Builder::new()
            .name("dewdrop-focus-timer".into())
            .spawn(move || {
                let db = match Database::open(&db_path) {
                    Ok(db) => db,
                    Err(err) => {
                        eprintln!("Dewdrop focus timer failed to open database: {err}");
                        return;
                    }
                };
                // Recover any persisted active session on startup.
                if let Ok(snapshot) = engine.recover_on_startup(&db) {
                    emit_focus_snapshot(&app, &snapshot);
                }

                loop {
                    let wait_ms = engine.tick_and_maybe_complete(&app, &db);
                    let (lock, cvar) = &*engine.signal;
                    let Ok(mut dirty) = lock.lock() else {
                        std::thread::sleep(Duration::from_secs(5));
                        continue;
                    };
                    if *dirty {
                        *dirty = false;
                        continue;
                    }
                    match wait_ms {
                        Some(ms) => {
                            let duration = Duration::from_millis(ms.max(50));
                            let (guard, _) = cvar
                                .wait_timeout(dirty, duration)
                                .unwrap_or_else(|e| e.into_inner());
                            dirty = guard;
                            *dirty = false;
                        }
                        None => {
                            let guard = cvar.wait(dirty).unwrap_or_else(|e| e.into_inner());
                            dirty = guard;
                            *dirty = false;
                        }
                    }
                }
            })
            .map(|_| ())
            .map_err(|err| AppError::Window(format!("Failed to start focus timer: {err}")))
    }

    pub fn recover_on_startup(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let prefs = preferences_service::get_preferences(db).unwrap_or_default();
        let active = load_active_session(db)?;

        if let Some(session) = active {
            let elapsed_ms = if session.status == FocusSessionStatus::Running {
                // Clamp delta >= 0 to protect against backward system clock shifts.
                let wall_delta = (now - session.last_state_change_at).max(0);
                session
                    .actual_focused_ms
                    .saturating_add(wall_delta)
                    .min(session.planned_duration_ms)
            } else {
                session.actual_focused_ms.min(session.planned_duration_ms)
            };

            let mut guard = self
                .runtime
                .lock()
                .map_err(|err| AppError::Lock(err.to_string()))?;
            guard.session_type = session.session_type;
            guard.cycle_position = session.cycle_position.max(1);
            guard.anchor = if session.status == FocusSessionStatus::Running {
                Some(RunningTimerAnchor {
                    session_id: session.id.clone(),
                    base_elapsed_ms: elapsed_ms,
                    started_instant: Instant::now(),
                })
            } else {
                None
            };
        }

        drop(prefs);
        self.get_snapshot(db)
    }

    fn current_elapsed_for_session(&self, session: &FocusSession, now_ms: i64) -> i64 {
        if session.status != FocusSessionStatus::Running {
            return session
                .actual_focused_ms
                .clamp(0, session.planned_duration_ms);
        }
        if let Ok(guard) = self.runtime.lock() {
            if let Some(ref anchor) = guard.anchor {
                if anchor.session_id == session.id {
                    let mono_delta = anchor.started_instant.elapsed().as_millis() as i64;
                    return anchor
                        .base_elapsed_ms
                        .saturating_add(mono_delta)
                        .clamp(0, session.planned_duration_ms);
                }
            }
        }
        let wall_delta = (now_ms - session.last_state_change_at).max(0);
        session
            .actual_focused_ms
            .saturating_add(wall_delta)
            .clamp(0, session.planned_duration_ms)
    }

    pub fn get_snapshot(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let prefs = preferences_service::get_preferences(db).unwrap_or_default();
        let active = load_active_session(db)?;
        let (session_type, cycle_position, completed_focus_count, last_completed_type) = {
            let guard = self
                .runtime
                .lock()
                .map_err(|err| AppError::Lock(err.to_string()))?;
            (
                guard.session_type,
                guard.cycle_position,
                guard.completed_focus_count,
                guard.last_completed_type,
            )
        };

        if let Some(session) = active {
            let elapsed_ms = self.current_elapsed_for_session(&session, now);
            let remaining_ms = compute_remaining_ms(session.planned_duration_ms, elapsed_ms);
            let paused_ms = if session.status == FocusSessionStatus::Paused {
                session
                    .paused_duration_ms
                    .saturating_add((now - session.last_state_change_at).max(0))
            } else {
                session.paused_duration_ms
            };
            return Ok(FocusTimerSnapshot {
                active_session_id: Some(session.id),
                task_id: session.task_id,
                task_title: session.task_title_snapshot,
                session_type: session.session_type,
                status: session.status,
                planned_duration_ms: session.planned_duration_ms,
                remaining_ms,
                elapsed_ms,
                paused_duration_ms: paused_ms,
                cycle_position: session.cycle_position,
                completed_focus_count,
                sessions_before_long_break: prefs.sessions_before_long_break,
                server_time_ms: now,
                last_completed_type,
            });
        }

        let planned = duration_ms_for_type(session_type, &prefs);
        Ok(FocusTimerSnapshot {
            active_session_id: None,
            task_id: None,
            task_title: None,
            session_type,
            status: FocusSessionStatus::Idle,
            planned_duration_ms: planned,
            remaining_ms: planned,
            elapsed_ms: 0,
            paused_duration_ms: 0,
            cycle_position,
            completed_focus_count,
            sessions_before_long_break: prefs.sessions_before_long_break,
            server_time_ms: now,
            last_completed_type,
        })
    }

    pub fn start_session(
        &self,
        db: &Database,
        input: StartFocusInput,
    ) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let prefs = preferences_service::get_preferences(db)?;
        let (default_type, cycle_position) = {
            let guard = self
                .runtime
                .lock()
                .map_err(|err| AppError::Lock(err.to_string()))?;
            (guard.session_type, guard.cycle_position.max(1))
        };
        let session_type = input.session_type.unwrap_or(default_type);
        let planned_ms = duration_ms_for_type(session_type, &prefs);

        // Enforce single active timer by cancelling any existing active session first.
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;
        tx.execute(
            "
            UPDATE focus_sessions
            SET status = 'cancelled', ended_at = ?1, last_state_change_at = ?1, updated_at = ?1
            WHERE status IN ('running', 'paused')
            ",
            params![now],
        )?;

        let (resolved_task_id, resolved_title) = match input.task_id {
            Some(ref tid) if !tid.trim().is_empty() => {
                let found: Option<(String, String)> = tx
                    .query_row(
                        "SELECT id, title FROM tasks WHERE id = ?1",
                        [tid.trim()],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()?;
                match found {
                    Some((id, title)) => (Some(id), Some(title)),
                    None => (None, input.task_title.filter(|s| !s.trim().is_empty())),
                }
            }
            _ => (None, input.task_title.filter(|s| !s.trim().is_empty())),
        };

        let id = Uuid::new_v4().to_string();
        tx.execute(
            "
            INSERT INTO focus_sessions (
                id, task_id, task_title_snapshot, session_type,
                planned_duration_ms, actual_focused_ms, paused_duration_ms,
                cycle_position, status, started_at, ended_at, last_state_change_at, updated_at
            )
            VALUES (?1, ?2, ?3, ?4, ?5, 0, 0, ?6, 'running', ?7, NULL, ?7, ?7)
            ",
            params![
                id,
                resolved_task_id,
                resolved_title,
                session_type.as_str(),
                planned_ms,
                cycle_position,
                now
            ],
        )?;
        tx.commit()?;
        drop(conn);

        {
            let mut guard = self
                .runtime
                .lock()
                .map_err(|err| AppError::Lock(err.to_string()))?;
            guard.session_type = session_type;
            guard.last_completed_type = None;
            guard.anchor = Some(RunningTimerAnchor {
                session_id: id,
                base_elapsed_ms: 0,
                started_instant: Instant::now(),
            });
        }
        self.notify();
        self.get_snapshot(db)
    }

    pub fn pause_session(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let Some(session) = load_active_session(db)? else {
            return self.get_snapshot(db);
        };
        if session.status != FocusSessionStatus::Running {
            return self.get_snapshot(db);
        }

        let elapsed = self.current_elapsed_for_session(&session, now);
        {
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE focus_sessions
                SET status = 'paused', actual_focused_ms = ?1, last_state_change_at = ?2, updated_at = ?2
                WHERE id = ?3 AND status = 'running'
                ",
                params![elapsed, now, session.id],
            )?;
        }
        if let Ok(mut guard) = self.runtime.lock() {
            guard.anchor = None;
        }
        self.notify();
        self.get_snapshot(db)
    }

    pub fn resume_session(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let Some(session) = load_active_session(db)? else {
            return self.get_snapshot(db);
        };
        if session.status != FocusSessionStatus::Paused {
            return self.get_snapshot(db);
        }

        let paused_delta = (now - session.last_state_change_at).max(0);
        let new_paused = session.paused_duration_ms.saturating_add(paused_delta);
        {
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE focus_sessions
                SET status = 'running', paused_duration_ms = ?1, last_state_change_at = ?2, updated_at = ?2
                WHERE id = ?3 AND status = 'paused'
                ",
                params![new_paused, now, session.id],
            )?;
        }
        if let Ok(mut guard) = self.runtime.lock() {
            guard.anchor = Some(RunningTimerAnchor {
                session_id: session.id,
                base_elapsed_ms: session.actual_focused_ms.min(session.planned_duration_ms),
                started_instant: Instant::now(),
            });
        }
        self.notify();
        self.get_snapshot(db)
    }

    pub fn restart_session(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let active = load_active_session(db)?;
        let (task_id, task_title, session_type) = match active {
            Some(s) => (s.task_id, s.task_title_snapshot, Some(s.session_type)),
            None => (None, None, None),
        };
        self.start_session(
            db,
            StartFocusInput {
                task_id,
                task_title,
                session_type,
            },
        )
    }

    pub fn end_session(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        if let Some(session) = load_active_session(db)? {
            let elapsed = self.current_elapsed_for_session(&session, now);
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE focus_sessions
                SET status = 'cancelled', actual_focused_ms = ?1, ended_at = ?2, last_state_change_at = ?2, updated_at = ?2
                WHERE id = ?3 AND status IN ('running', 'paused')
                ",
                params![elapsed, now, session.id],
            )?;
        }
        if let Ok(mut guard) = self.runtime.lock() {
            guard.anchor = None;
            guard.session_type = FocusSessionType::Focus;
            guard.last_completed_type = None;
        }
        self.notify();
        self.get_snapshot(db)
    }

    pub fn skip_session(&self, db: &Database) -> AppResult<FocusTimerSnapshot> {
        let now = now_unix_millis()?;
        let prefs = preferences_service::get_preferences(db)?;
        let active = load_active_session(db)?;
        let (cur_type, cur_cycle, cur_task_id, cur_task_title) = match active {
            Some(ref s) => {
                let elapsed = self.current_elapsed_for_session(s, now);
                let conn = db.lock()?;
                conn.execute(
                    "
                    UPDATE focus_sessions
                    SET status = 'cancelled', actual_focused_ms = ?1, ended_at = ?2, last_state_change_at = ?2, updated_at = ?2
                    WHERE id = ?3 AND status IN ('running', 'paused')
                    ",
                    params![elapsed, now, s.id],
                )?;
                (
                    s.session_type,
                    s.cycle_position,
                    s.task_id.clone(),
                    s.task_title_snapshot.clone(),
                )
            }
            None => {
                let guard = self
                    .runtime
                    .lock()
                    .map_err(|err| AppError::Lock(err.to_string()))?;
                (guard.session_type, guard.cycle_position, None, None)
            }
        };

        let cur_completed = self
            .runtime
            .lock()
            .map(|g| g.completed_focus_count)
            .unwrap_or(0);
        let (next_type, next_cycle, next_completed) = next_session_after_completion(
            cur_type,
            cur_cycle,
            cur_completed,
            prefs.sessions_before_long_break,
        );

        {
            let mut guard = self
                .runtime
                .lock()
                .map_err(|err| AppError::Lock(err.to_string()))?;
            guard.anchor = None;
            guard.session_type = next_type;
            guard.cycle_position = next_cycle;
            guard.completed_focus_count = next_completed;
            guard.last_completed_type = None;
        }

        let should_auto_start = match next_type {
            FocusSessionType::Focus => prefs.focus_auto_start_next,
            FocusSessionType::ShortBreak | FocusSessionType::LongBreak => {
                prefs.focus_auto_start_breaks
            }
        };
        if should_auto_start {
            return self.start_session(
                db,
                StartFocusInput {
                    task_id: cur_task_id,
                    task_title: cur_task_title,
                    session_type: Some(next_type),
                },
            );
        }

        self.notify();
        self.get_snapshot(db)
    }

    fn tick_and_maybe_complete(&self, app: &AppHandle, db: &Database) -> Option<u64> {
        let now = now_unix_millis().ok()?;
        let session = load_active_session(db).ok()??;
        if session.status != FocusSessionStatus::Running {
            return None;
        }

        let elapsed = self.current_elapsed_for_session(&session, now);
        let remaining = compute_remaining_ms(session.planned_duration_ms, elapsed);
        if remaining > 0 {
            return Some(remaining.min(10_000) as u64);
        }

        // Complete atomically only if status is still 'running' (prevents duplicates).
        let updated_rows = match db.lock() {
            Ok(conn) => conn
                .execute(
                    "
                    UPDATE focus_sessions
                    SET status = 'completed', actual_focused_ms = planned_duration_ms,
                        ended_at = ?1, last_state_change_at = ?1, updated_at = ?1
                    WHERE id = ?2 AND status = 'running'
                    ",
                    params![now, session.id],
                )
                .unwrap_or(0),
            Err(_) => 0,
        };
        if updated_rows == 0 {
            return None;
        }

        let prefs = preferences_service::get_preferences(db).unwrap_or_default();
        let (next_type, should_notify, should_auto_start) = {
            let Ok(mut guard) = self.runtime.lock() else {
                return None;
            };
            guard.anchor = None;
            let not_yet_notified =
                guard.last_notified_session_id.as_deref() != Some(session.id.as_str());
            if not_yet_notified {
                guard.last_notified_session_id = Some(session.id.clone());
            }
            let (nt, nc, ncomp) = next_session_after_completion(
                session.session_type,
                session.cycle_position,
                guard.completed_focus_count,
                prefs.sessions_before_long_break,
            );
            guard.session_type = nt;
            guard.cycle_position = nc;
            guard.completed_focus_count = ncomp;
            guard.last_completed_type = Some(session.session_type);
            let auto = match nt {
                FocusSessionType::Focus => prefs.focus_auto_start_next,
                FocusSessionType::ShortBreak | FocusSessionType::LongBreak => {
                    prefs.focus_auto_start_breaks
                }
            };
            (nt, not_yet_notified, auto)
        };

        if should_notify && prefs.focus_notifications_enabled {
            let (title, body) = match session.session_type {
                FocusSessionType::Focus => (
                    "Focus session complete",
                    match session.task_title_snapshot.as_deref() {
                        Some(t) if prefs.show_task_title_in_notifications => {
                            format!("Finished focusing on \"{t}\". Time for a break.")
                        }
                        _ => "Great work! Time for a break.".to_string(),
                    },
                ),
                FocusSessionType::ShortBreak | FocusSessionType::LongBreak => (
                    "Break complete",
                    "Ready to start your next focus session?".to_string(),
                ),
            };
            let _ = show_native_notification(app, title, &body, prefs.focus_sound_enabled);
        }

        let _ = app.emit(
            "dewdrop://focus-completed",
            serde_json::json!({
                "sessionId": session.id,
                "completedType": session.session_type,
                "nextType": next_type,
            }),
        );

        let snapshot = if should_auto_start {
            self.start_session(
                db,
                StartFocusInput {
                    task_id: session.task_id,
                    task_title: session.task_title_snapshot,
                    session_type: Some(next_type),
                },
            )
            .ok()
        } else {
            self.get_snapshot(db).ok()
        };

        if let Some(ref snap) = snapshot {
            emit_focus_snapshot(app, snap);
        }
        None
    }
}

pub fn emit_focus_snapshot(app: &AppHandle, snapshot: &FocusTimerSnapshot) {
    let _ = app.emit("dewdrop://focus-state", snapshot);
    crate::update_tray_focus_label(app, snapshot);
}

fn map_session_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FocusSession> {
    let type_raw: String = row.get(3)?;
    let status_raw: String = row.get(8)?;
    Ok(FocusSession {
        id: row.get(0)?,
        task_id: row.get(1)?,
        task_title_snapshot: row.get(2)?,
        session_type: FocusSessionType::from_db(&type_raw),
        planned_duration_ms: row.get(4)?,
        actual_focused_ms: row.get(5)?,
        paused_duration_ms: row.get(6)?,
        cycle_position: row.get::<_, i64>(7)?.max(1) as u32,
        status: FocusSessionStatus::from_db(&status_raw),
        started_at: row.get(9)?,
        ended_at: row.get(10)?,
        last_state_change_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

pub fn load_active_session(db: &Database) -> AppResult<Option<FocusSession>> {
    let conn = db.lock()?;
    let session = conn
        .query_row(
            "
            SELECT id, task_id, task_title_snapshot, session_type,
                   planned_duration_ms, actual_focused_ms, paused_duration_ms,
                   cycle_position, status, started_at, ended_at, last_state_change_at, updated_at
            FROM focus_sessions
            WHERE status IN ('running', 'paused')
            ORDER BY updated_at DESC
            LIMIT 1
            ",
            [],
            map_session_row,
        )
        .optional()?;
    Ok(session)
}

pub fn list_focus_sessions(db: &Database, limit: Option<u32>) -> AppResult<Vec<FocusSession>> {
    let conn = db.lock()?;
    let lim = i64::from(limit.unwrap_or(500).clamp(1, 5000));
    let mut stmt = conn.prepare(
        "
        SELECT id, task_id, task_title_snapshot, session_type,
               planned_duration_ms, actual_focused_ms, paused_duration_ms,
               cycle_position, status, started_at, ended_at, last_state_change_at, updated_at
        FROM focus_sessions
        ORDER BY started_at DESC
        LIMIT ?1
        ",
    )?;
    let rows = stmt.query_map([lim], map_session_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::services::task_service;

    #[test]
    fn cycles_short_and_long_breaks_correctly() {
        let (t1, c1, n1) = next_session_after_completion(FocusSessionType::Focus, 1, 0, 4);
        assert_eq!((t1, c1, n1), (FocusSessionType::ShortBreak, 1, 1));

        let (t2, c2, n2) = next_session_after_completion(FocusSessionType::ShortBreak, 1, 1, 4);
        assert_eq!((t2, c2, n2), (FocusSessionType::Focus, 2, 1));

        let (t3, c3, n3) = next_session_after_completion(FocusSessionType::Focus, 4, 3, 4);
        assert_eq!((t3, c3, n3), (FocusSessionType::LongBreak, 4, 4));

        let (t4, c4, n4) = next_session_after_completion(FocusSessionType::LongBreak, 4, 4, 4);
        assert_eq!((t4, c4, n4), (FocusSessionType::Focus, 1, 0));
    }

    #[test]
    fn clamps_remaining_ms_and_never_goes_negative() {
        assert_eq!(compute_remaining_ms(1_500_000, 0), 1_500_000);
        assert_eq!(compute_remaining_ms(1_500_000, 500_000), 1_000_000);
        assert_eq!(compute_remaining_ms(1_500_000, 2_000_000), 0);
        assert_eq!(compute_remaining_ms(1_500_000, -10_000), 1_500_000);
    }

    #[test]
    fn enforces_single_active_timer_and_preserves_history_when_task_deleted() {
        let db = Database::open_in_memory().expect("db");
        let engine = FocusEngine::new();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Write architecture doc".into(),
                ..Default::default()
            },
        )
        .expect("task");

        let s1 = engine
            .start_session(
                &db,
                StartFocusInput {
                    task_id: Some(task.id.clone()),
                    task_title: None,
                    session_type: Some(FocusSessionType::Focus),
                },
            )
            .expect("start");
        assert_eq!(s1.status, FocusSessionStatus::Running);
        assert_eq!(s1.task_title.as_deref(), Some("Write architecture doc"));

        let paused = engine.pause_session(&db).expect("pause");
        assert_eq!(paused.status, FocusSessionStatus::Paused);

        // Delete associated task during focus: session record stays intact with snapshot title.
        task_service::delete_task(&db, &task.id).expect("delete task");
        let after_del = engine.get_snapshot(&db).expect("after del");
        assert_eq!(after_del.task_id, None);
        assert_eq!(
            after_del.task_title.as_deref(),
            Some("Write architecture doc")
        );

        let resumed = engine.resume_session(&db).expect("resume");
        assert_eq!(resumed.status, FocusSessionStatus::Running);

        // Starting a second session cancels the first (single active timer invariant).
        let s2 = engine
            .start_session(&db, StartFocusInput::default())
            .expect("start second");
        assert_ne!(s2.active_session_id, s1.active_session_id);
        let history = list_focus_sessions(&db, None).expect("history");
        assert_eq!(history.len(), 2);
        assert!(history
            .iter()
            .any(|h| h.status == FocusSessionStatus::Cancelled));

        let ended = engine.end_session(&db).expect("end");
        assert_eq!(ended.status, FocusSessionStatus::Idle);
    }

    #[test]
    fn recovers_running_session_safely_across_backward_clock_shift() {
        let db = Database::open_in_memory().expect("db");
        let engine = FocusEngine::new();
        let future_ts = now_unix_millis().expect("now") + 600_000;
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "
                INSERT INTO focus_sessions (
                    id, task_id, task_title_snapshot, session_type,
                    planned_duration_ms, actual_focused_ms, paused_duration_ms,
                    cycle_position, status, started_at, ended_at, last_state_change_at, updated_at
                )
                VALUES ('future-1', NULL, 'Clock jump test', 'focus', 1500000, 60000, 0, 1, 'running', ?1, NULL, ?1, ?1)
                ",
                params![future_ts],
            )
            .expect("insert");
        }
        let recovered = engine.recover_on_startup(&db).expect("recover");
        assert_eq!(recovered.status, FocusSessionStatus::Running);
        assert_eq!(recovered.elapsed_ms, 60_000);
        assert_eq!(recovered.remaining_ms, 1_440_000);
    }
}
