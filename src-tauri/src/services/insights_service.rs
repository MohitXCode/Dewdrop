use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{DateTime, Datelike, FixedOffset, Local, NaiveDate, TimeZone, Timelike, Utc};
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::insights::{
    BreakdownItem, EstimateAccuracySummary, EstimateTaskItem, FocusHourBucket, HeatmapDay,
    InsightsOverview, InsightsQuery, InsightsReport, TaskCompletionEvent, TimeBucket,
};
use crate::services::preferences_service;

const MS_PER_DAY: i64 = 86_400_000;
const MS_PER_MINUTE: f64 = 60_000.0;
const MS_PER_HOUR: f64 = 3_600_000.0;
/// Tolerance for deciding whether `ended_at - started_at` matches `duration_ms` (unpaused session).
const UNPAUSED_WALL_TOLERANCE_MS: i64 = 2_000;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

/// Resolves a UTC Unix timestamp (ms) into local calendar components using either an explicit
/// fixed offset (for deterministic tests) or the host OS timezone with historical DST offsets.
fn local_components(utc_ms: i64, fixed_offset_min: Option<i32>) -> (NaiveDate, u32, u32) {
    let utc_dt = DateTime::from_timestamp_millis(utc_ms).unwrap_or(DateTime::<Utc>::UNIX_EPOCH);
    if let Some(off_min) = fixed_offset_min {
        let offset = FixedOffset::east_opt(off_min.saturating_mul(60))
            .unwrap_or_else(|| FixedOffset::east_opt(0).expect("UTC offset"));
        let local = utc_dt.with_timezone(&offset);
        return (
            local.date_naive(),
            local.hour(),
            local.weekday().num_days_from_sunday(),
        );
    }
    let local = utc_dt.with_timezone(&Local);
    (
        local.date_naive(),
        local.hour(),
        local.weekday().num_days_from_sunday(),
    )
}

/// Returns the UTC Unix timestamp (ms) for the start of `date` (`00:00:00` local time),
/// handling DST transitions safely (earliest valid instant for fall-back/spring-forward).
fn local_day_start_utc_ms(date: NaiveDate, fixed_offset_min: Option<i32>) -> i64 {
    let Some(naive_midnight) = date.and_hms_opt(0, 0, 0) else {
        return 0;
    };
    if let Some(off_min) = fixed_offset_min {
        let offset = FixedOffset::east_opt(off_min.saturating_mul(60))
            .unwrap_or_else(|| FixedOffset::east_opt(0).expect("UTC offset"));
        return offset
            .from_local_datetime(&naive_midnight)
            .earliest()
            .map(|dt| dt.timestamp_millis())
            .unwrap_or_else(|| naive_midnight.and_utc().timestamp_millis());
    }
    match Local.from_local_datetime(&naive_midnight) {
        chrono::LocalResult::Single(dt) => dt.timestamp_millis(),
        chrono::LocalResult::Ambiguous(early, _) => early.timestamp_millis(),
        chrono::LocalResult::None => {
            // Spring-forward gap at midnight: advance 1 hour to the first valid local instant.
            date.and_hms_opt(1, 0, 0)
                .and_then(|dt| Local.from_local_datetime(&dt).earliest())
                .map(|dt| dt.timestamp_millis())
                .unwrap_or_else(|| naive_midnight.and_utc().timestamp_millis())
        }
    }
}

fn format_utc_iso(utc_ms: i64) -> String {
    DateTime::from_timestamp_millis(utc_ms)
        .map(|dt| dt.format("%Y-%m-%dT%H:%M:%SZ").to_string())
        .unwrap_or_default()
}

fn format_local_iso(utc_ms: i64, fixed_offset_min: Option<i32>) -> String {
    let Some(utc_dt) = DateTime::from_timestamp_millis(utc_ms) else {
        return String::new();
    };
    if let Some(off_min) = fixed_offset_min {
        let offset = FixedOffset::east_opt(off_min.saturating_mul(60))
            .unwrap_or_else(|| FixedOffset::east_opt(0).expect("UTC offset"));
        return utc_dt
            .with_timezone(&offset)
            .format("%Y-%m-%dT%H:%M:%S%:z")
            .to_string();
    }
    utc_dt
        .with_timezone(&Local)
        .format("%Y-%m-%dT%H:%M:%S%:z")
        .to_string()
}

fn month_short(m: u32) -> &'static str {
    const NAMES: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    NAMES
        .get(m.saturating_sub(1) as usize)
        .copied()
        .unwrap_or("?")
}

fn date_key_from_naive(d: NaiveDate) -> String {
    format!("{:04}-{:02}-{:02}", d.year(), d.month(), d.day())
}

fn bucket_key_and_label_for_date(d: NaiveDate, wd_0_sun: u32, group_by: &str) -> (String, String) {
    match group_by {
        "month" => (
            format!("{:04}-{:02}", d.year(), d.month()),
            format!("{} {}", month_short(d.month()), d.year()),
        ),
        "week" => {
            // ISO Monday-based week start.
            let days_from_mon = i64::from((wd_0_sun + 6) % 7);
            let mon = d - chrono::Duration::days(days_from_mon);
            (
                date_key_from_naive(mon),
                format!("{} {}", month_short(mon.month()), mon.day()),
            )
        }
        _ => (
            date_key_from_naive(d),
            format!("{} {}", month_short(d.month()), d.day()),
        ),
    }
}

fn weekday_name(wd_0_sun: u32) -> &'static str {
    match wd_0_sun {
        0 => "Sunday",
        1 => "Monday",
        2 => "Tuesday",
        3 => "Wednesday",
        4 => "Thursday",
        5 => "Friday",
        _ => "Saturday",
    }
}

/// Splits a productive session across local calendar day boundaries.
///
/// - When `paused_duration_ms == 0` and `ended_at` is present with wall-clock span matching
///   `duration_ms` (within `UNPAUSED_WALL_TOLERANCE_MS`), each day receives the exact number
///   of milliseconds that fell inside that local calendar day (so 23:30–00:30 gives 30m + 30m).
/// - For legacy records where exact pause placement cannot be reconstructed (`paused_duration_ms > 0`,
///   missing `ended_at`, or wall-clock mismatch), attributes the verified `duration_ms` honestly
///   to the start date rather than fabricating pause timestamps.
fn split_session_by_local_day(
    started_at: i64,
    ended_at: Option<i64>,
    duration_ms: i64,
    paused_duration_ms: i64,
    tz: Option<i32>,
) -> Vec<(NaiveDate, u32, i64)> {
    if duration_ms <= 0 {
        return Vec::new();
    }
    let can_split_exact = paused_duration_ms == 0
        && ended_at.is_some_and(|e| {
            e > started_at && ((e - started_at) - duration_ms).abs() <= UNPAUSED_WALL_TOLERANCE_MS
        });
    if !can_split_exact {
        let (date, _, wd) = local_components(started_at, tz);
        return vec![(date, wd, duration_ms)];
    }

    let end = ended_at.unwrap_or(started_at + duration_ms);
    let mut out = Vec::new();
    let mut cursor = started_at;
    let mut remaining = duration_ms;

    // Guard against pathological spans while still covering multi-day sessions safely.
    for _ in 0..400 {
        if cursor >= end || remaining <= 0 {
            break;
        }
        let (date, _, wd) = local_components(cursor, tz);
        let next_date = date.succ_opt().unwrap_or(date);
        let next_midnight = local_day_start_utc_ms(next_date, tz);
        let seg_end = if next_midnight > cursor {
            end.min(next_midnight)
        } else {
            end
        };
        let seg_ms = (seg_end - cursor).min(remaining);
        if seg_ms > 0 {
            out.push((date, wd, seg_ms));
            remaining -= seg_ms;
        }
        cursor = seg_end;
    }
    if remaining > 0 {
        if let Some(last) = out.last_mut() {
            last.2 += remaining;
        } else {
            let (date, _, wd) = local_components(started_at, tz);
            out.push((date, wd, remaining));
        }
    }
    out
}

