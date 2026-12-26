use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::time_tracking::{
    ActiveStopwatchSnapshot, AddManualTimeInput, HistoryItem, TaskTimeHistory, TaskTimeTotal,
    TimeEntry, TimeEntrySource, TimeEntryStatus, UpdateTimeEntryInput, MAX_DURATION_MS,
    MAX_ESTIMATE_MS, MAX_TIME_ENTRY_NOTES_CHARS, MIN_ESTIMATE_MS,
};
use crate::services::preferences_service;

/// Only short unmonitored restart gaps (<= 2 min) continue automatically.
/// Larger gaps recover in `paused` state using confirmed persisted time only.
pub const MAX_TRUSTED_WALL_GAP_MS: i64 = 120_000;
pub const CHECKPOINT_INTERVAL_SECS: u64 = 60;
const FUTURE_CLOCK_TOLERANCE_MS: i64 = 60_000;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_duration_ms(duration_ms: i64) -> AppResult<i64> {
    if duration_ms <= 0 {
        return Err(AppError::Validation(
            "Duration must be greater than zero.".into(),
        ));
    }
    if duration_ms > MAX_DURATION_MS {
        return Err(AppError::Validation(
            "Duration cannot exceed 99 hours.".into(),
        ));
    }
    Ok(duration_ms)
}

pub fn validate_estimate_ms(estimate_ms: i64) -> AppResult<i64> {
    if estimate_ms < MIN_ESTIMATE_MS {
        return Err(AppError::Validation(
            "Estimate must be at least 1 minute.".into(),
        ));
    }
    if estimate_ms > MAX_ESTIMATE_MS {
        return Err(AppError::Validation(
            "Estimate cannot exceed 99 hours.".into(),
        ));
    }
    Ok(estimate_ms)
}

pub fn validate_notes(notes: Option<String>) -> AppResult<Option<String>> {
    match notes {
        None => Ok(None),
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            if trimmed.chars().count() > MAX_TIME_ENTRY_NOTES_CHARS {
                return Err(AppError::Validation(format!(
                    "Notes cannot exceed {MAX_TIME_ENTRY_NOTES_CHARS} characters."
                )));
            }
            Ok(Some(trimmed.to_string()))
        }
    }
}

#[derive(Debug, Clone)]
struct RunningAnchor {
    entry_id: String,
    base_elapsed_ms: i64,
    started_instant: Instant,
}

#[derive(Clone, Default)]
pub struct TimeTrackingEngine {
    anchor: Arc<Mutex<Option<RunningAnchor>>>,
    uncertain_gap_ms: Arc<Mutex<Option<i64>>>,
    checkpoint_cv: Arc<Condvar>,
}

impl TimeTrackingEngine {
    pub fn new() -> Self {
        Self {
            anchor: Arc::new(Mutex::new(None)),
            uncertain_gap_ms: Arc::new(Mutex::new(None)),
            checkpoint_cv: Arc::new(Condvar::new()),
        }
    }

    pub(crate) fn apply_started_anchor(&self, entry_id: String) {
        if let Ok(mut guard) = self.anchor.lock() {
            *guard = Some(RunningAnchor {
                entry_id,
                base_elapsed_ms: 0,
                started_instant: Instant::now(),
            });
            self.checkpoint_cv.notify_all();
        }
        if let Ok(mut gap) = self.uncertain_gap_ms.lock() {
            *gap = None;
        }
    }

    pub(crate) fn apply_stopped_anchor(&self) {
        if let Ok(mut guard) = self.anchor.lock() {
            *guard = None;
            self.checkpoint_cv.notify_all();
        }
        if let Ok(mut gap) = self.uncertain_gap_ms.lock() {
            *gap = None;
        }
    }

    #[cfg(test)]
    pub(crate) fn is_checkpoint_active(&self) -> bool {
        self.anchor.lock().is_ok_and(|guard| guard.is_some())
    }

    /// Persists confirmed elapsed time for an actively running stopwatch WITHOUT changing status.
    /// Never revives a paused or stopped session because the UPDATE filters `status = 'running'`.
    pub fn checkpoint_running(&self, db: &Database, now_ms: i64) -> AppResult<bool> {
        let Some(entry) = load_active_entry(db)? else {
            return Ok(false);
        };
        if entry.status != TimeEntryStatus::Running {
            return Ok(false);
        }
        let elapsed = self.current_elapsed_for_entry(&entry, now_ms);
        let conn = db.lock()?;
        let updated = conn.execute(
            "
            UPDATE time_entries
            SET duration_ms = ?1, last_state_change_at = ?2, updated_at = ?2
            WHERE id = ?3 AND status = 'running'
            ",
            params![elapsed, now_ms, entry.id],
        )?;
        Ok(updated > 0)
    }

