use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::{Local, Timelike};
use rusqlite::params;
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::database::Database;
use crate::models::preferences::{AppPreferences, MissedReminderBehavior};
use crate::services::preferences_service;

const MISSED_GRACE_MS: i64 = 120_000;
const MAX_WAIT_MS: u64 = 60_000;

#[derive(Debug, Clone)]
pub struct PendingReminder {
    pub id: String,
    pub title: String,
    pub reminder_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EvaluationPlan {
    pub to_notify: Vec<(String, String)>,
    pub to_mark_silent: Vec<String>,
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

    pub fn start(&self, app: AppHandle, db_path: std::path::PathBuf) {
        let signal = Arc::clone(&self.signal);
        std::thread::Builder::new()
            .name("dewdrop-reminder-scheduler".into())
            .spawn(move || {
                let Ok(db) = Database::open(&db_path) else {
                    return;
                };
                loop {
                    let wait_ms = process_pending_reminders(&app, &db);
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
            .ok();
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
            to_mark_silent.push(item.id.clone());
            continue;
        }

        if in_quiet {
            // Defer firing until quiet hours end; wake periodically to check.
            continue;
        }

        let body = if prefs.show_task_title_in_notifications {
            item.title.clone()
        } else {
            "You have a scheduled task reminder.".to_string()
        };
        to_notify.push((item.id.clone(), body));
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

fn process_pending_reminders(app: &AppHandle, db: &Database) -> Option<u64> {
    let prefs = preferences_service::get_preferences(db).unwrap_or_default();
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

    if !plan.to_mark_silent.is_empty() || !plan.to_notify.is_empty() {
        if let Ok(conn) = db.lock() {
            for id in &plan.to_mark_silent {
                let _ = conn.execute(
                    "UPDATE tasks SET reminder_fired_at = ?1 WHERE id = ?2 AND reminder_fired_at IS NULL",
                    params![now_ms, id],
                );
            }
            for (id, body) in &plan.to_notify {
                let updated = conn
                    .execute(
                        "UPDATE tasks SET reminder_fired_at = ?1 WHERE id = ?2 AND reminder_fired_at IS NULL",
                        params![now_ms, id],
                    )
                    .unwrap_or(0);
                if updated == 1 {
                    show_native_notification(
                        app,
                        "Dewdrop Reminder",
                        body,
                        prefs.reminder_sound_enabled,
                    );
                }
            }
        }
    }

    plan.next_wait_ms
}

pub fn show_native_notification(app: &AppHandle, title: &str, body: &str, sound_enabled: bool) {
    let mut builder = app.notification().builder().title(title).body(body);
    if sound_enabled {
        builder = builder.sound("Default");
    }
    let _ = builder.show();
}

#[cfg(test)]
mod tests {
    use super::*;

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
        assert_eq!(plan.to_notify, vec![("t1".into(), "Pay rent".into())]);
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
        // 5 minutes later (beyond MISSED_GRACE_MS)
        let plan_skip = evaluate_due_reminders(1_300_000, 11 * 60, &pending, &prefs);
        assert!(plan_skip.to_notify.is_empty());
        assert_eq!(plan_skip.to_mark_silent, vec!["t1".to_string()]);

        prefs.missed_reminder_behavior = MissedReminderBehavior::NotifyOnce;
        let plan_notify = evaluate_due_reminders(1_300_000, 11 * 60, &pending, &prefs);
        assert_eq!(
            plan_notify.to_notify,
            vec![("t1".into(), "Missed meeting".into())]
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

        // 23:30 -> quiet hours active
        let quiet_plan = evaluate_due_reminders(1_005_000, 23 * 60 + 30, &pending, &prefs);
        assert!(quiet_plan.to_notify.is_empty());
        assert_eq!(quiet_plan.next_wait_ms, Some(MAX_WAIT_MS));

        // 08:05 -> quiet hours ended, privacy mode hides title
        prefs.quiet_hours_enabled = true;
        let awake_plan = evaluate_due_reminders(1_005_000, 8 * 60 + 5, &pending, &prefs);
        assert_eq!(
            awake_plan.to_notify,
            vec![("t1".into(), "You have a scheduled task reminder.".into())]
        );
    }
}