/// Counts exact local calendar days intersecting `[start_ms, end_ms)` (handles 23h/25h DST days).
fn count_local_calendar_days(start_ms: i64, end_ms: i64, tz: Option<i32>) -> i64 {
    if end_ms <= start_ms {
        return 1;
    }
    let (start_date, _, _) = local_components(start_ms, tz);
    let (end_date, _, _) = local_components(end_ms.saturating_sub(1), tz);
    (end_date - start_date).num_days().max(0) + 1
}

/// Pre-populates every chronological bucket in `[start_ms, end_ms)` with zero values so charts
/// faithfully include zero-activity days, weeks, or months.
fn seed_chronological_buckets(
    start_ms: i64,
    end_ms: i64,
    tz: Option<i32>,
    group_by: &str,
) -> BTreeMap<String, TimeBucket> {
    let mut map = BTreeMap::new();
    let (mut cur, _, _) = local_components(start_ms, tz);
    let (end_date, _, _) = local_components(end_ms.saturating_sub(1), tz);
    let mut safety = 0;
    while cur <= end_date && safety < 2_000 {
        let wd = cur.weekday().num_days_from_sunday();
        let (key, label) = bucket_key_and_label_for_date(cur, wd, group_by);
        map.entry(key.clone()).or_insert(TimeBucket {
            key,
            label,
            stopwatch_ms: 0,
            manual_ms: 0,
            task_focus_ms: 0,
            standalone_focus_ms: 0,
            total_ms: 0,
            tasks_completed: 0,
            focus_sessions_completed: 0,
        });
        cur = match cur.succ_opt() {
            Some(d) => d,
            None => break,
        };
        safety += 1;
    }
    map
}

pub fn record_completion_event(
    conn: &rusqlite::Connection,
    task_id: &str,
    task_title: &str,
    list_id: &str,
    recurrence_series_id: Option<&str>,
    source: &str,
    completed_at: i64,
) -> AppResult<()> {
    let list_name: Option<String> = conn
        .query_row("SELECT name FROM lists WHERE id = ?1", [list_id], |row| {
            row.get(0)
        })
        .optional()?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "
        INSERT INTO task_completion_events (
            id, task_id, task_title_snapshot, list_id, list_name_snapshot,
            recurrence_series_id, source, completed_at, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
        ",
        params![
            id,
            task_id,
            task_title,
            list_id,
            list_name,
            recurrence_series_id,
            source,
            completed_at
        ],
    )?;
    Ok(())
}

/// Removes the most recent completion event for a task when it is reopened so repeated
/// complete/reopen cycles do not artificially inflate completion totals.
pub fn remove_latest_completion_event(conn: &rusqlite::Connection, task_id: &str) -> AppResult<()> {
    conn.execute(
        "
        DELETE FROM task_completion_events
        WHERE id = (
            SELECT id FROM task_completion_events
            WHERE task_id = ?1
            ORDER BY completed_at DESC
            LIMIT 1
        )
        ",
        [task_id],
    )?;
    Ok(())
}

pub fn list_all_completion_events_conn(
    conn: &rusqlite::Connection,
) -> AppResult<Vec<TaskCompletionEvent>> {
    let mut stmt = conn.prepare(
        "
        SELECT id, task_id, task_title_snapshot, list_id, list_name_snapshot,
               recurrence_series_id, source, completed_at, created_at
        FROM task_completion_events
        ORDER BY completed_at ASC, id ASC
        ",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(TaskCompletionEvent {
            id: row.get(0)?,
            task_id: row.get(1)?,
            task_title_snapshot: row.get(2)?,
            list_id: row.get(3)?,
            list_name_snapshot: row.get(4)?,
            recurrence_series_id: row.get(5)?,
            source: row.get(6)?,
            completed_at: row.get(7)?,
            created_at: row.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

fn aggregate_period_totals(
    conn: &rusqlite::Connection,
    start_ms: i64,
    end_ms: i64,
    include_focus: bool,
    tz: Option<i32>,
) -> AppResult<(u64, i64, u64)> {
    let tasks_completed: u64 = conn.query_row(
        "SELECT COUNT(*) FROM task_completion_events WHERE completed_at >= ?1 AND completed_at < ?2",
        params![start_ms, end_ms],
        |row| row.get::<_, i64>(0),
    )? as u64;

    let mut prod_ms: i64 = 0;
    {
        let mut stmt = conn.prepare(
            "
            SELECT started_at, ended_at, duration_ms, paused_duration_ms
            FROM time_entries
            WHERE status = 'completed' AND duration_ms > 0
              AND started_at < ?2 AND COALESCE(ended_at, started_at + duration_ms) >= ?1
            ",
        )?;
        let rows = stmt.query_map(params![start_ms, end_ms], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, Option<i64>>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, i64>(3)?,
            ))
        })?;
        for r in rows {
            let (s, e, d, p) = r?;
            for (date, _, seg_ms) in split_session_by_local_day(s, e, d, p, tz) {
                let day_start = local_day_start_utc_ms(date, tz);
                if day_start >= start_ms && day_start < end_ms {
                    prod_ms += seg_ms;
                }
            }
        }
    }

    let mut focus_count: u64 = 0;
    {
        let mut stmt = conn.prepare(
            "
            SELECT status, started_at, ended_at, actual_focused_ms, paused_duration_ms
            FROM focus_sessions
            WHERE session_type = 'focus' AND status IN ('completed', 'cancelled')
              AND started_at < ?2 AND COALESCE(ended_at, started_at + actual_focused_ms) >= ?1
            ",
        )?;
        let rows = stmt.query_map(params![start_ms, end_ms], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, Option<i64>>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })?;
        for r in rows {
            let (status, s, e, d, p) = r?;
            if status == "completed" && s >= start_ms && s < end_ms {
                focus_count += 1;
            }
            if include_focus && d > 0 {
                for (date, _, seg_ms) in split_session_by_local_day(s, e, d, p, tz) {
                    let day_start = local_day_start_utc_ms(date, tz);
                    if day_start >= start_ms && day_start < end_ms {
                        prod_ms += seg_ms;
                    }
                }
            }
        }
    }
    Ok((tasks_completed, prod_ms, focus_count))
}

