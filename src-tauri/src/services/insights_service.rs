use std::collections::{BTreeMap, HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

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

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

/// Converts UTC Unix ms + local timezone offset (minutes east of UTC) to `(YYYY, MM, DD, hour, weekday_0_sun)`.
fn local_ymd_hw(utc_ms: i64, tz_offset_minutes: i32) -> (i32, u32, u32, u32, u32) {
    let local_ms = utc_ms.saturating_add(i64::from(tz_offset_minutes) * 60_000);
    let days = local_ms.div_euclid(MS_PER_DAY);
    let rem_ms = local_ms.rem_euclid(MS_PER_DAY);
    let hour = (rem_ms / 3_600_000) as u32;
    let weekday = (days + 4).rem_euclid(7) as u32; // 1970-01-01 was Thursday (4)
    let (y, m, d) = civil_from_days(days);
    (y, m, d, hour, weekday)
}

/// Howard Hinnant's civil-from-days algorithm (exact proleptic Gregorian calendar, zero deps).
fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y as i32, m as u32, d as u32)
}

fn date_key(utc_ms: i64, tz_offset_minutes: i32) -> String {
    let (y, m, d, _, _) = local_ymd_hw(utc_ms, tz_offset_minutes);
    format!("{y:04}-{m:02}-{d:02}")
}