    /// Spawns a lightweight background worker that checkpoints elapsed time every 60 seconds.
    pub fn start_checkpoint_worker(&self, db_path: std::path::PathBuf) -> AppResult<()> {
        let engine = self.clone();
        std::thread::Builder::new()
            .name("dewdrop-time-checkpoint".into())
            .spawn(move || {
                let db = match Database::open(&db_path) {
                    Ok(db) => db,
                    Err(err) => {
                        eprintln!("Dewdrop time checkpoint failed to open database: {err}");
                        return;
                    }
                };
                loop {
                    let mut guard = match engine.anchor.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    while guard.is_none() {
                        guard = match engine.checkpoint_cv.wait(guard) {
                            Ok(g) => g,
                            Err(poisoned) => poisoned.into_inner(),
                        };
                    }
                    let (guard_after, timeout) = match engine.checkpoint_cv.wait_timeout(
                        guard,
                        std::time::Duration::from_secs(CHECKPOINT_INTERVAL_SECS),
                    ) {
                        Ok(res) => res,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    let still_running = guard_after.is_some();
                    drop(guard_after);
                    if still_running && timeout.timed_out() {
                        if let Ok(now) = now_unix_millis() {
                            if let Err(err) = engine.checkpoint_running(&db, now) {
                                eprintln!("Dewdrop time checkpoint error: {err}");
                            }
                        }
                    }
                }
            })
            .map(|_| ())
            .map_err(|err| AppError::Window(format!("Failed to start checkpoint worker: {err}")))
    }

    pub(crate) fn stop_active_in_tx(
        &self,
        tx: &rusqlite::Transaction<'_>,
        now_ms: i64,
    ) -> AppResult<bool> {
        if let Some(existing) = load_active_entry_in_tx(tx)? {
            let elapsed = self.current_elapsed_for_entry(&existing, now_ms);
            let paused = if existing.status == TimeEntryStatus::Paused {
                existing
                    .paused_duration_ms
                    .saturating_add((now_ms - existing.last_state_change_at).max(0))
            } else {
                existing.paused_duration_ms
            };
            tx.execute(
                "
                UPDATE time_entries
                SET status = 'completed', duration_ms = ?1, paused_duration_ms = ?2,
                    ended_at = ?3, last_state_change_at = ?3, updated_at = ?3
                WHERE id = ?4 AND status IN ('running', 'paused')
                ",
                params![elapsed, paused, now_ms, existing.id],
            )?;
            return Ok(true);
        }
        Ok(false)
    }

    pub fn recover_on_startup(&self, db: &Database) -> AppResult<ActiveStopwatchSnapshot> {
        let now = now_unix_millis()?;
        let active = load_active_entry(db)?;
        if let Some(entry) = active {
            if entry.status == TimeEntryStatus::Running {
                let raw_gap = now - entry.last_state_change_at;
                // Never automatically credit unverified offline time (even short gaps <= 2m).
                // Recover safely in paused state using confirmed checkpointed duration_ms only.
                let conn = db.lock()?;
                conn.execute(
                    "
                    UPDATE time_entries
                    SET status = 'paused', last_state_change_at = ?1, updated_at = ?1
                    WHERE id = ?2 AND status = 'running'
                    ",
                    params![now, entry.id],
                )?;
                drop(conn);
                if let Ok(mut guard) = self.anchor.lock() {
                    *guard = None;
                }
                if let Ok(mut gap) = self.uncertain_gap_ms.lock() {
                    *gap = if raw_gap != 0 {
                        Some(raw_gap.max(0))
                    } else {
                        None
                    };
                }
            } else {
                let mut guard = self
                    .anchor
                    .lock()
                    .map_err(|err| AppError::Lock(err.to_string()))?;
                *guard = None;
            }
        }
        self.get_snapshot(db)
    }

    fn current_elapsed_for_entry(&self, entry: &TimeEntry, now_ms: i64) -> i64 {
        if entry.status != TimeEntryStatus::Running {
            return entry.duration_ms.max(0);
        }
        if let Ok(guard) = self.anchor.lock() {
            if let Some(ref anchor) = *guard {
                if anchor.entry_id == entry.id {
                    let mono_delta = anchor.started_instant.elapsed().as_millis() as i64;
                    return anchor
                        .base_elapsed_ms
                        .saturating_add(mono_delta)
                        .clamp(0, MAX_DURATION_MS);
                }
            }
        }
        let wall_delta = (now_ms - entry.last_state_change_at).clamp(0, MAX_TRUSTED_WALL_GAP_MS);
        entry
            .duration_ms
            .saturating_add(wall_delta)
            .clamp(0, MAX_DURATION_MS)
    }

    pub fn get_snapshot(&self, db: &Database) -> AppResult<ActiveStopwatchSnapshot> {
        let now = now_unix_millis()?;
        let uncertain_gap_ms = self.uncertain_gap_ms.lock().ok().and_then(|g| *g);
        let Some(entry) = load_active_entry(db)? else {
            return Ok(ActiveStopwatchSnapshot {
                active_entry_id: None,
                task_id: None,
                task_title: None,
                status: "idle".into(),
                elapsed_ms: 0,
                paused_duration_ms: 0,
                started_at: None,
                uncertain_gap_ms: None,
                server_time_ms: now,
            });
        };
        let elapsed_ms = self.current_elapsed_for_entry(&entry, now);
        let paused_ms = if entry.status == TimeEntryStatus::Paused {
            entry
                .paused_duration_ms
                .saturating_add((now - entry.last_state_change_at).max(0))
        } else {
            entry.paused_duration_ms
        };
        Ok(ActiveStopwatchSnapshot {
            active_entry_id: Some(entry.id),
            task_id: entry.task_id,
            task_title: entry.task_title_snapshot,
            status: entry.status.as_str().into(),
            elapsed_ms,
            paused_duration_ms: paused_ms,
            started_at: Some(entry.started_at),
            uncertain_gap_ms,
            server_time_ms: now,
        })
    }

    /// Starts tracking a task. Any existing active stopwatch is atomically stopped and saved first.
    /// Never silently discards recorded time.
    #[cfg(test)]
    pub fn start_stopwatch(
        &self,
        db: &Database,
        input: crate::models::time_tracking::StartStopwatchInput,
    ) -> AppResult<ActiveStopwatchSnapshot> {
        let tid = input.task_id.trim();
        if tid.is_empty() {
            return Err(AppError::Validation(
                "Task ID is required to start tracking.".into(),
            ));
        }
        let now = now_unix_millis()?;
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;

        let task_row: Option<(String, String)> = tx
            .query_row("SELECT id, title FROM tasks WHERE id = ?1", [tid], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .optional()?;
        let (resolved_task_id, resolved_title) = match task_row {
            Some((id, title)) => (id, title),
            None => {
                return Err(AppError::NotFound("Task not found.".into()));
            }
        };

        // Atomically stop & save any currently running/paused stopwatch entry.
        if let Some(existing) = load_active_entry_in_tx(&tx)? {
            let elapsed = self.current_elapsed_for_entry(&existing, now);
            let paused = if existing.status == TimeEntryStatus::Paused {
                existing
                    .paused_duration_ms
                    .saturating_add((now - existing.last_state_change_at).max(0))
            } else {
                existing.paused_duration_ms
            };
            tx.execute(
                "
                UPDATE time_entries
                SET status = 'completed', duration_ms = ?1, paused_duration_ms = ?2,
                    ended_at = ?3, last_state_change_at = ?3, updated_at = ?3
                WHERE id = ?4 AND status IN ('running', 'paused')
                ",
                params![elapsed, paused, now, existing.id],
            )?;
        }

        let id = Uuid::new_v4().to_string();
        tx.execute(
            "
            INSERT INTO time_entries (
                id, task_id, task_title_snapshot, source, started_at, ended_at,
                duration_ms, paused_duration_ms, status, notes, last_state_change_at,
                created_at, updated_at
            )
            VALUES (?1, ?2, ?3, 'stopwatch', ?4, NULL, 0, 0, 'running', NULL, ?4, ?4, ?4)
            ",
            params![id, resolved_task_id, resolved_title, now],
        )?;
        tx.commit()?;
        drop(conn);

        if let Ok(mut guard) = self.anchor.lock() {
            *guard = Some(RunningAnchor {
                entry_id: id,
                base_elapsed_ms: 0,
                started_instant: Instant::now(),
            });
            self.checkpoint_cv.notify_all();
        }
        self.get_snapshot(db)
    }

    pub fn pause_stopwatch(&self, db: &Database) -> AppResult<ActiveStopwatchSnapshot> {
        let now = now_unix_millis()?;
        let Some(entry) = load_active_entry(db)? else {
            return self.get_snapshot(db);
        };
        if entry.status != TimeEntryStatus::Running {
            return self.get_snapshot(db);
        }
        let elapsed = self.current_elapsed_for_entry(&entry, now);
        {
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE time_entries
                SET status = 'paused', duration_ms = ?1, last_state_change_at = ?2, updated_at = ?2
                WHERE id = ?3 AND status = 'running'
                ",
                params![elapsed, now, entry.id],
            )?;
        }
        if let Ok(mut guard) = self.anchor.lock() {
            *guard = None;
            self.checkpoint_cv.notify_all();
        }
        self.get_snapshot(db)
    }

    pub fn resume_stopwatch(&self, db: &Database) -> AppResult<ActiveStopwatchSnapshot> {
        let now = now_unix_millis()?;
        let Some(entry) = load_active_entry(db)? else {
            return self.get_snapshot(db);
        };
        if entry.status != TimeEntryStatus::Paused {
            return self.get_snapshot(db);
        }
        let paused_delta = (now - entry.last_state_change_at).max(0);
        let new_paused = entry.paused_duration_ms.saturating_add(paused_delta);
        {
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE time_entries
                SET status = 'running', paused_duration_ms = ?1, last_state_change_at = ?2, updated_at = ?2
                WHERE id = ?3 AND status = 'paused'
                ",
                params![new_paused, now, entry.id],
            )?;
        }
        if let Ok(mut guard) = self.anchor.lock() {
            *guard = Some(RunningAnchor {
                entry_id: entry.id,
                base_elapsed_ms: entry.duration_ms.max(0),
                started_instant: Instant::now(),
            });
            self.checkpoint_cv.notify_all();
        }
        self.get_snapshot(db)
    }