pub fn get_insights_report(db: &Database, query: InsightsQuery) -> AppResult<InsightsReport> {
    if query.end_ms <= query.start_ms {
        return Err(AppError::Validation(
            "End date must be after start date.".into(),
        ));
    }
    let include_focus = preferences_service::get_preferences(db)
        .map(|p| p.include_focus_in_time_totals)
        .unwrap_or(true);
    let tz = query.tz_offset_minutes;
    let group_by = match query.group_by.as_str() {
        "week" => "week",
        "month" => "month",
        _ => "day",
    };

    let conn = db.lock()?;

    // Preload task -> list & task -> tags lookup maps once (zero N+1 queries!).
    let mut task_meta: HashMap<String, (String, String, String, Option<i64>, bool)> =
        HashMap::new();
    {
        let mut stmt = conn.prepare(
            "
            SELECT t.id, t.title, t.list_id, COALESCE(l.name, 'Deleted list'), t.estimated_duration_ms, t.completed
            FROM tasks t
            LEFT JOIN lists l ON l.id = t.list_id
            ",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, Option<i64>>(4)?,
                row.get::<_, i64>(5)? != 0,
            ))
        })?;
        for r in rows {
            let (id, title, lid, lname, est, completed) = r?;
            task_meta.insert(id, (title, lid, lname, est, completed));
        }
    }

    let mut task_tags_map: HashMap<String, Vec<(String, String)>> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "
            SELECT tt.task_id, tg.id, tg.name
            FROM task_tags tt
            JOIN tags tg ON tg.id = tt.tag_id
            ORDER BY tg.name ASC
            ",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?;
        for r in rows {
            let (tid, tag_id, name) = r?;
            task_tags_map.entry(tid).or_default().push((tag_id, name));
        }
    }

    let mut buckets_map = seed_chronological_buckets(query.start_ms, query.end_ms, tz, group_by);
    let mut day_totals: BTreeMap<String, i64> = BTreeMap::new();
    let mut focus_hours_arr = [0_i64; 24];
    let mut focus_hour_counts = [0_u64; 24];
    let mut by_task_map: HashMap<String, (String, i64)> = HashMap::new();
    let mut by_list_map: HashMap<String, (String, i64)> = HashMap::new();
    let mut by_tag_map: HashMap<String, (String, i64)> = HashMap::new();
    let mut focus_by_task_map: HashMap<String, (String, i64)> = HashMap::new();

    let mut stopwatch_ms: i64 = 0;
    let mut manual_ms: i64 = 0;
    let mut task_focus_ms: i64 = 0;
    let mut standalone_focus_ms: i64 = 0;
    let mut completed_focus_sessions: u64 = 0;
    let mut interrupted_focus_sessions: u64 = 0;
    let mut partial_focus_ms: i64 = 0;
    let mut completed_focus_total_ms: i64 = 0;
    let mut short_break_count: u64 = 0;
    let mut long_break_count: u64 = 0;
    let mut tasks_completed: u64 = 0;

    let add_productive_attribution =
        |tid: Option<&str>,
         title_snap: Option<&str>,
         dur: i64,
         by_task: &mut HashMap<String, (String, i64)>,
         by_list: &mut HashMap<String, (String, i64)>,
         by_tag: &mut HashMap<String, (String, i64)>| {
            let (task_key, task_label, list_key, list_label, tags_opt) = match tid {
                Some(id) => {
                    if let Some((t, lid, lname, _, _)) = task_meta.get(id) {
                        (
                            id.to_string(),
                            t.clone(),
                            lid.clone(),
                            lname.clone(),
                            task_tags_map.get(id),
                        )
                    } else {
                        (
                            format!("deleted:{id}"),
                            title_snap.unwrap_or("Deleted task").to_string(),
                            "deleted-list".to_string(),
                            "Deleted list".to_string(),
                            None,
                        )
                    }
                }
                None => (
                    "standalone".to_string(),
                    title_snap.unwrap_or("Standalone focus").to_string(),
                    "standalone".to_string(),
                    "Standalone".to_string(),
                    None,
                ),
            };
            by_task.entry(task_key).or_insert((task_label, 0)).1 += dur;
            by_list.entry(list_key).or_insert((list_label, 0)).1 += dur;
            if let Some(tags) = tags_opt {
                if !tags.is_empty() {
                    let count = tags.len() as i64;
                    let share = dur / count;
                    let rem = dur - share * count;
                    for (idx, (tag_id, tag_name)) in tags.iter().enumerate() {
                        let extra = if idx == 0 { rem } else { 0 };
                        by_tag
                            .entry(tag_id.clone())
                            .or_insert((tag_name.clone(), 0))
                            .1 += share + extra;
                    }
                    return;
                }
            }
            by_tag
                .entry("untagged".to_string())
                .or_insert(("Untagged".to_string(), 0))
                .1 += dur;
        };

    // 1. Completed stopwatch & manual entries overlapping the selected period.
    {
        let mut stmt = conn.prepare(
            "
            SELECT task_id, task_title_snapshot, source, started_at, ended_at, duration_ms, paused_duration_ms
            FROM time_entries
            WHERE status = 'completed' AND duration_ms > 0
              AND started_at < ?2 AND COALESCE(ended_at, started_at + duration_ms) >= ?1
            ",
        )?;
        let rows = stmt.query_map(params![query.start_ms, query.end_ms], |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, Option<i64>>(4)?,
                row.get::<_, i64>(5)?,
                row.get::<_, i64>(6)?,
            ))
        })?;
        for r in rows {
            let (tid, snap, source, started_at, ended_at, dur, paused_ms) = r?;
            for (date, wd, seg_ms) in
                split_session_by_local_day(started_at, ended_at, dur, paused_ms, tz)
            {
                let day_start = local_day_start_utc_ms(date, tz);
                if day_start < query.start_ms || day_start >= query.end_ms {
                    continue;
                }
                let (bkey, blabel) = bucket_key_and_label_for_date(date, wd, group_by);
                let bucket = buckets_map.entry(bkey.clone()).or_insert(TimeBucket {
                    key: bkey,
                    label: blabel,
                    stopwatch_ms: 0,
                    manual_ms: 0,
                    task_focus_ms: 0,
                    standalone_focus_ms: 0,
                    total_ms: 0,
                    tasks_completed: 0,
                    focus_sessions_completed: 0,
                });
                if source == "manual" {
                    manual_ms += seg_ms;
                    bucket.manual_ms += seg_ms;
                } else {
                    stopwatch_ms += seg_ms;
                    bucket.stopwatch_ms += seg_ms;
                }
                bucket.total_ms += seg_ms;
                *day_totals.entry(date_key_from_naive(date)).or_insert(0) += seg_ms;
                add_productive_attribution(
                    tid.as_deref(),
                    snap.as_deref(),
                    seg_ms,
                    &mut by_task_map,
                    &mut by_list_map,
                    &mut by_tag_map,
                );
            }
        }
    }

    // 2. Authoritative Pomodoro sessions overlapping the selected period.
    {
        let mut stmt = conn.prepare(
            "
            SELECT task_id, task_title_snapshot, session_type, status, started_at, ended_at, actual_focused_ms, paused_duration_ms
            FROM focus_sessions
            WHERE started_at < ?2 AND COALESCE(ended_at, started_at + actual_focused_ms) >= ?1
              AND status IN ('completed', 'cancelled')
            ",
        )?;
        let rows = stmt.query_map(params![query.start_ms, query.end_ms], |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, Option<i64>>(5)?,
                row.get::<_, i64>(6)?,
                row.get::<_, i64>(7)?,
            ))
        })?;
        for r in rows {
            let (tid, snap, stype, status, started_at, ended_at, dur, paused_ms) = r?;
            let starts_in_range = started_at >= query.start_ms && started_at < query.end_ms;
            if stype == "shortBreak" {
                if status == "completed" && starts_in_range {
                    short_break_count += 1;
                }
                continue;
            }
            if stype == "longBreak" {
                if status == "completed" && starts_in_range {
                    long_break_count += 1;
                }
                continue;
            }
            if starts_in_range {
                if status == "completed" {
                    completed_focus_sessions += 1;
                    completed_focus_total_ms += dur;
                } else if status == "cancelled" {
                    interrupted_focus_sessions += 1;
                    partial_focus_ms += dur.max(0);
                }
            }
            if dur <= 0 {
                continue;
            }
            if starts_in_range {
                let (_, hour, _) = local_components(started_at, tz);
                if let Some(slot) = focus_hours_arr.get_mut(hour as usize) {
                    *slot += dur;
                }
                if let Some(cnt) = focus_hour_counts.get_mut(hour as usize) {
                    *cnt += 1;
                }
                let fkey = tid.clone().unwrap_or_else(|| "standalone".into());
                let flabel = tid
                    .as_ref()
                    .and_then(|id| task_meta.get(id).map(|m| m.0.clone()))
                    .or_else(|| snap.clone())
                    .unwrap_or_else(|| "Standalone focus".into());
                focus_by_task_map.entry(fkey).or_insert((flabel, 0)).1 += dur;
            }

            let mut credited_session_count = false;
            for (date, wd, seg_ms) in
                split_session_by_local_day(started_at, ended_at, dur, paused_ms, tz)
            {
                let day_start = local_day_start_utc_ms(date, tz);
                if day_start < query.start_ms || day_start >= query.end_ms {
                    continue;
                }
                let (bkey, blabel) = bucket_key_and_label_for_date(date, wd, group_by);
                let bucket = buckets_map.entry(bkey.clone()).or_insert(TimeBucket {
                    key: bkey,
                    label: blabel,
                    stopwatch_ms: 0,
                    manual_ms: 0,
                    task_focus_ms: 0,
                    standalone_focus_ms: 0,
                    total_ms: 0,
                    tasks_completed: 0,
                    focus_sessions_completed: 0,
                });
                if !credited_session_count && status == "completed" && starts_in_range {
                    bucket.focus_sessions_completed += 1;
                    credited_session_count = true;
                }
                if tid.is_some() {
                    task_focus_ms += seg_ms;
                    if include_focus {
                        bucket.task_focus_ms += seg_ms;
                        bucket.total_ms += seg_ms;
                        *day_totals.entry(date_key_from_naive(date)).or_insert(0) += seg_ms;
                        add_productive_attribution(
                            tid.as_deref(),
                            snap.as_deref(),
                            seg_ms,
                            &mut by_task_map,
                            &mut by_list_map,
                            &mut by_tag_map,
                        );
                    }
                } else {
                    standalone_focus_ms += seg_ms;
                    if include_focus {
                        bucket.standalone_focus_ms += seg_ms;
                        bucket.total_ms += seg_ms;
                        *day_totals.entry(date_key_from_naive(date)).or_insert(0) += seg_ms;
                        add_productive_attribution(
                            None,
                            snap.as_deref(),
                            seg_ms,
                            &mut by_task_map,
                            &mut by_list_map,
                            &mut by_tag_map,
                        );
                    }
                }
            }
        }
    }

    // 3. Task completion events in selected period.
    {
        let mut stmt = conn.prepare(
            "
            SELECT completed_at
            FROM task_completion_events
            WHERE completed_at >= ?1 AND completed_at < ?2
            ",
        )?;
        let rows = stmt.query_map(params![query.start_ms, query.end_ms], |row| {
            row.get::<_, i64>(0)
        })?;
        for r in rows {
            let ts = r?;
            tasks_completed += 1;
            let (date, _, wd) = local_components(ts, tz);
            let (bkey, blabel) = bucket_key_and_label_for_date(date, wd, group_by);
            let bucket = buckets_map.entry(bkey.clone()).or_insert(TimeBucket {
                key: bkey,
                label: blabel,
                stopwatch_ms: 0,
                manual_ms: 0,
                task_focus_ms: 0,
                standalone_focus_ms: 0,
                total_ms: 0,
                tasks_completed: 0,
                focus_sessions_completed: 0,
            });
            bucket.tasks_completed += 1;
        }
    }

    let legacy_completed_without_event: u64 = conn.query_row(
        "
        SELECT COUNT(*) FROM tasks t
        WHERE t.completed = 1
          AND NOT EXISTS (SELECT 1 FROM task_completion_events e WHERE e.task_id = t.id)
        ",
        [],
        |row| row.get::<_, i64>(0),
    )? as u64;

    // 4. Previous period totals using identical cross-midnight splitting rules.
    let (prev_tasks_completed, prev_total_productive_ms, prev_completed_focus_sessions) =
        if let (Some(ps), Some(pe)) = (query.prev_start_ms, query.prev_end_ms) {
            let (pt, pp, pf) = aggregate_period_totals(&conn, ps, pe, include_focus, tz)?;
            (Some(pt), Some(pp), Some(pf))
        } else {
            (None, None, None)
        };

    // 5. Full history for accurate streaks (> 365 days & year boundaries); 365-day window for heatmap payload.
    let now_ms = now_unix_millis().unwrap_or(query.end_ms);
    let heatmap_start_date = local_components(now_ms - 365 * MS_PER_DAY, tz).0;
    let mut hm_map: BTreeMap<String, HeatmapDay> = BTreeMap::new();
    let mut active_day_set: HashSet<NaiveDate> = HashSet::new();
    let mut weekday_counts = [0_u64; 7];

    {
        let mut stmt = conn.prepare("SELECT completed_at FROM task_completion_events")?;
        let rows = stmt.query_map([], |row| row.get::<_, i64>(0))?;
        for r in rows {
            let ts = r?;
            let (date, _, wd) = local_components(ts, tz);
            if let Some(c) = weekday_counts.get_mut(wd as usize) {
                *c += 1;
            }
            active_day_set.insert(date);
            if date >= heatmap_start_date {
                let dk = date_key_from_naive(date);
                hm_map
                    .entry(dk.clone())
                    .or_insert(HeatmapDay {
                        date: dk,
                        tasks_completed: 0,
                        productive_ms: 0,
                        focus_sessions: 0,
                    })
                    .tasks_completed += 1;
            }
        }
    }
    {
        let mut stmt = conn.prepare(
            "SELECT started_at, ended_at, duration_ms, paused_duration_ms FROM time_entries WHERE status = 'completed' AND duration_ms > 0",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, Option<i64>>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, i64>(3)?,
            ))
        })?;
        for r in rows {
            let (s, e, d, p) = r?;
            for (date, _, seg_ms) in split_session_by_local_day(s, e, d, p, tz) {
                active_day_set.insert(date);
                if date >= heatmap_start_date {
                    let dk = date_key_from_naive(date);
                    hm_map
                        .entry(dk.clone())
                        .or_insert(HeatmapDay {
                            date: dk,
                            tasks_completed: 0,
                            productive_ms: 0,
                            focus_sessions: 0,
                        })
                        .productive_ms += seg_ms;
                }
            }
        }
    }
    {
        let mut stmt = conn.prepare(
            "SELECT started_at, ended_at, actual_focused_ms, paused_duration_ms, status FROM focus_sessions WHERE session_type = 'focus' AND status IN ('completed', 'cancelled') AND actual_focused_ms > 0",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, Option<i64>>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, String>(4)?,
            ))
        })?;
        for r in rows {
            let (s, e, d, p, status) = r?;
            let mut credited_focus = false;
            for (date, _, seg_ms) in split_session_by_local_day(s, e, d, p, tz) {
                active_day_set.insert(date);
                if date >= heatmap_start_date {
                    let dk = date_key_from_naive(date);
                    let entry = hm_map.entry(dk.clone()).or_insert(HeatmapDay {
                        date: dk,
                        tasks_completed: 0,
                        productive_ms: 0,
                        focus_sessions: 0,
                    });
                    if include_focus {
                        entry.productive_ms += seg_ms;
                    }
                    if !credited_focus && status == "completed" {
                        entry.focus_sessions += 1;
                        credited_focus = true;
                    }
                }
            }
        }
    }

    let (current_streak, longest_streak) = compute_streaks(&active_day_set, now_ms, tz);
    let most_active_weekday = weekday_counts
        .iter()
        .enumerate()
        .max_by_key(|(_, count)| **count)
        .filter(|(_, count)| **count > 0)
        .map(|(wd, _)| weekday_name(wd as u32).to_string());

    // 6. Grouped estimate accuracy (zero N+1 queries!).
    let mut te_by_task: HashMap<String, i64> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT task_id, COALESCE(SUM(duration_ms), 0) FROM time_entries WHERE task_id IS NOT NULL AND status = 'completed' AND duration_ms > 0 GROUP BY task_id",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?;
        for r in rows {
            let (tid, sum) = r?;
            te_by_task.insert(tid, sum);
        }
    }
    let mut fs_by_task: HashMap<String, i64> = HashMap::new();
    if include_focus {
        let mut stmt = conn.prepare(
            "SELECT task_id, COALESCE(SUM(actual_focused_ms), 0) FROM focus_sessions WHERE task_id IS NOT NULL AND session_type = 'focus' AND status IN ('completed', 'cancelled') AND actual_focused_ms > 0 GROUP BY task_id",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?;
        for r in rows {
            let (tid, sum) = r?;
            fs_by_task.insert(tid, sum);
        }
    }

    let mut est_items: Vec<EstimateTaskItem> = Vec::new();
    let mut within_count: u64 = 0;
    let mut exceeded_count: u64 = 0;
    let mut total_est: i64 = 0;
    let mut total_act: i64 = 0;
    for (tid, (title, _, _, est_opt, completed)) in &task_meta {
        if !completed {
            continue;
        }
        let Some(est_ms) = est_opt.filter(|e| *e > 0) else {
            continue;
        };
        let actual_ms =
            te_by_task.get(tid).copied().unwrap_or(0) + fs_by_task.get(tid).copied().unwrap_or(0);
        let diff = actual_ms - est_ms;
        if actual_ms <= est_ms {
            within_count += 1;
        } else {
            exceeded_count += 1;
        }
        total_est += est_ms;
        total_act += actual_ms;
        est_items.push(EstimateTaskItem {
            task_id: tid.clone(),
            title: title.clone(),
            estimated_ms: est_ms,
            actual_ms,
            difference_ms: diff,
        });
    }
    est_items.sort_by_key(|i| std::cmp::Reverse(i.difference_ms.abs()));
    let eval_count = est_items.len() as u64;
    let avg_variance = if eval_count > 0 {
        (total_act - total_est) / eval_count as i64
    } else {
        0
    };
    let insight_message = if eval_count == 0 {
        "Add time estimates to tasks and complete them to see estimate accuracy.".into()
    } else {
        format!(
            "You completed {within_count} of {eval_count} estimated tasks within their estimates."
        )
    };

    let total_productive_ms = stopwatch_ms
        + manual_ms
        + if include_focus {
            task_focus_ms + standalone_focus_ms
        } else {
            0
        };
    let period_days = count_local_calendar_days(query.start_ms, query.end_ms, tz);
    let daily_avg_ms = total_productive_ms / period_days;
    let (most_productive_day, most_productive_day_ms) = day_totals
        .iter()
        .max_by_key(|(_, v)| **v)
        .map(|(d, v)| (Some(d.clone()), *v))
        .unwrap_or((None, 0));
    let avg_completed_focus_ms = if completed_focus_sessions > 0 {
        completed_focus_total_ms / completed_focus_sessions as i64
    } else {
        0
    };

    let mut by_source = vec![
        BreakdownItem {
            id: "stopwatch".into(),
            label: "Stopwatch".into(),
            duration_ms: stopwatch_ms,
            secondary_label: None,
        },
        BreakdownItem {
            id: "manual".into(),
            label: "Manual".into(),
            duration_ms: manual_ms,
            secondary_label: None,
        },
        BreakdownItem {
            id: "taskFocus".into(),
            label: "Task Focus".into(),
            duration_ms: task_focus_ms,
            secondary_label: if include_focus {
                None
            } else {
                Some("Excluded from total".into())
            },
        },
        BreakdownItem {
            id: "standaloneFocus".into(),
            label: "Standalone Focus".into(),
            duration_ms: standalone_focus_ms,
            secondary_label: if include_focus {
                None
            } else {
                Some("Excluded from total".into())
            },
        },
    ];
    by_source.retain(|i| i.duration_ms > 0);

    let to_sorted_vec = |m: HashMap<String, (String, i64)>| -> Vec<BreakdownItem> {
        let mut v: Vec<BreakdownItem> = m
            .into_iter()
            .filter(|(_, (_, d))| *d > 0)
            .map(|(id, (label, duration_ms))| BreakdownItem {
                id,
                label,
                duration_ms,
                secondary_label: None,
            })
            .collect();
        v.sort_by_key(|i| std::cmp::Reverse(i.duration_ms));
        v
    };

    let focus_hours = (0..24)
        .map(|h| FocusHourBucket {
            hour: h as u32,
            duration_ms: focus_hours_arr[h],
            sessions: focus_hour_counts[h],
        })
        .collect();

    Ok(InsightsReport {
        overview: InsightsOverview {
            tasks_completed,
            prev_tasks_completed,
            total_productive_ms,
            prev_total_productive_ms,
            stopwatch_ms,
            manual_ms,
            task_focus_ms,
            standalone_focus_ms,
            completed_focus_sessions,
            prev_completed_focus_sessions,
            interrupted_focus_sessions,
            partial_focus_ms,
            avg_completed_focus_ms,
            short_break_count,
            long_break_count,
            daily_avg_ms,
            most_productive_day,
            most_productive_day_ms,
            current_streak,
            longest_streak,
            active_days: active_day_set.len() as u32,
            most_active_weekday,
            legacy_completed_without_event,
            include_focus_in_totals: include_focus,
        },
        buckets: buckets_map.into_values().collect(),
        focus_hours,
        by_task: to_sorted_vec(by_task_map),
        by_list: to_sorted_vec(by_list_map),
        by_tag: to_sorted_vec(by_tag_map),
        by_source,
        focus_by_task: to_sorted_vec(focus_by_task_map),
        estimates: EstimateAccuracySummary {
            evaluated_count: eval_count,
            within_estimate_count: within_count,
            exceeded_estimate_count: exceeded_count,
            total_estimated_ms: total_est,
            total_actual_ms: total_act,
            avg_variance_ms: avg_variance,
            insight_message,
            tasks: est_items,
        },
        heatmap: hm_map.into_values().collect(),
    })
}