fn bucket_key_and_label(utc_ms: i64, tz_offset_minutes: i32, group_by: &str) -> (String, String) {
    let (y, m, d, _, wd) = local_ymd_hw(utc_ms, tz_offset_minutes);
    match group_by {
        "month" => {
            let month_names = [
                "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
            ];
            let mn = month_names
                .get((m.saturating_sub(1)) as usize)
                .copied()
                .unwrap_or("?");
            (format!("{y:04}-{m:02}"), format!("{mn} {y}"))
        }
        "week" => {
            let local_ms = utc_ms.saturating_add(i64::from(tz_offset_minutes) * 60_000);
            let days = local_ms.div_euclid(MS_PER_DAY);
            let days_from_mon = (i64::from(wd) + 6) % 7;
            let mon_days = days - days_from_mon;
            let (wy, wm, wd_day) = civil_from_days(mon_days);
            (
                format!("{wy:04}-{wm:02}-{wd_day:02}"),
                format!("{wm:02}/{wd_day:02}"),
            )
        }
        _ => (format!("{y:04}-{m:02}-{d:02}"), format!("{m:02}/{d:02}")),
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

pub fn list_completion_events(
    db: &Database,
    limit: Option<u32>,
) -> AppResult<Vec<TaskCompletionEvent>> {
    let conn = db.lock()?;
    let lim = i64::from(limit.unwrap_or(5000).clamp(1, 20_000));
    let mut stmt = conn.prepare(
        "
        SELECT id, task_id, task_title_snapshot, list_id, list_name_snapshot,
               recurrence_series_id, source, completed_at, created_at
        FROM task_completion_events
        ORDER BY completed_at DESC
        LIMIT ?1
        ",
    )?;
    let rows = stmt.query_map([lim], |row| {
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

    let mut buckets_map: BTreeMap<String, TimeBucket> = BTreeMap::new();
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
            // Equal allocation across multiple tags so tag totals are strictly additive.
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

    // 1. Completed stopwatch & manual entries in selected period.
    {
        let mut stmt = conn.prepare(
            "
            SELECT task_id, task_title_snapshot, source, started_at, duration_ms
            FROM time_entries
            WHERE status = 'completed' AND duration_ms > 0
              AND started_at >= ?1 AND started_at < ?2
            ",
        )?;
        let rows = stmt.query_map(params![query.start_ms, query.end_ms], |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })?;
        for r in rows {
            let (tid, snap, source, started_at, dur) = r?;
            let (bkey, blabel) = bucket_key_and_label(started_at, tz, group_by);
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
                manual_ms += dur;
                bucket.manual_ms += dur;
            } else {
                stopwatch_ms += dur;
                bucket.stopwatch_ms += dur;
            }
            bucket.total_ms += dur;
            *day_totals.entry(date_key(started_at, tz)).or_insert(0) += dur;
            add_productive_attribution(
                tid.as_deref(),
                snap.as_deref(),
                dur,
                &mut by_task_map,
                &mut by_list_map,
                &mut by_tag_map,
            );
        }
    }

    // 2. Authoritative Pomodoro sessions in selected period.
    {
        let mut stmt = conn.prepare(
            "
            SELECT task_id, task_title_snapshot, session_type, status, started_at, actual_focused_ms
            FROM focus_sessions
            WHERE started_at >= ?1 AND started_at < ?2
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
                row.get::<_, i64>(5)?,
            ))
        })?;
        for r in rows {
            let (tid, snap, stype, status, started_at, dur) = r?;
            if stype == "shortBreak" {
                if status == "completed" {
                    short_break_count += 1;
                }
                continue;
            }
            if stype == "longBreak" {
                if status == "completed" {
                    long_break_count += 1;
                }
                continue;
            }
            if status == "completed" {
                completed_focus_sessions += 1;
                completed_focus_total_ms += dur;
            } else if status == "cancelled" {
                interrupted_focus_sessions += 1;
                partial_focus_ms += dur.max(0);
            }
            if dur <= 0 {
                continue;
            }
            let (_, _, _, hour, _) = local_ymd_hw(started_at, tz);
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

            let (bkey, blabel) = bucket_key_and_label(started_at, tz, group_by);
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
            if status == "completed" {
                bucket.focus_sessions_completed += 1;
            }
            if tid.is_some() {
                task_focus_ms += dur;
                if include_focus {
                    bucket.task_focus_ms += dur;
                    bucket.total_ms += dur;
                    *day_totals.entry(date_key(started_at, tz)).or_insert(0) += dur;
                    add_productive_attribution(
                        tid.as_deref(),
                        snap.as_deref(),
                        dur,
                        &mut by_task_map,
                        &mut by_list_map,
                        &mut by_tag_map,
                    );
                }
            } else {
                standalone_focus_ms += dur;
                if include_focus {
                    bucket.standalone_focus_ms += dur;
                    bucket.total_ms += dur;
                    *day_totals.entry(date_key(started_at, tz)).or_insert(0) += dur;
                    add_productive_attribution(
                        None,
                        snap.as_deref(),
                        dur,
                        &mut by_task_map,
                        &mut by_list_map,
                        &mut by_tag_map,
                    );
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
            let (bkey, blabel) = bucket_key_and_label(ts, tz, group_by);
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

    // 4. Previous period totals for honest delta comparison.
    let (prev_tasks_completed, prev_total_productive_ms, prev_completed_focus_sessions) = if let (
        Some(ps),
        Some(pe),
    ) =
        (query.prev_start_ms, query.prev_end_ms)
    {
        let pt: u64 = conn.query_row(
                "SELECT COUNT(*) FROM task_completion_events WHERE completed_at >= ?1 AND completed_at < ?2",
                params![ps, pe],
                |row| row.get::<_, i64>(0),
            )? as u64;
        let p_te: i64 = conn.query_row(
                "SELECT COALESCE(SUM(duration_ms), 0) FROM time_entries WHERE status = 'completed' AND duration_ms > 0 AND started_at >= ?1 AND started_at < ?2",
                params![ps, pe],
                |row| row.get(0),
            )?;
        let p_fs: i64 = conn.query_row(
                "SELECT COALESCE(SUM(actual_focused_ms), 0) FROM focus_sessions WHERE session_type = 'focus' AND status IN ('completed', 'cancelled') AND actual_focused_ms > 0 AND started_at >= ?1 AND started_at < ?2",
                params![ps, pe],
                |row| row.get(0),
            )?;
        let p_fc: u64 = conn.query_row(
                "SELECT COUNT(*) FROM focus_sessions WHERE session_type = 'focus' AND status = 'completed' AND started_at >= ?1 AND started_at < ?2",
                params![ps, pe],
                |row| row.get::<_, i64>(0),
            )? as u64;
        (
            Some(pt),
            Some(p_te + if include_focus { p_fs } else { 0 }),
            Some(p_fc),
        )
    } else {
        (None, None, None)
    };

    // 5. Last 365 days heatmap + streaks.
    let now_ms = now_unix_millis().unwrap_or(query.end_ms);
    let heatmap_start = now_ms - 365 * MS_PER_DAY;
    let mut hm_map: BTreeMap<String, HeatmapDay> = BTreeMap::new();
    let mut active_day_set: HashSet<String> = HashSet::new();
    let mut weekday_counts = [0_u64; 7];

    {
        let mut stmt = conn
            .prepare("SELECT completed_at FROM task_completion_events WHERE completed_at >= ?1")?;
        let rows = stmt.query_map([heatmap_start], |row| row.get::<_, i64>(0))?;
        for r in rows {
            let ts = r?;
            let dk = date_key(ts, tz);
            let (_, _, _, _, wd) = local_ymd_hw(ts, tz);
            if let Some(c) = weekday_counts.get_mut(wd as usize) {
                *c += 1;
            }
            active_day_set.insert(dk.clone());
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
    {
        let mut stmt = conn.prepare(
            "SELECT started_at, duration_ms FROM time_entries WHERE status = 'completed' AND duration_ms > 0 AND started_at >= ?1",
        )?;
        let rows = stmt.query_map([heatmap_start], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
        })?;
        for r in rows {
            let (ts, dur) = r?;
            let dk = date_key(ts, tz);
            active_day_set.insert(dk.clone());
            hm_map
                .entry(dk.clone())
                .or_insert(HeatmapDay {
                    date: dk,
                    tasks_completed: 0,
                    productive_ms: 0,
                    focus_sessions: 0,
                })
                .productive_ms += dur;
        }
    }
    {
        let mut stmt = conn.prepare(
            "SELECT started_at, actual_focused_ms, status FROM focus_sessions WHERE session_type = 'focus' AND status IN ('completed', 'cancelled') AND actual_focused_ms > 0 AND started_at >= ?1",
        )?;
        let rows = stmt.query_map([heatmap_start], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?;
        for r in rows {
            let (ts, dur, status) = r?;
            let dk = date_key(ts, tz);
            active_day_set.insert(dk.clone());
            let entry = hm_map.entry(dk.clone()).or_insert(HeatmapDay {
                date: dk,
                tasks_completed: 0,
                productive_ms: 0,
                focus_sessions: 0,
            });
            if include_focus {
                entry.productive_ms += dur;
            }
            if status == "completed" {
                entry.focus_sessions += 1;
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

    // 6. Estimate accuracy for completed tasks with valid estimates.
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
        let te_sum: i64 = conn.query_row(
            "SELECT COALESCE(SUM(duration_ms), 0) FROM time_entries WHERE task_id = ?1 AND status = 'completed' AND duration_ms > 0",
            [tid],
            |row| row.get(0),
        )?;
        let fs_sum: i64 = if include_focus {
            conn.query_row(
                "SELECT COALESCE(SUM(actual_focused_ms), 0) FROM focus_sessions WHERE task_id = ?1 AND session_type = 'focus' AND status IN ('completed', 'cancelled') AND actual_focused_ms > 0",
                [tid],
                |row| row.get(0),
            )?
        } else {
            0
        };
        let actual_ms = te_sum + fs_sum;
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
    let period_days = ((query.end_ms - query.start_ms) / MS_PER_DAY).max(1);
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
    active_days: &HashSet<String>,
    now_ms: i64,
    tz_offset_minutes: i32,
) -> (u32, u32) {
    if active_days.is_empty() {
        return (0, 0);
    }
    let today_days =
        (now_ms.saturating_add(i64::from(tz_offset_minutes) * 60_000)).div_euclid(MS_PER_DAY);
    let mut current = 0_u32;
    let mut cursor = today_days;
    // Allow today to be inactive while yesterday still preserves the active streak.
    let (ty, tm, td) = civil_from_days(cursor);
    if !active_days.contains(&format!("{ty:04}-{tm:02}-{td:02}")) {
        cursor -= 1;
    }
    loop {
        let (y, m, d) = civil_from_days(cursor);
        if active_days.contains(&format!("{y:04}-{m:02}-{d:02}")) {
            current += 1;
            cursor -= 1;
        } else {
            break;
        }
    }

    let mut sorted: Vec<i64> = active_days
        .iter()
        .filter_map(|s| parse_ymd_days(s))
        .collect();
    sorted.sort_unstable();
    let mut longest = 0_u32;
    let mut run = 0_u32;
    let mut prev: Option<i64> = None;
    for day in sorted {
        if prev == Some(day - 1) {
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

fn parse_ymd_days(raw: &str) -> Option<i64> {
    let mut parts = raw.split('-');
    let y: i64 = parts.next()?.parse().ok()?;
    let m: i64 = parts.next()?.parse().ok()?;
    let d: i64 = parts.next()?.parse().ok()?;
    let y_adj = y - if m <= 2 { 1 } else { 0 };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let mp = (if m > 2 { m - 3 } else { m + 9 }) as u64;
    let doy = (153 * mp + 2) / 5 + d as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe as i64 - 719_468)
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

pub fn export_insights_csv(db: &Database, kind: &str, query: InsightsQuery) -> AppResult<String> {
    let mut out = String::new();
    match kind {
        "task_completions" => {
            out.push_str("id,task_title,list_name,source,completed_at_utc_ms\n");
            let events = list_completion_events(db, Some(20_000))?;
            for e in events {
                if e.completed_at >= query.start_ms && e.completed_at < query.end_ms {
                    out.push_str(&format!(
                        "{},{},{},{},{}\n",
                        escape_csv_cell(&e.id),
                        escape_csv_cell(&e.task_title_snapshot),
                        escape_csv_cell(e.list_name_snapshot.as_deref().unwrap_or("")),
                        escape_csv_cell(&e.source),
                        e.completed_at
                    ));
                }
            }
        }
        "time_entries" => {
            out.push_str("id,task_title,source,status,started_at_utc_ms,ended_at_utc_ms,duration_ms,paused_duration_ms,notes\n");
            let entries =
                crate::services::time_tracking_service::list_all_time_entries(db, Some(20_000))?;
            for te in entries {
                if te.started_at >= query.start_ms && te.started_at < query.end_ms {
                    out.push_str(&format!(
                        "{},{},{},{},{},{},{},{},{}\n",
                        escape_csv_cell(&te.id),
                        escape_csv_cell(te.task_title_snapshot.as_deref().unwrap_or("")),
                        escape_csv_cell(te.source.as_str()),
                        escape_csv_cell(te.status.as_str()),
                        te.started_at,
                        te.ended_at.map(|v| v.to_string()).unwrap_or_default(),
                        te.duration_ms,
                        te.paused_duration_ms,
                        escape_csv_cell(te.notes.as_deref().unwrap_or(""))
                    ));
                }
            }
        }
        "focus_sessions" => {
            out.push_str("id,task_title,session_type,status,started_at_utc_ms,ended_at_utc_ms,planned_duration_ms,actual_focused_ms,paused_duration_ms\n");
            let sessions = crate::services::focus_service::list_focus_sessions(db, Some(5000))?;
            for fs in sessions {
                if fs.started_at >= query.start_ms && fs.started_at < query.end_ms {
                    out.push_str(&format!(
                        "{},{},{},{},{},{},{},{},{}\n",
                        escape_csv_cell(&fs.id),
                        escape_csv_cell(fs.task_title_snapshot.as_deref().unwrap_or("")),
                        escape_csv_cell(fs.session_type.as_str()),
                        escape_csv_cell(fs.status.as_str()),
                        fs.started_at,
                        fs.ended_at.map(|v| v.to_string()).unwrap_or_default(),
                        fs.planned_duration_ms,
                        fs.actual_focused_ms,
                        fs.paused_duration_ms
                    ));
                }
            }
        }
        _ => {
            // daily_summary
            out.push_str("bucket,label,stopwatch_ms,manual_ms,task_focus_ms,standalone_focus_ms,total_productive_ms,tasks_completed,focus_sessions_completed\n");
            let report = get_insights_report(db, query)?;
            for b in report.buckets {
                out.push_str(&format!(
                    "{},{},{},{},{},{},{},{},{}\n",
                    escape_csv_cell(&b.key),
                    escape_csv_cell(&b.label),
                    b.stopwatch_ms,
                    b.manual_ms,
                    b.task_focus_ms,
                    b.standalone_focus_ms,
                    b.total_ms,
                    b.tasks_completed,
                    b.focus_sessions_completed
                ));
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::services::{tag_service, task_service};

    #[test]
    fn escapes_csv_and_prevents_formula_injection() {
        assert_eq!(escape_csv_cell("hello"), "hello");
        assert_eq!(escape_csv_cell("a,b"), "\"a,b\"");
        assert_eq!(escape_csv_cell("=SUM(A1)"), "'=SUM(A1)");
        assert_eq!(escape_csv_cell("+cmd"), "'+cmd");
        assert_eq!(escape_csv_cell("-1"), "'-1");
        assert_eq!(escape_csv_cell("@evil"), "'@evil");
        assert_eq!(escape_csv_cell("say \"hi\""), "\"say \"\"hi\"\"\"");
    }

    #[test]
    fn computes_additive_multi_tag_allocation_streaks_and_estimates() {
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
            // 60m stopwatch on task with 2 tags -> 30m each (sum == 60m, strictly additive!)
            conn.execute(
                "INSERT INTO time_entries VALUES ('e1', ?1, 'Multi-tag task', 'stopwatch', ?2, ?3, 3600000, 0, 'completed', NULL, ?3, ?2, ?3)",
                params![t.id, now - 3_600_000, now],
            )
            .expect("entry");
            // Completed 25m focus session (included!) + 5m short break (excluded!)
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
            // Complete task & record completion event
            conn.execute("UPDATE tasks SET completed = 1 WHERE id = ?1", [&t.id])
                .expect("complete");
            record_completion_event(&conn, &t.id, &t.title, "default", None, "manual", now)
                .expect("event");
        }

        let report = get_insights_report(
            &db,
            InsightsQuery {
                start_ms: now - 7 * MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: 0,
                group_by: "day".into(),
            },
        )
        .expect("report");

        assert_eq!(report.overview.tasks_completed, 1);
        assert_eq!(report.overview.stopwatch_ms, 3_600_000);
        assert_eq!(report.overview.task_focus_ms, 1_500_000);
        assert_eq!(report.overview.total_productive_ms, 5_100_000);
        assert_eq!(report.overview.short_break_count, 1);
        assert_eq!(report.overview.current_streak, 1);
        assert_eq!(report.overview.legacy_completed_without_event, 0);

        // Sum of tag allocations must equal exact total_productive_ms (zero double counting!).
        let tag_sum: i64 = report.by_tag.iter().map(|i| i.duration_ms).sum();
        assert_eq!(tag_sum, report.overview.total_productive_ms);

        // Estimate accuracy: 60m est vs 85m actual -> exceeded.
        assert_eq!(report.estimates.evaluated_count, 1);
        assert_eq!(report.estimates.exceeded_estimate_count, 1);

        // CSV export contains header + row.
        let csv = export_insights_csv(
            &db,
            "daily_summary",
            InsightsQuery {
                start_ms: now - 7 * MS_PER_DAY,
                end_ms: now + 60_000,
                prev_start_ms: None,
                prev_end_ms: None,
                tz_offset_minutes: 0,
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
                tz_offset_minutes: 0,
                group_by: "month".into(),
            },
        )
        .expect("report");
        let elapsed_ms = started.elapsed().as_millis();
        assert_eq!(report.overview.completed_focus_sessions, 5_000);
        assert!(
            elapsed_ms < 2_000,
            "Insights query too slow: {elapsed_ms}ms"
        );
    }
}