    /// Stops the active stopwatch and saves its elapsed duration as a completed entry.
    pub fn stop_stopwatch(&self, db: &Database) -> AppResult<ActiveStopwatchSnapshot> {
        let now = now_unix_millis()?;
        if let Some(entry) = load_active_entry(db)? {
            let elapsed = self.current_elapsed_for_entry(&entry, now);
            let paused = if entry.status == TimeEntryStatus::Paused {
                entry
                    .paused_duration_ms
                    .saturating_add((now - entry.last_state_change_at).max(0))
            } else {
                entry.paused_duration_ms
            };
            let conn = db.lock()?;
            conn.execute(
                "
                UPDATE time_entries
                SET status = 'completed', duration_ms = ?1, paused_duration_ms = ?2,
                    ended_at = ?3, last_state_change_at = ?3, updated_at = ?3
                WHERE id = ?4 AND status IN ('running', 'paused')
                ",
                params![elapsed, paused, now, entry.id],
            )?;
        }
        if let Ok(mut guard) = self.anchor.lock() {
            *guard = None;
            self.checkpoint_cv.notify_all();
        }
        self.get_snapshot(db)
    }
}

pub(crate) fn insert_stopwatch_row_in_tx(
    tx: &rusqlite::Transaction<'_>,
    task_id: &str,
    now_ms: i64,
) -> AppResult<String> {
    let tid = task_id.trim();
    if tid.is_empty() {
        return Err(AppError::Validation(
            "Task ID is required to start tracking.".into(),
        ));
    }
    let task_row: Option<(String, String)> = tx
        .query_row("SELECT id, title FROM tasks WHERE id = ?1", [tid], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .optional()?;
    let (resolved_task_id, resolved_title) =
        task_row.ok_or_else(|| AppError::NotFound("Task not found.".into()))?;

    let id = Uuid::new_v4().to_string();
    tx.execute(
        "
        INSERT INTO time_entries (
            id, task_id, task_title_snapshot, source, started_at, ended_at,
            duration_ms, paused_duration_ms, status, notes, last_state_change_at,
            created_at, updated_at
        )
        VALUES (?1, ?2, ?3, 'stopwatch', ?4, NULL, 0, 0, 'running', NULL, ?4, ?4, ?4)
        ",
        params![id, resolved_task_id, resolved_title, now_ms],
    )?;
    Ok(id)
}

pub fn emit_stopwatch_snapshot(app: &AppHandle, snapshot: &ActiveStopwatchSnapshot) {
    let _ = app.emit("dewdrop://stopwatch-state", snapshot);
    crate::update_tray_stopwatch_label(app, snapshot);
}

fn map_entry_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TimeEntry> {
    let source_raw: String = row.get(3)?;
    let status_raw: String = row.get(8)?;
    Ok(TimeEntry {
        id: row.get(0)?,
        task_id: row.get(1)?,
        task_title_snapshot: row.get(2)?,
        source: TimeEntrySource::from_db(&source_raw),
        started_at: row.get(4)?,
        ended_at: row.get(5)?,
        duration_ms: row.get(6)?,
        paused_duration_ms: row.get(7)?,
        status: TimeEntryStatus::from_db(&status_raw),
        notes: row.get(9)?,
        last_state_change_at: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

fn load_active_entry_in_tx(conn: &rusqlite::Connection) -> AppResult<Option<TimeEntry>> {
    let entry = conn
        .query_row(
            "
            SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
                   duration_ms, paused_duration_ms, status, notes, last_state_change_at,
                   created_at, updated_at
            FROM time_entries
            WHERE status IN ('running', 'paused')
            ORDER BY updated_at DESC
            LIMIT 1
            ",
            [],
            map_entry_row,
        )
        .optional()?;
    Ok(entry)
}

pub fn load_active_entry(db: &Database) -> AppResult<Option<TimeEntry>> {
    let conn = db.lock()?;
    load_active_entry_in_tx(&conn)
}

pub fn add_manual_time_entry(db: &Database, input: AddManualTimeInput) -> AppResult<TimeEntry> {
    let duration_ms = validate_duration_ms(input.duration_ms)?;
    let notes = validate_notes(input.notes)?;
    let now = now_unix_millis()?;
    let ended_at = input
        .started_at
        .map(|s| s.saturating_add(duration_ms))
        .unwrap_or(now);
    let started_at = input
        .started_at
        .unwrap_or_else(|| now.saturating_sub(duration_ms));
    if started_at > now + FUTURE_CLOCK_TOLERANCE_MS || ended_at > now + FUTURE_CLOCK_TOLERANCE_MS {
        return Err(AppError::Validation(
            "Cannot log productive time in the future.".into(),
        ));
    }
    let tid = input.task_id.trim();
    if tid.is_empty() {
        return Err(AppError::Validation("Task ID is required.".into()));
    }

    let conn = db.lock()?;
    check_no_overlap(&conn, started_at, ended_at, None)?;
    let task_title: String = conn
        .query_row("SELECT title FROM tasks WHERE id = ?1", [tid], |row| {
            row.get(0)
        })
        .optional()?
        .ok_or_else(|| AppError::NotFound("Task not found.".into()))?;

    let id = Uuid::new_v4().to_string();
    conn.execute(
        "
        INSERT INTO time_entries (
            id, task_id, task_title_snapshot, source, started_at, ended_at,
            duration_ms, paused_duration_ms, status, notes, last_state_change_at,
            created_at, updated_at
        )
        VALUES (?1, ?2, ?3, 'manual', ?4, ?5, ?6, 0, 'completed', ?7, ?8, ?8, ?8)
        ",
        params![
            id,
            tid,
            task_title,
            started_at,
            ended_at,
            duration_ms,
            notes,
            now
        ],
    )?;

    let created = conn.query_row(
        "
        SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
               duration_ms, paused_duration_ms, status, notes, last_state_change_at,
               created_at, updated_at
        FROM time_entries WHERE id = ?1
        ",
        [&id],
        map_entry_row,
    )?;
    Ok(created)
}

pub fn update_time_entry(db: &Database, input: UpdateTimeEntryInput) -> AppResult<TimeEntry> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let existing = conn
        .query_row(
            "
            SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
                   duration_ms, paused_duration_ms, status, notes, last_state_change_at,
                   created_at, updated_at
            FROM time_entries WHERE id = ?1
            ",
            [&input.id],
            map_entry_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound("Time entry not found.".into()))?;

    if existing.status != TimeEntryStatus::Completed {
        return Err(AppError::Validation(
            "Stop the active timer before editing this entry.".into(),
        ));
    }

    let duration_ms = match input.duration_ms {
        Some(d) => validate_duration_ms(d)?,
        None => existing.duration_ms,
    };
    let (started_at, ended_at) = match input.started_at {
        Some(s) => (s, s.saturating_add(duration_ms)),
        None => {
            let candidate_end = existing.started_at.saturating_add(duration_ms);
            if candidate_end > now {
                (now.saturating_sub(duration_ms), now)
            } else {
                (existing.started_at, candidate_end)
            }
        }
    };
    if started_at > now + FUTURE_CLOCK_TOLERANCE_MS || ended_at > now + FUTURE_CLOCK_TOLERANCE_MS {
        return Err(AppError::Validation(
            "Cannot move a time entry into the future.".into(),
        ));
    }
    check_no_overlap(&conn, started_at, ended_at, Some(&input.id))?;
    let notes = if input.clear_notes.unwrap_or(false) {
        None
    } else if input.notes.is_some() {
        validate_notes(input.notes)?
    } else {
        existing.notes
    };

    conn.execute(
        "
        UPDATE time_entries
        SET started_at = ?1, ended_at = ?2, duration_ms = ?3, notes = ?4, updated_at = ?5
        WHERE id = ?6
        ",
        params![started_at, ended_at, duration_ms, notes, now, input.id],
    )?;

    let updated = conn.query_row(
        "
        SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
               duration_ms, paused_duration_ms, status, notes, last_state_change_at,
               created_at, updated_at
        FROM time_entries WHERE id = ?1
        ",
        [&input.id],
        map_entry_row,
    )?;
    Ok(updated)
}

pub fn delete_time_entry(db: &Database, id: &str) -> AppResult<TimeEntry> {
    let conn = db.lock()?;
    let existing = conn
        .query_row(
            "
            SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
                   duration_ms, paused_duration_ms, status, notes, last_state_change_at,
                   created_at, updated_at
            FROM time_entries WHERE id = ?1
            ",
            [id],
            map_entry_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound("Time entry not found.".into()))?;
    if existing.status != TimeEntryStatus::Completed {
        return Err(AppError::Validation(
            "Stop the active timer before deleting this entry.".into(),
        ));
    }
    conn.execute("DELETE FROM time_entries WHERE id = ?1", [id])?;
    Ok(existing)
}

pub fn restore_time_entry(db: &Database, entry: TimeEntry) -> AppResult<TimeEntry> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let task_exists = match entry.task_id.as_deref() {
        Some(tid) => conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
                [tid],
                |row| row.get::<_, bool>(0),
            )
            .unwrap_or(false),
        None => false,
    };
    let resolved_task_id = if task_exists {
        entry.task_id.clone()
    } else {
        None
    };
    conn.execute(
        "
        INSERT OR IGNORE INTO time_entries (
            id, task_id, task_title_snapshot, source, started_at, ended_at,
            duration_ms, paused_duration_ms, status, notes, last_state_change_at,
            created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'completed', ?9, ?10, ?11, ?12)
        ",
        params![
            entry.id,
            resolved_task_id,
            entry.task_title_snapshot,
            entry.source.as_str(),
            entry.started_at,
            entry.ended_at,
            entry.duration_ms.max(0),
            entry.paused_duration_ms.max(0),
            entry.notes,
            entry.last_state_change_at,
            entry.created_at,
            now
        ],
    )?;
    Ok(entry)
}

fn check_no_overlap(
    conn: &rusqlite::Connection,
    started_at: i64,
    ended_at: i64,
    exclude_id: Option<&str>,
) -> AppResult<()> {
    let te_conflict: Option<i64> = conn
        .query_row(
            "
            SELECT duration_ms FROM time_entries
            WHERE status = 'completed'
              AND ended_at IS NOT NULL
              AND id != COALESCE(?3, '')
              AND started_at < ?2 AND ended_at > ?1
            LIMIT 1
            ",
            params![started_at, ended_at, exclude_id],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(dur) = te_conflict {
        let mins = (dur / 60_000).max(1);
        return Err(AppError::Validation(format!(
            "Overlaps with an existing {mins}m recorded time entry."
        )));
    }
    let fs_conflict: Option<i64> = conn
        .query_row(
            "
            SELECT actual_focused_ms FROM focus_sessions
            WHERE session_type = 'focus'
              AND status IN ('completed', 'cancelled')
              AND actual_focused_ms > 0
              AND ended_at IS NOT NULL
              AND started_at < ?2 AND ended_at > ?1
            LIMIT 1
            ",
            params![started_at, ended_at],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(dur) = fs_conflict {
        let mins = (dur / 60_000).max(1);
        return Err(AppError::Validation(format!(
            "Overlaps with an existing {mins}m Pomodoro focus session."
        )));
    }
    Ok(())
}

pub fn set_task_estimate(
    db: &Database,
    task_id: &str,
    estimate_ms: Option<i64>,
) -> AppResult<Option<i64>> {
    let validated = match estimate_ms {
        Some(ms) => Some(validate_estimate_ms(ms)?),
        None => None,
    };
    let now = now_unix_millis()?;
    let conn = db.lock()?;
    let updated = conn.execute(
        "UPDATE tasks SET estimated_duration_ms = ?1, updated_at = ?2 WHERE id = ?3",
        params![validated, now, task_id],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound("Task not found.".into()));
    }
    Ok(validated)
}

#[cfg(test)]
pub fn list_all_time_entries(db: &Database, limit: Option<u32>) -> AppResult<Vec<TimeEntry>> {
    let conn = db.lock()?;
    let lim = i64::from(limit.unwrap_or(5000).clamp(1, 20_000));
    let mut stmt = conn.prepare(
        "
        SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
               duration_ms, paused_duration_ms, status, notes, last_state_change_at,
               created_at, updated_at
        FROM time_entries
        ORDER BY started_at DESC
        LIMIT ?1
        ",
    )?;
    let rows = stmt.query_map([lim], map_entry_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// Returns every time entry without truncation for complete JSON backups.
pub fn list_all_time_entries_conn(conn: &rusqlite::Connection) -> AppResult<Vec<TimeEntry>> {
    let mut stmt = conn.prepare(
        "
        SELECT id, task_id, task_title_snapshot, source, started_at, ended_at,
               duration_ms, paused_duration_ms, status, notes, last_state_change_at,
               created_at, updated_at
        FROM time_entries
        ORDER BY started_at ASC, id ASC
        ",
    )?;
    let rows = stmt.query_map([], map_entry_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// Aggregates recorded productive time per task without double counting Pomodoro focus_sessions.
pub fn list_task_time_totals(db: &Database) -> AppResult<Vec<TaskTimeTotal>> {
    let include_focus = preferences_service::get_preferences(db)
        .map(|p| p.include_focus_in_time_totals)
        .unwrap_or(true);
    let conn = db.lock()?;
    let mut map: HashMap<String, (i64, i64, i64)> = HashMap::new();

    // 1. Completed stopwatch and manual entries from time_entries.
    let mut stmt = conn.prepare(
        "
        SELECT task_id, source, SUM(duration_ms)
        FROM time_entries
        WHERE task_id IS NOT NULL AND status = 'completed' AND duration_ms > 0
        GROUP BY task_id, source
        ",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
        ))
    })?;
    for row in rows {
        let (task_id, source, sum) = row?;
        let entry = map.entry(task_id).or_insert((0, 0, 0));
        if source == "manual" {
            entry.1 = entry.1.saturating_add(sum);
        } else {
            entry.0 = entry.0.saturating_add(sum);
        }
    }

    // 2. Authoritative Pomodoro focus time from focus_sessions (excluding breaks & paused time).
    let mut fstmt = conn.prepare(
        "
        SELECT task_id, SUM(actual_focused_ms)
        FROM focus_sessions
        WHERE task_id IS NOT NULL
          AND session_type = 'focus'
          AND status IN ('completed', 'cancelled')
          AND actual_focused_ms > 0
        GROUP BY task_id
        ",
    )?;
    let frows = fstmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
    })?;
    for row in frows {
        let (task_id, sum) = row?;
        let entry = map.entry(task_id).or_insert((0, 0, 0));
        entry.2 = entry.2.saturating_add(sum);
    }

    let mut out: Vec<TaskTimeTotal> = map
        .into_iter()
        .map(|(task_id, (stopwatch_ms, manual_ms, focus_ms))| {
            let total_ms = stopwatch_ms
                .saturating_add(manual_ms)
                .saturating_add(if include_focus { focus_ms } else { 0 });
            TaskTimeTotal {
                task_id,
                stopwatch_ms,
                manual_ms,
                focus_ms,
                total_ms,
            }
        })
        .collect();
    out.sort_by(|a, b| a.task_id.cmp(&b.task_id));
    Ok(out)
}

pub fn get_task_time_history(db: &Database, task_id: &str) -> AppResult<TaskTimeHistory> {
    let include_focus = preferences_service::get_preferences(db)
        .map(|p| p.include_focus_in_time_totals)
        .unwrap_or(true);
    let conn = db.lock()?;
    let estimated_duration_ms: Option<i64> = conn
        .query_row(
            "SELECT estimated_duration_ms FROM tasks WHERE id = ?1",
            [task_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();

    let mut entries: Vec<HistoryItem> = Vec::new();
    let mut stopwatch_ms: i64 = 0;
    let mut manual_ms: i64 = 0;
    let mut focus_ms: i64 = 0;

    let mut stmt = conn.prepare(
        "
        SELECT id, source, started_at, ended_at, duration_ms, paused_duration_ms, status, notes
        FROM time_entries
        WHERE task_id = ?1 AND status = 'completed'
        ORDER BY started_at DESC
        ",
    )?;
    let rows = stmt.query_map([task_id], |row| {
        Ok(HistoryItem {
            id: row.get(0)?,
            source: row.get(1)?,
            started_at: row.get(2)?,
            ended_at: row.get(3)?,
            duration_ms: row.get(4)?,
            paused_duration_ms: row.get(5)?,
            status: row.get(6)?,
            notes: row.get(7)?,
            editable: true,
        })
    })?;
    for row in rows {
        let item = row?;
        if item.source == "manual" {
            manual_ms = manual_ms.saturating_add(item.duration_ms);
        } else {
            stopwatch_ms = stopwatch_ms.saturating_add(item.duration_ms);
        }
        entries.push(item);
    }

    let mut fstmt = conn.prepare(
        "
        SELECT id, started_at, ended_at, actual_focused_ms, paused_duration_ms, status
        FROM focus_sessions
        WHERE task_id = ?1
          AND session_type = 'focus'
          AND status IN ('completed', 'cancelled')
          AND actual_focused_ms > 0
        ORDER BY started_at DESC
        ",
    )?;
    let frows = fstmt.query_map([task_id], |row| {
        Ok(HistoryItem {
            id: row.get(0)?,
            source: "focus".into(),
            started_at: row.get(1)?,
            ended_at: row.get(2)?,
            duration_ms: row.get(3)?,
            paused_duration_ms: row.get(4)?,
            status: row.get(5)?,
            notes: None,
            editable: false,
        })
    })?;
    for row in frows {
        let item = row?;
        focus_ms = focus_ms.saturating_add(item.duration_ms);
        entries.push(item);
    }

    entries.sort_by_key(|a| std::cmp::Reverse(a.started_at));
    let total_ms = stopwatch_ms
        .saturating_add(manual_ms)
        .saturating_add(if include_focus { focus_ms } else { 0 });

    Ok(TaskTimeHistory {
        task_id: task_id.to_string(),
        estimated_duration_ms,
        stopwatch_ms,
        manual_ms,
        focus_ms,
        total_ms,
        entries,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::models::time_tracking::StartStopwatchInput;
    use crate::services::task_service;

    #[test]
    fn validates_durations_estimates_and_notes() {
        assert!(validate_duration_ms(0).is_err());
        assert!(validate_duration_ms(-1000).is_err());
        assert!(validate_duration_ms(MAX_DURATION_MS + 1).is_err());
        assert_eq!(validate_duration_ms(60_000).expect("ok"), 60_000);

        assert!(validate_estimate_ms(30_000).is_err());
        assert_eq!(validate_estimate_ms(900_000).expect("15m"), 900_000);

        assert_eq!(
            validate_notes(Some("  hello  ".into())).expect("trim"),
            Some("hello".into())
        );
        assert_eq!(validate_notes(Some("   ".into())).expect("empty"), None);
        assert!(validate_notes(Some("x".repeat(501))).is_err());
    }

    #[test]
    fn stopwatch_lifecycle_switch_and_no_lost_time() {
        let db = Database::open_in_memory().expect("db");
        let engine = TimeTrackingEngine::new();
        let t1 = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Alpha".into(),
                ..Default::default()
            },
        )
        .expect("t1");
        let t2 = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Beta".into(),
                ..Default::default()
            },
        )
        .expect("t2");

        let s1 = engine
            .start_stopwatch(
                &db,
                StartStopwatchInput {
                    task_id: t1.id.clone(),
                },
            )
            .expect("start");
        assert_eq!(s1.status, "running");

        let p = engine.pause_stopwatch(&db).expect("pause");
        assert_eq!(p.status, "paused");

        let r = engine.resume_stopwatch(&db).expect("resume");
        assert_eq!(r.status, "running");

        // Switching to t2 atomically saves t1 as completed!
        let s2 = engine
            .start_stopwatch(
                &db,
                StartStopwatchInput {
                    task_id: t2.id.clone(),
                },
            )
            .expect("switch");
        assert_eq!(s2.task_id.as_deref(), Some(t2.id.as_str()));

        let stopped = engine.stop_stopwatch(&db).expect("stop");
        assert_eq!(stopped.status, "idle");

        let all = list_all_time_entries(&db, None).expect("all");
        assert_eq!(all.len(), 2);
        assert!(all.iter().all(|e| e.status == TimeEntryStatus::Completed));
    }

    #[test]
    fn db_enforces_single_active_stopwatch() {
        let db = Database::open_in_memory().expect("db");
        let now = now_unix_millis().expect("now");
        let conn = db.lock().expect("lock");
        conn.execute(
            "INSERT INTO time_entries VALUES ('e1', NULL, 'A', 'stopwatch', ?1, NULL, 0, 0, 'running', NULL, ?1, ?1, ?1)",
            params![now],
        ).expect("first");
        let dup = conn.execute(
            "INSERT INTO time_entries VALUES ('e2', NULL, 'B', 'stopwatch', ?1, NULL, 0, 0, 'paused', NULL, ?1, ?1, ?1)",
            params![now],
        );
        assert!(dup.is_err());
    }

    #[test]
    fn aggregates_stopwatch_manual_and_focus_without_double_counting_or_breaks() {
        let db = Database::open_in_memory().expect("db");
        let t = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Ship feature".into(),
                ..Default::default()
            },
        )
        .expect("task");
        let now = now_unix_millis().expect("now");

        // 10m manual
        add_manual_time_entry(
            &db,
            AddManualTimeInput {
                task_id: t.id.clone(),
                duration_ms: 600_000,
                started_at: Some(now - 600_000),
                notes: Some("Initial research".into()),
            },
        )
        .expect("manual");

        {
            let conn = db.lock().expect("lock");
            // 15m completed stopwatch
            conn.execute(
                "INSERT INTO time_entries VALUES ('sw1', ?1, 'Ship feature', 'stopwatch', ?2, ?3, 900000, 120000, 'completed', NULL, ?3, ?2, ?3)",
                params![t.id, now - 2_000_000, now - 1_100_000],
            ).expect("sw1");
            // 25m completed focus session (included!)
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('f1', ?1, 'Ship feature', 'focus', 1500000, 1500000, 60000, 1, 'completed', ?2, ?3, ?3, ?3)",
                params![t.id, now - 5_000_000, now - 3_500_000],
            ).expect("f1");
            // 5m partial cancelled focus session (genuinely elapsed -> included!)
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('f2', ?1, 'Ship feature', 'focus', 1500000, 300000, 0, 2, 'cancelled', ?2, ?3, ?3, ?3)",
                params![t.id, now - 6_000_000, now - 5_700_000],
            ).expect("f2");
            // 5m short break (EXCLUDED!)
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('b1', ?1, 'Ship feature', 'shortBreak', 300000, 300000, 0, 1, 'completed', ?2, ?3, ?3, ?3)",
                params![t.id, now - 3_500_000, now - 3_200_000],
            ).expect("b1");
        }

        let hist = get_task_time_history(&db, &t.id).expect("hist");
        assert_eq!(hist.manual_ms, 600_000);
        assert_eq!(hist.stopwatch_ms, 900_000);
        assert_eq!(hist.focus_ms, 1_800_000);
        assert_eq!(hist.total_ms, 3_300_000);
        assert_eq!(hist.entries.len(), 4);
        assert_eq!(
            hist.entries
                .iter()
                .filter(|e| e.source == "focus" && !e.editable)
                .count(),
            2
        );

        // Estimate set & clear
        assert_eq!(
            set_task_estimate(&db, &t.id, Some(3_600_000)).expect("est"),
            Some(3_600_000)
        );
        assert_eq!(
            get_task_time_history(&db, &t.id)
                .expect("h2")
                .estimated_duration_ms,
            Some(3_600_000)
        );
        assert_eq!(set_task_estimate(&db, &t.id, None).expect("clear"), None);
    }

    #[test]
    fn edit_delete_and_task_deletion_preserve_history() {
        let db = Database::open_in_memory().expect("db");
        let t = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Audit".into(),
                ..Default::default()
            },
        )
        .expect("task");
        let entry = add_manual_time_entry(
            &db,
            AddManualTimeInput {
                task_id: t.id.clone(),
                duration_ms: 1_200_000,
                started_at: None,
                notes: Some("Old".into()),
            },
        )
        .expect("add");
        let edited = update_time_entry(
            &db,
            UpdateTimeEntryInput {
                id: entry.id.clone(),
                duration_ms: Some(1_800_000),
                started_at: None,
                notes: Some("New".into()),
                clear_notes: None,
            },
        )
        .expect("edit");
        assert_eq!(edited.duration_ms, 1_800_000);
        assert_eq!(edited.notes.as_deref(), Some("New"));

        // Deleting task sets task_id NULL while preserving snapshot & entry.
        task_service::delete_task(&db, &t.id).expect("del task");
        let all = list_all_time_entries(&db, None).expect("all");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].task_id, None);
        assert_eq!(all[0].task_title_snapshot.as_deref(), Some("Audit"));

        delete_time_entry(&db, &entry.id).expect("del entry");
        assert!(list_all_time_entries(&db, None).expect("empty").is_empty());
    }

    #[test]
    fn recovers_running_stopwatch_safely_with_backward_clock_clamp_and_gap_cap() {
        let db = Database::open_in_memory().expect("db");
        let engine = TimeTrackingEngine::new();
        let now = now_unix_millis().expect("now");
        {
            let conn = db.lock().expect("lock");
            // Timestamp far in the future (simulated backward clock shift)
            conn.execute(
                "INSERT INTO time_entries VALUES ('future', NULL, 'Jump', 'stopwatch', ?1, NULL, 120000, 0, 'running', NULL, ?1, ?1, ?1)",
                params![now + 600_000],
            ).expect("insert");
        }
        let rec = engine.recover_on_startup(&db).expect("recover");
        // Backward clock shift must recover safely as paused without crediting unverified time.
        assert_eq!(rec.status, "paused");
        assert_eq!(rec.elapsed_ms, 120_000);
        assert!(rec.uncertain_gap_ms.is_some());
    }

    #[test]
    fn rejects_future_and_overlapping_manual_time_entries_and_restores_deleted() {
        let db = Database::open_in_memory().expect("db");
        let t = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Overlap test".into(),
                ..Default::default()
            },
        )
        .expect("task");
        let now = now_unix_millis().expect("now");

        // Future entry rejected
        let fut = add_manual_time_entry(
            &db,
            AddManualTimeInput {
                task_id: t.id.clone(),
                duration_ms: 600_000,
                started_at: Some(now + 3_600_000),
                notes: None,
            },
        );
        assert!(fut.is_err());

        // Valid entry: [now - 1h, now - 30m]
        let e1 = add_manual_time_entry(
            &db,
            AddManualTimeInput {
                task_id: t.id.clone(),
                duration_ms: 1_800_000,
                started_at: Some(now - 3_600_000),
                notes: Some("First block".into()),
            },
        )
        .expect("e1");

        // Overlapping entry rejected
        let ov = add_manual_time_entry(
            &db,
            AddManualTimeInput {
                task_id: t.id.clone(),
                duration_ms: 1_200_000,
                started_at: Some(now - 2_700_000),
                notes: None,
            },
        );
        assert!(ov.is_err());

        // Delete & restore preserves exact record
        let deleted = delete_time_entry(&db, &e1.id).expect("delete");
        assert!(list_all_time_entries(&db, None).expect("empty").is_empty());
        restore_time_entry(&db, deleted).expect("restore");
        assert_eq!(list_all_time_entries(&db, None).expect("restored").len(), 1);
    }

    #[test]
    fn benchmarks_500_tasks_with_time_entries() {
        let db = Database::open_in_memory().expect("db");
        let now = now_unix_millis().expect("now");
        {
            let mut conn = db.lock().expect("lock");
            let tx = conn.transaction().expect("tx");
            for i in 0..500 {
                let tid = format!("bench-{i}");
                tx.execute(
                    "INSERT INTO tasks (id, list_id, title, completed, priority, position, created_at, updated_at) VALUES (?1, 'default', 'Task', 0, 'none', ?2, ?3, ?3)",
                    params![tid, i, now],
                ).expect("task");
                for j in 0..4 {
                    let eid = format!("be-{i}-{j}");
                    tx.execute(
                        "INSERT INTO time_entries VALUES (?1, ?2, 'Task', 'stopwatch', ?3, ?4, 300000, 0, 'completed', NULL, ?4, ?3, ?4)",
                        params![eid, tid, now - 300_000, now],
                    ).expect("entry");
                }
            }
            tx.commit().expect("commit");
        }
        let started = Instant::now();
        let totals = list_task_time_totals(&db).expect("totals");
        let elapsed_ms = started.elapsed().as_millis();
        assert_eq!(totals.len(), 500);
        assert!(totals.iter().all(|t| t.total_ms == 1_200_000));
        let total_ms = elapsed_ms;
        assert!(elapsed_ms < 500, "aggregation too slow: {total_ms}ms");
    }

    #[test]
    fn checkpoint_preserves_45m_work_excludes_offline_gap_and_never_revives_stopped() {
        let db = Database::open_in_memory().expect("db");
        let engine = TimeTrackingEngine::new();
        let now = now_unix_millis().expect("now");
        let start = now - 4 * 3_600_000; // 4 hours ago
        let last_checkpoint = now - 3 * 3_600_000 - 15 * 60_000; // 45m after start, 3h15m ago

        {
            let conn = db.lock().expect("lock");
            // Scenario A: Tracked 45m (checkpointed), then crashed & reopened 3h15m later.
            conn.execute(
                "INSERT INTO time_entries VALUES ('chk-45', NULL, 'Long task', 'stopwatch', ?1, NULL, 2700000, 0, 'running', NULL, ?2, ?1, ?2)",
                params![start, last_checkpoint],
            )
            .expect("insert");
        }

        let rec = engine.recover_on_startup(&db).expect("recover");
        assert_eq!(rec.status, "paused");
        assert_eq!(rec.elapsed_ms, 2_700_000); // exact 45m preserved!
        assert!(rec.uncertain_gap_ms.expect("gap") >= 3 * 3_600_000);

        // Checkpoint must NEVER revive a stopped/completed session.
        let stopped = engine.stop_stopwatch(&db).expect("stop");
        assert_eq!(stopped.status, "idle");
        assert!(!engine
            .checkpoint_running(&db, now)
            .expect("checkpoint after stop"));
        let all = list_all_time_entries(&db, None).expect("all");
        assert_eq!(all[0].status, TimeEntryStatus::Completed);
        assert_eq!(all[0].duration_ms, 2_700_000);
    }

    #[test]
    fn short_offline_gap_does_not_auto_credit_unverified_time() {
        let db = Database::open_in_memory().expect("db");
        let engine = TimeTrackingEngine::new();
        let now = now_unix_millis().expect("now");
        let short_gap = 45_000; // 45s offline gap (< 2m)
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO time_entries VALUES ('short-gap', NULL, 'Short task', 'stopwatch', ?1, NULL, 300000, 0, 'running', NULL, ?2, ?1, ?2)",
                params![now - 345_000, now - short_gap],
            )
            .expect("insert");
        }
        let rec = engine.recover_on_startup(&db).expect("recover");
        assert_eq!(rec.status, "paused");
        assert_eq!(rec.elapsed_ms, 300_000); // exact confirmed 5m preserved, 45s NOT added
        assert!(rec.uncertain_gap_ms.expect("gap") >= short_gap);
    }

    #[test]
    fn paused_session_preserves_30m_across_restart_and_never_credits_offline_time() {
        let db = Database::open_in_memory().expect("db");
        let engine = TimeTrackingEngine::new();
        let now = now_unix_millis().expect("now");
        let earlier = now - 5 * 3_600_000;
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO time_entries VALUES ('p-30', NULL, 'Paused task', 'stopwatch', ?1, NULL, 1800000, 60000, 'paused', NULL, ?1, ?1, ?1)",
                params![earlier],
            )
            .expect("insert");
        }
        let rec = engine.recover_on_startup(&db).expect("recover");
        assert_eq!(rec.status, "paused");
        assert_eq!(rec.elapsed_ms, 1_800_000); // exact 30m preserved!
        assert_eq!(rec.uncertain_gap_ms, None);
    }

    #[test]
    fn checkpoint_worker_activates_only_while_stopwatch_is_running() {
        let db = Database::open_in_memory().expect("db");
        let task = crate::services::task_service::create_task(
            &db,
            crate::models::task::CreateTaskInput {
                id: None,
                list_id: None,
                title: "Focus work".into(),
                priority: None,
                due_date: None,
                reminder_at: None,
                recurrence_rule: None,
                tag_ids: None,
                tag_names: None,
            },
        )
        .expect("task");
        let engine = TimeTrackingEngine::new();
        assert!(!engine.is_checkpoint_active());

        engine
            .start_stopwatch(
                &db,
                crate::models::time_tracking::StartStopwatchInput { task_id: task.id },
            )
            .expect("start");
        assert!(engine.is_checkpoint_active());

        engine.pause_stopwatch(&db).expect("pause");
        assert!(!engine.is_checkpoint_active());

        engine.resume_stopwatch(&db).expect("resume");
        assert!(engine.is_checkpoint_active());

        engine.stop_stopwatch(&db).expect("stop");
        assert!(!engine.is_checkpoint_active());
    }
}