pub fn compute_streaks(
    active_days: &HashSet<NaiveDate>,
    now_ms: i64,
    tz: Option<i32>,
) -> (u32, u32) {
    if active_days.is_empty() {
        return (0, 0);
    }
    let today = local_components(now_ms, tz).0;
    let mut cursor = if active_days.contains(&today) {
        today
    } else {
        match today.pred_opt() {
            Some(prev) => prev,
            None => return (0, 0),
        }
    };
    let mut current = 0_u32;
    while active_days.contains(&cursor) {
        current += 1;
        cursor = match cursor.pred_opt() {
            Some(prev) => prev,
            None => break,
        };
    }

    let mut sorted: Vec<NaiveDate> = active_days.iter().copied().collect();
    sorted.sort_unstable();
    let mut longest = 0_u32;
    let mut run = 0_u32;
    let mut prev: Option<NaiveDate> = None;
    for day in sorted {
        if prev.is_some_and(|p| p.succ_opt() == Some(day)) {
            run += 1;
        } else {
            run = 1;
        }
        if run > longest {
            longest = run;
        }
        prev = Some(day);
    }
    (current, longest)
}

/// Escapes a CSV field according to RFC 4180 and neutralizes spreadsheet formula injection.
pub fn escape_csv_cell(raw: &str) -> String {
    let needs_prefix = raw
        .chars()
        .next()
        .is_some_and(|c| matches!(c, '=' | '+' | '-' | '@' | '\t' | '\r'));
    let safe = if needs_prefix {
        format!("'{raw}")
    } else {
        raw.to_string()
    };
    if safe.contains(',') || safe.contains('"') || safe.contains('\n') || safe.contains('\r') {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

/// Streams a complete, date-filtered, deterministically ordered CSV directly into `writer`
/// with zero arbitrary record limits.
pub fn write_insights_csv<W: Write>(
    db: &Database,
    kind: &str,
    query: InsightsQuery,
    writer: &mut W,
) -> AppResult<()> {
    if query.end_ms <= query.start_ms {
        return Err(AppError::Validation(
            "End date must be after start date.".into(),
        ));
    }
    let tz = query.tz_offset_minutes;
    match kind {
        "task_completions" => {
            writeln!(
                writer,
                "id,task_title,list_name,source,completed_at_local_iso,completed_at_utc_iso,completed_at_utc_ms"
            )?;
            let conn = db.lock()?;
            let mut stmt = conn.prepare(
                "
                SELECT id, task_title_snapshot, list_name_snapshot, source, completed_at
                FROM task_completion_events
                WHERE completed_at >= ?1 AND completed_at < ?2
                ORDER BY completed_at ASC, id ASC
                ",
            )?;
            let mut rows = stmt.query(params![query.start_ms, query.end_ms])?;
            while let Some(row) = rows.next()? {
                let id: String = row.get(0)?;
                let title: String = row.get(1)?;
                let list_name: Option<String> = row.get(2)?;
                let source: String = row.get(3)?;
                let completed_at: i64 = row.get(4)?;
                writeln!(
                    writer,
                    "{},{},{},{},{},{},{}",
                    escape_csv_cell(&id),
                    escape_csv_cell(&title),
                    escape_csv_cell(list_name.as_deref().unwrap_or("")),
                    escape_csv_cell(&source),
                    escape_csv_cell(&format_local_iso(completed_at, tz)),
                    escape_csv_cell(&format_utc_iso(completed_at)),
                    completed_at
                )?;
            }
        }
        "time_entries" => {
            writeln!(
                writer,
                "id,task_title,source,status,started_at_local_iso,started_at_utc_iso,started_at_utc_ms,ended_at_local_iso,ended_at_utc_iso,ended_at_utc_ms,duration_ms,duration_minutes,duration_hours,paused_duration_ms,notes"
            )?;
            let conn = db.lock()?;
            let mut stmt = conn.prepare(
                "
                SELECT id, task_title_snapshot, source, status, started_at, ended_at, duration_ms, paused_duration_ms, notes
                FROM time_entries
                WHERE started_at < ?2 AND COALESCE(ended_at, started_at + duration_ms) >= ?1
                ORDER BY started_at ASC, id ASC
                ",
            )?;
            let mut rows = stmt.query(params![query.start_ms, query.end_ms])?;
            while let Some(row) = rows.next()? {
                let id: String = row.get(0)?;
                let title: Option<String> = row.get(1)?;
                let source: String = row.get(2)?;
                let status: String = row.get(3)?;
                let started_at: i64 = row.get(4)?;
                let ended_at: Option<i64> = row.get(5)?;
                let duration_ms: i64 = row.get(6)?;
                let paused_ms: i64 = row.get(7)?;
                let notes: Option<String> = row.get(8)?;
                writeln!(
                    writer,
                    "{},{},{},{},{},{},{},{},{},{},{},{:.2},{:.4},{},{}",
                    escape_csv_cell(&id),
                    escape_csv_cell(title.as_deref().unwrap_or("")),
                    escape_csv_cell(&source),
                    escape_csv_cell(&status),
                    escape_csv_cell(&format_local_iso(started_at, tz)),
                    escape_csv_cell(&format_utc_iso(started_at)),
                    started_at,
                    escape_csv_cell(
                        &ended_at
                            .map(|v| format_local_iso(v, tz))
                            .unwrap_or_default()
                    ),
                    escape_csv_cell(&ended_at.map(format_utc_iso).unwrap_or_default()),
                    ended_at.map(|v| v.to_string()).unwrap_or_default(),
                    duration_ms,
                    duration_ms as f64 / MS_PER_MINUTE,
                    duration_ms as f64 / MS_PER_HOUR,
                    paused_ms,
                    escape_csv_cell(notes.as_deref().unwrap_or(""))
                )?;
            }
        }
        "focus_sessions" => {
            writeln!(
                writer,
                "id,task_title,session_type,status,started_at_local_iso,started_at_utc_iso,started_at_utc_ms,ended_at_local_iso,ended_at_utc_iso,ended_at_utc_ms,planned_duration_ms,actual_focused_ms,actual_focused_minutes,paused_duration_ms"
            )?;
            let conn = db.lock()?;
            let mut stmt = conn.prepare(
                "
                SELECT id, task_title_snapshot, session_type, status, started_at, ended_at, planned_duration_ms, actual_focused_ms, paused_duration_ms
                FROM focus_sessions
                WHERE started_at < ?2 AND COALESCE(ended_at, started_at + actual_focused_ms) >= ?1
                ORDER BY started_at ASC, id ASC
                ",
            )?;
            let mut rows = stmt.query(params![query.start_ms, query.end_ms])?;
            while let Some(row) = rows.next()? {
                let id: String = row.get(0)?;
                let title: Option<String> = row.get(1)?;
                let stype: String = row.get(2)?;
                let status: String = row.get(3)?;
                let started_at: i64 = row.get(4)?;
                let ended_at: Option<i64> = row.get(5)?;
                let planned_ms: i64 = row.get(6)?;
                let focused_ms: i64 = row.get(7)?;
                let paused_ms: i64 = row.get(8)?;
                writeln!(
                    writer,
                    "{},{},{},{},{},{},{},{},{},{},{},{},{:.2},{}",
                    escape_csv_cell(&id),
                    escape_csv_cell(title.as_deref().unwrap_or("")),
                    escape_csv_cell(&stype),
                    escape_csv_cell(&status),
                    escape_csv_cell(&format_local_iso(started_at, tz)),
                    escape_csv_cell(&format_utc_iso(started_at)),
                    started_at,
                    escape_csv_cell(
                        &ended_at
                            .map(|v| format_local_iso(v, tz))
                            .unwrap_or_default()
                    ),
                    escape_csv_cell(&ended_at.map(format_utc_iso).unwrap_or_default()),
                    ended_at.map(|v| v.to_string()).unwrap_or_default(),
                    planned_ms,
                    focused_ms,
                    focused_ms as f64 / MS_PER_MINUTE,
                    paused_ms
                )?;
            }
        }
        _ => {
            writeln!(
                writer,
                "bucket,label,stopwatch_ms,manual_ms,task_focus_ms,standalone_focus_ms,total_productive_ms,total_productive_minutes,total_productive_hours,tasks_completed,focus_sessions_completed"
            )?;
            let report = get_insights_report(db, query)?;
            for b in report.buckets {
                writeln!(
                    writer,
                    "{},{},{},{},{},{},{},{:.2},{:.4},{},{}",
                    escape_csv_cell(&b.key),
                    escape_csv_cell(&b.label),
                    b.stopwatch_ms,
                    b.manual_ms,
                    b.task_focus_ms,
                    b.standalone_focus_ms,
                    b.total_ms,
                    b.total_ms as f64 / MS_PER_MINUTE,
                    b.total_ms as f64 / MS_PER_HOUR,
                    b.tasks_completed,
                    b.focus_sessions_completed
                )?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
pub fn export_insights_csv(db: &Database, kind: &str, query: InsightsQuery) -> AppResult<String> {
    let mut buf = Vec::new();
    write_insights_csv(db, kind, query, &mut buf)?;
    String::from_utf8(buf).map_err(|err| AppError::Validation(format!("UTF-8 export error: {err}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::services::{tag_service, task_service};

    fn utc_ms(y: i32, m: u32, d: u32, h: u32, min: u32) -> i64 {
        NaiveDate::from_ymd_opt(y, m, d)
            .unwrap()
            .and_hms_opt(h, min, 0)
            .unwrap()
            .and_utc()
            .timestamp_millis()
    }

    #[test]
    fn escapes_csv_and_prevents_formula_injection() {
        assert_eq!(escape_csv_cell("hello"), "hello");
        assert_eq!(escape_csv_cell("a,b"), "\"a,b\"");
        assert_eq!(escape_csv_cell("=SUM(A1)"), "'=SUM(A1)");
        assert_eq!(escape_csv_cell("+cmd"), "'+cmd");
        assert_eq!(escape_csv_cell("-1"), "'-1");
        assert_eq!(escape_csv_cell("@evil"), "'@evil");
        assert_eq!(escape_csv_cell("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(escape_csv_cell("日本語 🚀"), "日本語 🚀");
    }

    #[test]
    fn splits_unpaused_cross_midnight_session_and_falls_back_for_paused() {
        // 2026-12-01 23:30 UTC -> 2026-12-02 00:30 UTC (unpaused 60m)
        let s = utc_ms(2026, 12, 1, 23, 30);
        let e = utc_ms(2026, 12, 2, 0, 30);
        let split = split_session_by_local_day(s, Some(e), 3_600_000, 0, Some(0));
        assert_eq!(split.len(), 2);
        assert_eq!(split[0].0, NaiveDate::from_ymd_opt(2026, 12, 1).unwrap());
        assert_eq!(split[0].2, 1_800_000);
        assert_eq!(split[1].0, NaiveDate::from_ymd_opt(2026, 12, 2).unwrap());
        assert_eq!(split[1].2, 1_800_000);

        // Legacy paused record cannot reconstruct pause placement -> honest start-day fallback
        let paused_split =
            split_session_by_local_day(s, Some(e + 600_000), 3_600_000, 600_000, Some(0));
        assert_eq!(paused_split.len(), 1);
        assert_eq!(
            paused_split[0].0,
            NaiveDate::from_ymd_opt(2026, 12, 1).unwrap()
        );
        assert_eq!(paused_split[0].2, 3_600_000);

        // Verify report attributes exactly 30m to Day 2 even though the session started on Day 1.
        let db = Database::open_in_memory().expect("db");
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO time_entries VALUES ('xm-1', NULL, 'Midnight work', 'stopwatch', ?1, ?2, 3600000, 0, 'completed', NULL, ?2, ?1, ?2)",
                params![s, e],
            )
            .expect("insert");
        }
        let day2_report = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: utc_ms(2026, 12, 2, 0, 0),
                end_ms: utc_ms(2026, 12, 3, 0, 0),
                prev_start_ms: Some(utc_ms(2026, 12, 1, 0, 0)),
                prev_end_ms: Some(utc_ms(2026, 12, 2, 0, 0)),
                tz_offset_minutes: Some(0),
                group_by: "day".into(),
            },
        )
        .expect("report");
        assert_eq!(day2_report.overview.total_productive_ms, 1_800_000);
        assert_eq!(
            day2_report.overview.prev_total_productive_ms,
            Some(1_800_000)
        );
    }

    #[test]
    fn computes_streaks_across_leap_years_year_boundaries_and_over_365_days() {
        let mut active = HashSet::new();
        // 400 consecutive days ending 2026-01-05 (spans 2024->2025->2026 and > 365 days!)
        let end = NaiveDate::from_ymd_opt(2026, 1, 5).unwrap();
        for i in 0..400 {
            active.insert(end - chrono::Duration::days(i));
        }
        let (cur, longest) = compute_streaks(&active, utc_ms(2026, 1, 5, 12, 0), Some(0));
        assert_eq!(cur, 400);
        assert_eq!(longest, 400);

        // Leap year continuity: Feb 28 -> Feb 29 -> Mar 1 in 2024
        let mut leap = HashSet::new();
        leap.insert(NaiveDate::from_ymd_opt(2024, 2, 28).unwrap());
        leap.insert(NaiveDate::from_ymd_opt(2024, 2, 29).unwrap());
        leap.insert(NaiveDate::from_ymd_opt(2024, 3, 1).unwrap());
        let (lcur, llongest) = compute_streaks(&leap, utc_ms(2024, 3, 1, 9, 0), Some(0));
        assert_eq!(lcur, 3);
        assert_eq!(llongest, 3);
    }

    #[test]
    fn exports_complete_csv_exceeding_all_previous_limits() {
        let db = Database::open_in_memory().expect("db");
        let base = utc_ms(2025, 1, 1, 8, 0);
        {
            let mut conn = db.lock().expect("lock");
            let tx = conn.transaction().expect("tx");
            // 20,500 completion events (exceeds old 20,000 cap)
            for i in 0..20_500_i64 {
                tx.execute(
                    "INSERT INTO task_completion_events VALUES (?1, NULL, 'Task', NULL, 'List', NULL, 'manual', ?2, ?2)",
                    params![format!("ce-{i:05}"), base + i * 1_000],
                )
                .expect("ce");
            }
            // 20,500 time entries (exceeds old 20,000 cap)
            for i in 0..20_500_i64 {
                let ts = base + i * 1_000;
                tx.execute(
                    "INSERT INTO time_entries VALUES (?1, NULL, 'Work', 'stopwatch', ?2, ?3, 60000, 0, 'completed', NULL, ?3, ?2, ?3)",
                    params![format!("te-{i:05}"), ts, ts + 60_000],
                )
                .expect("te");
            }
            // 5,200 focus sessions (exceeds old 5,000 cap)
            for i in 0..5_200_i64 {
                let ts = base + i * 1_000;
                tx.execute(
                    "INSERT INTO focus_sessions VALUES (?1, NULL, 'Focus', 'focus', 1500000, 1500000, 0, 1, 'completed', ?2, ?3, ?3, ?3)",
                    params![format!("fs-{i:05}"), ts, ts + 1_500_000],
                )
                .expect("fs");
            }
            tx.commit().expect("commit");
        }
        let q = InsightsQuery {
            start_ms: base - 10_000,
            end_ms: base + 30_000_000,
            prev_start_ms: None,
            prev_end_ms: None,
            tz_offset_minutes: Some(0),
            group_by: "day".into(),
        };
        let t0 = std::time::Instant::now();
        let ce_csv = export_insights_csv(&db, "task_completions", q.clone()).expect("ce csv");
        let te_csv = export_insights_csv(&db, "time_entries", q.clone()).expect("te csv");
        let fs_csv = export_insights_csv(&db, "focus_sessions", q).expect("fs csv");
        let export_ms = t0.elapsed().as_millis();
        assert_eq!(ce_csv.lines().count(), 20_501); // header + 20,500 rows
        assert_eq!(te_csv.lines().count(), 20_501); // header + 20,500 rows
        assert_eq!(fs_csv.lines().count(), 5_201); // header + 5,200 rows
        assert!(export_ms < 10_000, "CSV exports too slow: {export_ms}ms");
    }

    #[test]
    fn computes_additive_multi_tag_allocation_zero_days_and_estimates() {
        let db = Database::open_in_memory().expect("db");
        let t = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Multi-tag task".into(),
                ..Default::default()
            },
        )
        .expect("task");
        let tag1 = tag_service::create_tag(
            &db,
            crate::models::tag::CreateTagInput {
                name: "Work".into(),
                color: None,
            },
        )
        .expect("tag1");
        let tag2 = tag_service::create_tag(
            &db,
            crate::models::tag::CreateTagInput {
                name: "Design".into(),
                color: None,
            },
        )
        .expect("tag2");
        tag_service::set_task_tags(
            &db,
            crate::models::tag::SetTaskTagsInput {
                task_id: t.id.clone(),
                tag_ids: vec![tag1.id, tag2.id],
            },
        )
        .expect("set tags");
        crate::services::time_tracking_service::set_task_estimate(&db, &t.id, Some(3_600_000))
            .expect("estimate");

        let now = now_unix_millis().expect("now");
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO time_entries VALUES ('e1', ?1, 'Multi-tag task', 'stopwatch', ?2, ?3, 3600000, 0, 'completed', NULL, ?3, ?2, ?3)",
                params![t.id, now - 3_600_000, now],
            )
            .expect("entry");
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('f1', ?1, 'Multi-tag task', 'focus', 1500000, 1500000, 0, 1, 'completed', ?2, ?3, ?3, ?3)",
                params![t.id, now - 6_000_000, now - 4_500_000],
            )
            .expect("focus");
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('b1', ?1, 'Multi-tag task', 'shortBreak', 300000, 300000, 0, 1, 'completed', ?2, ?3, ?3, ?3)",
                params![t.id, now - 4_500_000, now - 4_200_000],
            )
            .expect("break");
            conn.execute("UPDATE tasks SET completed = 1 WHERE id = ?1", [&t.id])
                .expect("complete");
            record_completion_event(&conn, &t.id, &t.title, "default", None, "manual", now)
                .expect("event");
        }

        let report = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: now - 6 * MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: Some(0),
                group_by: "day".into(),
            },
        )
        .expect("report");

        // Zero-activity days are included chronologically (7 days total).
        assert!(report.buckets.len() >= 7);
        assert_eq!(report.overview.tasks_completed, 1);
        assert_eq!(report.overview.stopwatch_ms, 3_600_000);
        assert_eq!(report.overview.task_focus_ms, 1_500_000);
        assert_eq!(report.overview.total_productive_ms, 5_100_000);
        assert_eq!(report.overview.short_break_count, 1);
        assert_eq!(report.overview.current_streak, 1);
        assert_eq!(report.overview.legacy_completed_without_event, 0);

        let tag_sum: i64 = report.by_tag.iter().map(|i| i.duration_ms).sum();
        assert_eq!(tag_sum, report.overview.total_productive_ms);

        assert_eq!(report.estimates.evaluated_count, 1);
        assert_eq!(report.estimates.exceeded_estimate_count, 1);

        let csv = export_insights_csv(
            &db,
            "daily_summary",
            InsightsQuery {
                start_ms: now - 6 * MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: Some(0),
                group_by: "day".into(),
            },
        )
        .expect("csv");
        assert!(csv.starts_with("bucket,label,stopwatch_ms,"));
        assert!(csv.contains("5100000"));
    }

    #[test]
    fn benchmarks_1000_tasks_10000_entries_5000_focus_across_one_year() {
        let db = Database::open_in_memory().expect("db");
        let now = now_unix_millis().expect("now");
        {
            let mut conn = db.lock().expect("lock");
            let tx = conn.transaction().expect("tx");
            for i in 0..1000 {
                tx.execute(
                    "INSERT INTO tasks (id, list_id, title, completed, priority, position, created_at, updated_at) VALUES (?1, 'default', 'Bench Task', ?2, 'none', ?3, ?4, ?4)",
                    params![format!("bt-{i}"), if i % 2 == 0 { 1 } else { 0 }, i, now - 200 * MS_PER_DAY],
                )
                .expect("task");
            }
            for i in 0..10_000 {
                let ts = now - ((i % 365) as i64) * MS_PER_DAY;
                tx.execute(
                    "INSERT INTO time_entries VALUES (?1, ?2, 'Bench Task', 'stopwatch', ?3, ?4, 600000, 0, 'completed', NULL, ?4, ?3, ?4)",
                    params![format!("be-{i}"), format!("bt-{}", i % 1000), ts, ts + 600_000],
                )
                .expect("te");
            }
            for i in 0..5_000 {
                let ts = now - ((i % 365) as i64) * MS_PER_DAY;
                tx.execute(
                    "INSERT INTO focus_sessions VALUES (?1, ?2, 'Bench Task', 'focus', 1500000, 1500000, 0, 1, 'completed', ?3, ?4, ?4, ?4)",
                    params![format!("bf-{i}"), format!("bt-{}", i % 1000), ts, ts + 1_500_000],
                )
                .expect("fs");
            }
            tx.commit().expect("commit");
        }
        let started = std::time::Instant::now();
        let report = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: now - 365 * MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: None,
                group_by: "month".into(),
            },
        )
        .expect("report");
        let elapsed_ms = started.elapsed().as_millis();
        eprintln!(
            "BENCH_INSIGHTS_1Y elapsed_ms={elapsed_ms} focus_sessions={} productive_ms={} buckets={}",
            report.overview.completed_focus_sessions,
            report.overview.total_productive_ms,
            report.buckets.len()
        );
        assert_eq!(report.overview.completed_focus_sessions, 5_000);
        assert!(
            elapsed_ms < 2_000,
            "Insights query too slow: {elapsed_ms}ms"
        );
    }

    #[test]
    fn combines_focus_stopwatch_and_manual_510s_excluding_breaks_and_paused_time() {
        let db = Database::open_in_memory().expect("db");
        let now = now_unix_millis().expect("now");
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT INTO tasks (id, list_id, title, completed, priority, position, created_at, updated_at) VALUES ('t-510', 'default', 'Exact 510s Task', 0, 'none', 0, ?1, ?1)",
                params![now - 1_000_000],
            )
            .expect("task");

            // Two completed Focus sessions: 60s + 60s = 120s (with 20s + 15s paused time excluded)
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('f-1', 't-510', 'Exact 510s Task', 'focus', 60000, 60000, 20000, 1, 'completed', ?1, ?2, ?2, ?2)",
                params![now - 900_000, now - 820_000],
            )
            .expect("focus 1");
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('f-2', 't-510', 'Exact 510s Task', 'focus', 60000, 60000, 15000, 2, 'completed', ?1, ?2, ?2, ?2)",
                params![now - 700_000, now - 625_000],
            )
            .expect("focus 2");

            // Completed short break (60s) and cancelled long break (30s) must both be excluded
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('b-1', 't-510', 'Exact 510s Task', 'shortBreak', 60000, 60000, 0, 1, 'completed', ?1, ?2, ?2, ?2)",
                params![now - 820_000, now - 760_000],
            )
            .expect("short break");
            conn.execute(
                "INSERT INTO focus_sessions VALUES ('b-2', 't-510', 'Exact 510s Task', 'longBreak', 300000, 30000, 0, 2, 'cancelled', ?1, ?2, ?2, ?2)",
                params![now - 625_000, now - 595_000],
            )
            .expect("long break");

            // Stopwatch entry: 90s active (with 45s paused time excluded)
            conn.execute(
                "INSERT INTO time_entries VALUES ('sw-1', 't-510', 'Exact 510s Task', 'stopwatch', ?1, ?2, 90000, 45000, 'completed', NULL, ?2, ?1, ?2)",
                params![now - 500_000, now - 365_000],
            )
            .expect("stopwatch");

            // Manual entry: 300s (5m)
            conn.execute(
                "INSERT INTO time_entries VALUES ('mn-1', 't-510', 'Exact 510s Task', 'manual', ?1, ?2, 300000, 0, 'completed', 'Manual log', ?2, ?1, ?2)",
                params![now - 300_000, now],
            )
            .expect("manual");
        }

        let report = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: now - MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: Some(0),
                group_by: "day".into(),
            },
        )
        .expect("report");

        assert_eq!(report.overview.completed_focus_sessions, 2);
        assert_eq!(report.overview.task_focus_ms, 120_000);
        assert_eq!(report.overview.stopwatch_ms, 90_000);
        assert_eq!(report.overview.manual_ms, 300_000);
        assert_eq!(report.overview.total_productive_ms, 510_000);

        // When include_focus_in_time_totals is false, productive total excludes Focus (90s + 300s = 390s)
        {
            let conn = db.lock().expect("lock");
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value, updated_at) VALUES ('app_preferences', '{\"includeFocusInTimeTotals\":false}', ?1)",
                params![now],
            )
            .expect("prefs");
        }
        let report_no_focus = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: now - MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: Some(0),
                group_by: "day".into(),
            },
        )
        .expect("report without focus");
        assert_eq!(report_no_focus.overview.total_productive_ms, 390_000);
    }
}
