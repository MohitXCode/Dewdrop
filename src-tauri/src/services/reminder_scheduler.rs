use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::{Local, Timelike};
use rusqlite::params;
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{AppPreferences, MissedReminderBehavior};
use crate::services::preferences_service;

const MISSED_GRACE_MS: i64 = 120_000;
const MAX_WAIT_MS: u64 = 60_000;
const MAX_DISPATCH_ATTEMPTS: u32 = 3;
const RETRY_BACKOFF_MS: u64 = 150;
const MAX_CYCLE_FAILURES: u32 = 3;

#[derive(Debug, Clone)]
pub struct PendingReminder {
    pub id: String,
    pub title: String,
    pub reminder_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DueNotification {
    pub id: String,
    pub reminder_at: i64,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EvaluationPlan {
    pub to_notify: Vec<DueNotification>,
    pub to_mark_silent: Vec<(String, i64)>,
    pub next_wait_ms: Option<u64>,
}

#[derive(Clone)]
pub struct ReminderScheduler {
    signal: Arc<(Mutex<bool>, Condvar)>,
}

impl Default for ReminderScheduler {
    fn default() -> Self {
        Self::new()
    }
}

impl ReminderScheduler {
    pub fn new() -> Self {
        Self {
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

    pub fn start(&self, app: AppHandle, db_path: std::path::PathBuf) -> AppResult<()> {
        let signal = Arc::clone(&self.signal);
        std::thread::Builder::new()
            .name("dewdrop-reminder-scheduler".into())
            .spawn(move || {
                let db = match Database::open(&db_path) {
                    Ok(db) => db,
                    Err(err) => {
                        eprintln!("Dewdrop reminder scheduler failed to open database: {err}");
                        return;
                    }
                };
                let mut cycle_failures: HashMap<(String, i64), u32> = HashMap::new();
                loop {
                    let wait_ms = process_pending_reminders(&app, &db, &mut cycle_failures);
                    let (lock, cvar) = &*signal;
                    let Ok(mut dirty) = lock.lock() else {
                        std::thread::sleep(Duration::from_secs(30));
                        continue;
                    };
                    if *dirty {
                        *dirty = false;
                        continue;
                    }
                    match wait_ms {
                        Some(ms) => {
                            let duration = Duration::from_millis(ms.max(250));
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
            .map_err(|err| AppError::Window(format!("Failed to start reminder scheduler: {err}")))
    }
}

fn parse_hhmm_minutes(raw: &str) -> Option<u32> {
    let (h, m) = raw.split_once(':')?;
    let hh: u32 = h.parse().ok()?;
    let mm: u32 = m.parse().ok()?;
    if hh < 24 && mm < 60 {
        Some(hh * 60 + mm)
    } else {
        None
    }
}

pub fn is_in_quiet_hours(local_minutes: u32, start_hhmm: &str, end_hhmm: &str) -> bool {
    let (Some(start), Some(end)) = (parse_hhmm_minutes(start_hhmm), parse_hhmm_minutes(end_hhmm))
    else {
        return false;
    };
    if start == end {
        return false;
    }
    if start < end {
        local_minutes >= start && local_minutes < end
    } else {
        local_minutes >= start || local_minutes < end
    }
}

pub fn load_privacy_safe_preferences(db: &Database) -> AppPreferences {
    preferences_service::get_preferences(db).unwrap_or_else(|err| {
        eprintln!(
            "Dewdrop reminder scheduler: failed to load preferences ({err}); using privacy-safe defaults"
        );
        AppPreferences {
            show_task_title_in_notifications: false,
            ..AppPreferences::default()
        }
    })
}

pub fn evaluate_due_reminders(
    now_ms: i64,
    local_minutes: u32,
    pending: &[PendingReminder],
    prefs: &AppPreferences,
) -> EvaluationPlan {
    if !prefs.reminders_enabled || pending.is_empty() {
        return EvaluationPlan {
            to_notify: Vec::new(),
            to_mark_silent: Vec::new(),
            next_wait_ms: None,
        };
    }

    let in_quiet = prefs.quiet_hours_enabled
        && is_in_quiet_hours(
            local_minutes,
            &prefs.quiet_hours_start,
            &prefs.quiet_hours_end,
        );

    let mut to_notify = Vec::new();
    let mut to_mark_silent = Vec::new();
    let mut next_future_at: Option<i64> = None;

    for item in pending {
        if item.reminder_at > now_ms {
            next_future_at = Some(match next_future_at {
                Some(existing) => existing.min(item.reminder_at),
                None => item.reminder_at,
            });
            continue;
        }

        let is_missed = now_ms - item.reminder_at > MISSED_GRACE_MS;
        if is_missed && prefs.missed_reminder_behavior == MissedReminderBehavior::Skip {
            to_mark_silent.push((item.id.clone(), item.reminder_at));
            continue;
        }

        if in_quiet {
            continue;
        }

        let body = if prefs.show_task_title_in_notifications {
            item.title.clone()
        } else {
            "You have a scheduled task reminder.".to_string()
        };
        to_notify.push(DueNotification {
            id: item.id.clone(),
            reminder_at: item.reminder_at,
            body,
        });
    }

    let next_wait_ms = if in_quiet && pending.iter().any(|p| p.reminder_at <= now_ms) {
        Some(MAX_WAIT_MS)
    } else {
        next_future_at.map(|at| ((at - now_ms).max(0) as u64).min(MAX_WAIT_MS))
    };

    EvaluationPlan {
        to_notify,
        to_mark_silent,
        next_wait_ms,
    }
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn is_reminder_still_valid(db: &Database, id: &str, expected_reminder_at: i64) -> bool {
    let Ok(conn) = db.lock() else {
        return false;
    };
    conn.query_row(
        "
        SELECT EXISTS(
            SELECT 1 FROM tasks
            WHERE id = ?1
              AND reminder_at = ?2
              AND completed = 0
              AND reminder_fired_at IS NULL
        )
        ",
        params![id, expected_reminder_at],
        |row| row.get::<_, bool>(0),
    )
    .unwrap_or(false)
}

fn mark_reminder_fired_conditional(
    db: &Database,
    id: &str,
    expected_reminder_at: i64,
    fired_at: i64,
) -> bool {
    let Ok(conn) = db.lock() else {
        return false;
    };
    conn.execute(
        "
        UPDATE tasks
        SET reminder_fired_at = ?1
        WHERE id = ?2
          AND reminder_at = ?3
          AND completed = 0
          AND reminder_fired_at IS NULL
        ",
        params![fired_at, id, expected_reminder_at],
    )
    .map(|rows| rows == 1)
    .unwrap_or(false)
}

pub fn dispatch_with_retry<F>(
    max_attempts: u32,
    backoff: Duration,
    mut attempt_fn: F,
) -> Result<(), String>
where
    F: FnMut() -> Result<(), String>,
{
    let attempts = max_attempts.max(1);
    let mut last_err = String::new();
    for attempt in 0..attempts {
        match attempt_fn() {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = err;
                if attempt + 1 < attempts && !backoff.is_zero() {
                    std::thread::sleep(backoff);
                }
            }
        }
    }
    Err(last_err)
}

fn dispatch_single_notification<F>(
    db: &Database,
    item: &DueNotification,
    now_ms: i64,
    send_fn: F,
) -> Result<bool, String>
where
    F: FnMut() -> Result<(), String>,
{
    // Revalidate right before OS submission without holding DB lock during OS call.
    if !is_reminder_still_valid(db, &item.id, item.reminder_at) {
        return Ok(false);
    }

    dispatch_with_retry(
        MAX_DISPATCH_ATTEMPTS,
        Duration::from_millis(RETRY_BACKOFF_MS),
        send_fn,
    )?;

    // Conditional update ensures stale reminders (rescheduled/completed/deleted mid-dispatch)
    // are not marked as fired.
    Ok(mark_reminder_fired_conditional(
        db,
        &item.id,
        item.reminder_at,
        now_ms,
    ))
}

fn process_pending_reminders(
    app: &AppHandle,
    db: &Database,
    cycle_failures: &mut HashMap<(String, i64), u32>,
) -> Option<u64> {
    let prefs = load_privacy_safe_preferences(db);
    if !prefs.reminders_enabled {
        return None;
    }

    let pending = {
        let Ok(conn) = db.lock() else {
            return Some(MAX_WAIT_MS);
        };
        let Ok(mut stmt) = conn.prepare(
            "
            SELECT id, title, reminder_at
            FROM tasks
            WHERE reminder_at IS NOT NULL
              AND reminder_fired_at IS NULL
              AND completed = 0
            ORDER BY reminder_at ASC
            ",
        ) else {
            return Some(MAX_WAIT_MS);
        };
        let rows = stmt
            .query_map([], |row| {
                Ok(PendingReminder {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    reminder_at: row.get(2)?,
                })
            })
            .ok();
        match rows {
            Some(iter) => iter.filter_map(Result::ok).collect::<Vec<_>>(),
            None => Vec::new(),
        }
    };

    let now_ms = now_millis();
    let now_local = Local::now();
    let local_minutes = now_local.hour() * 60 + now_local.minute();
    let plan = evaluate_due_reminders(now_ms, local_minutes, &pending, &prefs);

    for (id, expected_at) in &plan.to_mark_silent {
        let _ = mark_reminder_fired_conditional(db, id, *expected_at, now_ms);
    }

    for item in &plan.to_notify {
        let key = (item.id.clone(), item.reminder_at);
        if cycle_failures.get(&key).copied().unwrap_or(0) >= MAX_CYCLE_FAILURES {
            continue;
        }
        match dispatch_single_notification(db, item, now_ms, || {
            show_native_notification(
                app,
                "Dewdrop Reminder",
                &item.body,
                prefs.reminder_sound_enabled,
            )
        }) {
            Ok(_) => {
                cycle_failures.remove(&key);
            }
            Err(err) => {
                let count = cycle_failures.entry(key).or_insert(0);
                *count += 1;
                eprintln!(
                    "Dewdrop reminder dispatch failed for task {} (attempt {}/{}): {}",
                    item.id, *count, MAX_CYCLE_FAILURES, err
                );
            }
        }
    }

    plan.next_wait_ms
}

/// Submits a notification request to the operating system's notification API.
/// Note: `Ok(())` indicates successful submission to the OS notification daemon,
/// not guaranteed visual delivery (which remains subject to Windows Focus Assist / user settings).
pub fn show_native_notification(
    app: &AppHandle,
    title: &str,
    body: &str,
    sound_enabled: bool,
) -> Result<(), String> {
    let mut builder = app.notification().builder().title(title).body(body);
    if sound_enabled {
        builder = builder.sound("Default");
    }
    builder
        .show()
        .map_err(|err| format!("OS notification submission failed: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::{CreateTaskInput, UpdateTaskInput};
    use crate::services::task_service;

    fn sample_pending(id: &str, title: &str, at: i64) -> PendingReminder {
        PendingReminder {
            id: id.into(),
            title: title.into(),
            reminder_at: at,
        }
    }

    #[test]
    fn schedules_and_fires_due_reminders_without_duplicates() {
        let prefs = AppPreferences::default();
        let pending = vec![
            sample_pending("t1", "Pay rent", 1_000_000),
            sample_pending("t2", "Call mom", 1_050_000),
        ];

        let plan = evaluate_due_reminders(1_005_000, 10 * 60, &pending, &prefs);
        assert_eq!(
            plan.to_notify,
            vec![DueNotification {
                id: "t1".into(),
                reminder_at: 1_000_000,
                body: "Pay rent".into()
            }]
        );
        assert!(plan.to_mark_silent.is_empty());
        assert_eq!(plan.next_wait_ms, Some(45_000));
    }

    #[test]
    fn handles_missed_reminders_and_sleep_resume_gracefully() {
        let mut prefs = AppPreferences {
            missed_reminder_behavior: MissedReminderBehavior::Skip,
            ..Default::default()
        };
        let pending = vec![sample_pending("t1", "Missed meeting", 1_000_000)];
        let plan_skip = evaluate_due_reminders(1_300_000, 11 * 60, &pending, &prefs);
        assert!(plan_skip.to_notify.is_empty());
        assert_eq!(plan_skip.to_mark_silent, vec![("t1".into(), 1_000_000)]);

        prefs.missed_reminder_behavior = MissedReminderBehavior::NotifyOnce;
        let plan_notify = evaluate_due_reminders(1_300_000, 11 * 60, &pending, &prefs);
        assert_eq!(
            plan_notify.to_notify,
            vec![DueNotification {
                id: "t1".into(),
                reminder_at: 1_000_000,
                body: "Missed meeting".into()
            }]
        );
    }

    #[test]
    fn respects_quiet_hours_and_privacy_mode() {
        let mut prefs = AppPreferences {
            quiet_hours_enabled: true,
            quiet_hours_start: "22:00".into(),
            quiet_hours_end: "08:00".into(),
            show_task_title_in_notifications: false,
            ..Default::default()
        };
        let pending = vec![sample_pending("t1", "Secret task", 1_000_000)];

        let quiet_plan = evaluate_due_reminders(1_005_000, 23 * 60 + 30, &pending, &prefs);
        assert!(quiet_plan.to_notify.is_empty());
        assert_eq!(quiet_plan.next_wait_ms, Some(MAX_WAIT_MS));

        prefs.quiet_hours_enabled = true;
        let awake_plan = evaluate_due_reminders(1_005_000, 8 * 60 + 5, &pending, &prefs);
        assert_eq!(
            awake_plan.to_notify,
            vec![DueNotification {
                id: "t1".into(),
                reminder_at: 1_000_000,
                body: "You have a scheduled task reminder.".into()
            }]
        );
    }

    #[test]
    fn failed_dispatch_does_not_mark_fired_and_bounded_retry_recovers() {
        let db = Database::open_in_memory().expect("db");
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Retry me".into(),
                reminder_at: Some(1_000),
                ..Default::default()
            },
        )
        .expect("create");
        let due = DueNotification {
            id: task.id.clone(),
            reminder_at: 1_000,
            body: "Retry me".into(),
        };

        // Persistent failure leaves reminder_fired_at NULL so it is not lost.
        let mut calls = 0u32;
        let err = dispatch_single_notification(&db, &due, 2_000, || {
            calls += 1;
            Err("transient OS error".into())
        })
        .expect_err("should fail after retries");
        assert!(err.contains("transient OS error"));
        assert_eq!(calls, MAX_DISPATCH_ATTEMPTS);
        let tasks = task_service::list_tasks(&db).expect("list");
        assert_eq!(tasks[0].reminder_fired_at, None);

        // Transient failure on first attempt recovers on second attempt and marks fired.
        let mut attempt = 0u32;
        let marked = dispatch_single_notification(&db, &due, 2_500, || {
            attempt += 1;
            if attempt == 1 {
                Err("busy".into())
            } else {
                Ok(())
            }
        })
        .expect("should recover");
        assert!(marked);
        let tasks_after = task_service::list_tasks(&db).expect("list after");
        assert_eq!(tasks_after[0].reminder_fired_at, Some(2_500));
    }

    #[test]
    fn stale_rescheduled_or_completed_task_is_rejected_before_and_after_dispatch() {
        let db = Database::open_in_memory().expect("db");
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Reschedule race".into(),
                reminder_at: Some(1_000),
                ..Default::default()
            },
        )
        .expect("create");

        // Reschedule task before dispatch -> stale timestamp 1_000 must be skipped.
        task_service::update_task(
            &db,
            UpdateTaskInput {
                id: task.id.clone(),
                reminder_at: Some(5_000),
                ..Default::default()
            },
        )
        .expect("reschedule");

        let stale_due = DueNotification {
            id: task.id.clone(),
            reminder_at: 1_000,
            body: "Reschedule race".into(),
        };
        let mut dispatched = false;
        let marked = dispatch_single_notification(&db, &stale_due, 2_000, || {
            dispatched = true;
            Ok(())
        })
        .expect("stale check ok");
        assert!(!dispatched);
        assert!(!marked);

        // Simulate completion happening mid-dispatch: conditional update must return false.
        let current_due = DueNotification {
            id: task.id.clone(),
            reminder_at: 5_000,
            body: "Reschedule race".into(),
        };
        let marked_mid_race = dispatch_single_notification(&db, &current_due, 6_000, || {
            task_service::update_task(
                &db,
                UpdateTaskInput {
                    id: task.id.clone(),
                    completed: Some(true),
                    ..Default::default()
                },
            )
            .expect("complete mid-dispatch");
            Ok(())
        })
        .expect("race handled");
        assert!(!marked_mid_race);
    }

    #[test]
    fn privacy_safe_fallback_hides_task_title_when_preferences_corrupt() {
        let db = Database::open_in_memory().expect("db");
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value, updated_at) VALUES ('app_preferences', '{broken json', 1)",
                [],
            )
            .expect("corrupt prefs");
        }
        let prefs = load_privacy_safe_preferences(&db);
        assert!(!prefs.show_task_title_in_notifications);
    }

    #[test]
    fn fires_multiple_reminders_sharing_exact_timestamp_without_dropping_any() {
        let db = Database::open_in_memory().expect("db");
        let t1 = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "First simultaneous reminder".into(),
                reminder_at: Some(2_000),
                ..Default::default()
            },
        )
        .expect("create t1");
        let t2 = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Second simultaneous reminder".into(),
                reminder_at: Some(2_000),
                ..Default::default()
            },
        )
        .expect("create t2");

        let prefs = AppPreferences::default();
        let pending = vec![
            sample_pending(&t1.id, &t1.title, 2_000),
            sample_pending(&t2.id, &t2.title, 2_000),
        ];
        let plan = evaluate_due_reminders(2_500, 12 * 60, &pending, &prefs);
        assert_eq!(plan.to_notify.len(), 2);

        let mut fired_ids = Vec::new();
        for due in &plan.to_notify {
            let marked = dispatch_single_notification(&db, due, 2_500, || {
                fired_ids.push(due.id.clone());
                Ok(())
            })
            .expect("dispatch");
            assert!(marked);
        }
        assert_eq!(fired_ids, vec![t1.id.clone(), t2.id.clone()]);

        let tasks = task_service::list_tasks(&db).expect("list");
        assert!(tasks.iter().all(|t| t.reminder_fired_at == Some(2_500)));
    }

    #[test]
    fn handles_midnight_quiet_hours_and_disabled_reminders() {
        let prefs = AppPreferences {
            quiet_hours_enabled: true,
            quiet_hours_start: "22:00".into(),
            quiet_hours_end: "08:00".into(),
            ..Default::default()
        };
        let pending = vec![sample_pending("t1", "Late night task", 1_000_000)];

        // 23:59 -> quiet
        assert!(
            evaluate_due_reminders(1_005_000, 23 * 60 + 59, &pending, &prefs)
                .to_notify
                .is_empty()
        );
        // 00:00 (midnight boundary) -> quiet
        assert!(evaluate_due_reminders(1_005_000, 0, &pending, &prefs)
            .to_notify
            .is_empty());
        // 07:59 -> quiet
        assert!(
            evaluate_due_reminders(1_005_000, 7 * 60 + 59, &pending, &prefs)
                .to_notify
                .is_empty()
        );
        // 08:00 (end boundary) -> awake, fires
        assert_eq!(
            evaluate_due_reminders(1_005_000, 8 * 60, &pending, &prefs)
                .to_notify
                .len(),
            1
        );

        let disabled = AppPreferences {
            reminders_enabled: false,
            ..Default::default()
        };
        let disabled_plan = evaluate_due_reminders(1_005_000, 12 * 60, &pending, &disabled);
        assert!(disabled_plan.to_notify.is_empty());
        assert_eq!(disabled_plan.next_wait_ms, None);
    }

    #[test]
    fn deleted_task_mid_dispatch_is_not_marked_fired() {
        let db = Database::open_in_memory().expect("db");
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Delete mid-dispatch".into(),
                reminder_at: Some(5_000),
                ..Default::default()
            },
        )
        .expect("create");

        let due = DueNotification {
            id: task.id.clone(),
            reminder_at: 5_000,
            body: task.title.clone(),
        };
        let marked = dispatch_single_notification(&db, &due, 5_500, || {
            task_service::delete_task(&db, &task.id).expect("delete mid-dispatch");
            Ok(())
        })
        .expect("should handle delete cleanly");
        assert!(!marked);
    }
}
