use chrono::{Datelike, Days, Local, LocalResult, NaiveDate, NaiveTime, TimeZone};

use crate::models::error::{AppError, AppResult};
use crate::models::task::{RecurrenceKind, RecurrenceRule};

pub fn parse_iso_date(raw: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d")
        .map_err(|_| AppError::Validation("Date must use YYYY-MM-DD format".into()))
}

pub fn format_iso_date(date: NaiveDate) -> String {
    date.format("%Y-%m-%d").to_string()
}

pub fn validate_recurrence_rule(rule: &RecurrenceRule) -> AppResult<RecurrenceRule> {
    let interval = rule.interval.max(1);
    if interval > 365 {
        return Err(AppError::Validation(
            "Recurrence interval cannot exceed 365".into(),
        ));
    }

    let mut weekdays: Vec<u8> = rule
        .weekdays
        .iter()
        .copied()
        .filter(|d| (1..=7).contains(d))
        .collect();
    weekdays.sort_unstable();
    weekdays.dedup();

    let end_date = match &rule.end_date {
        Some(raw) if !raw.trim().is_empty() => {
            let parsed = parse_iso_date(raw)?;
            Some(format_iso_date(parsed))
        }
        _ => None,
    };

    if let Some(max) = rule.max_occurrences {
        if max == 0 {
            return Err(AppError::Validation(
                "Recurrence occurrence limit must be at least 1".into(),
            ));
        }
    }

    Ok(RecurrenceRule {
        kind: rule.kind,
        interval,
        weekdays,
        end_date,
        max_occurrences: rule.max_occurrences,
        completed_count: rule.completed_count,
    })
}

fn days_in_month(year: i32, month: u32) -> u32 {
    let next = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)
    };
    next.and_then(|d| d.pred_opt())
        .map(|d| d.day())
        .unwrap_or(28)
}

fn add_months_clamped(date: NaiveDate, months: u32) -> Option<NaiveDate> {
    let total_months = date.year() * 12 + (date.month() as i32 - 1) + months as i32;
    let target_year = total_months.div_euclid(12);
    let target_month = (total_months.rem_euclid(12) + 1) as u32;
    let max_day = days_in_month(target_year, target_month);
    let target_day = date.day().min(max_day);
    NaiveDate::from_ymd_opt(target_year, target_month, target_day)
}

/// Computes the next occurrence due date from `anchor` according to `rule`,
/// returning `None` if `max_occurrences` or `end_date` has been reached.
pub fn next_occurrence_date(anchor: NaiveDate, rule: &RecurrenceRule) -> Option<NaiveDate> {
    let next_completed = rule.completed_count.saturating_add(1);
    if let Some(max) = rule.max_occurrences {
        if next_completed >= max {
            return None;
        }
    }

    let interval = rule.interval.max(1);
    let candidate = match rule.kind {
        RecurrenceKind::Daily => anchor.checked_add_days(Days::new(u64::from(interval)))?,
        RecurrenceKind::Weekdays => {
            let mut d = anchor.checked_add_days(Days::new(1))?;
            while d.weekday().number_from_monday() >= 6 {
                d = d.checked_add_days(Days::new(1))?;
            }
            d
        }
        RecurrenceKind::Weekly | RecurrenceKind::Custom => {
            if rule.weekdays.is_empty() {
                let step_days = if rule.kind == RecurrenceKind::Weekly {
                    u64::from(interval) * 7
                } else {
                    u64::from(interval)
                };
                anchor.checked_add_days(Days::new(step_days))?
            } else {
                let current_wd = anchor.weekday().number_from_monday() as u8;
                if let Some(&next_wd) = rule.weekdays.iter().find(|&&wd| wd > current_wd) {
                    anchor.checked_add_days(Days::new(u64::from(next_wd - current_wd)))?
                } else {
                    let first_wd = rule.weekdays[0];
                    let days_to_next_week_start = 7 - u64::from(current_wd) + 1;
                    let extra_weeks = u64::from(interval.saturating_sub(1)) * 7;
                    let offset = days_to_next_week_start + extra_weeks + u64::from(first_wd - 1);
                    anchor.checked_add_days(Days::new(offset))?
                }
            }
        }
        RecurrenceKind::Monthly => add_months_clamped(anchor, interval)?,
        RecurrenceKind::Yearly => add_months_clamped(anchor, interval * 12)?,
    };

    if let Some(end_raw) = &rule.end_date {
        if let Ok(end) = parse_iso_date(end_raw) {
            if candidate > end {
                return None;
            }
        }
    }

    Some(candidate)
}

/// Preserves local wall-clock time-of-day from `old_reminder_ms` onto `next_date`,
/// handling DST transitions gracefully.
pub fn shift_reminder_to_date(old_reminder_ms: i64, next_date: NaiveDate) -> Option<i64> {
    let old_local = Local.timestamp_millis_opt(old_reminder_ms).single()?;
    let time: NaiveTime = old_local.time();
    let naive_next = next_date.and_time(time);
    let resolved = match Local.from_local_datetime(&naive_next) {
        LocalResult::Single(dt) => dt,
        LocalResult::Ambiguous(earliest, _) => earliest,
        LocalResult::None => {
            // Spring-forward gap: advance 1 hour so the reminder still fires cleanly.
            let shifted = naive_next + chrono::Duration::hours(1);
            match Local.from_local_datetime(&shifted) {
                LocalResult::Single(dt) | LocalResult::Ambiguous(dt, _) => dt,
                LocalResult::None => return None,
            }
        }
    };
    Some(resolved.timestamp_millis())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).expect("valid date")
    }

    #[test]
    fn daily_and_weekdays_recurrence() {
        let daily = RecurrenceRule {
            kind: RecurrenceKind::Daily,
            interval: 2,
            weekdays: vec![],
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        assert_eq!(
            next_occurrence_date(d(2026, 12, 20), &daily),
            Some(d(2026, 12, 22))
        );

        let weekdays = RecurrenceRule {
            kind: RecurrenceKind::Weekdays,
            interval: 1,
            weekdays: vec![],
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        // Friday 2026-12-18 -> Monday 2026-12-21
        assert_eq!(
            next_occurrence_date(d(2026, 12, 18), &weekdays),
            Some(d(2026, 12, 21))
        );
    }

    #[test]
    fn weekly_selected_weekdays_and_interval() {
        let rule = RecurrenceRule {
            kind: RecurrenceKind::Weekly,
            interval: 2,
            weekdays: vec![1, 3, 5], // Mon, Wed, Fri
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        // Monday 2026-12-21 -> Wednesday 2026-12-23
        assert_eq!(
            next_occurrence_date(d(2026, 12, 21), &rule),
            Some(d(2026, 12, 23))
        );
        // Friday 2026-12-25 -> +2 weeks Monday 2027-01-04
        assert_eq!(
            next_occurrence_date(d(2026, 12, 25), &rule),
            Some(d(2027, 1, 4))
        );
    }

    #[test]
    fn monthly_and_leap_year_clamping() {
        let monthly = RecurrenceRule {
            kind: RecurrenceKind::Monthly,
            interval: 1,
            weekdays: vec![],
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        // Jan 31 -> Feb 29 in leap year 2024
        assert_eq!(
            next_occurrence_date(d(2024, 1, 31), &monthly),
            Some(d(2024, 2, 29))
        );
        // Jan 31 -> Feb 28 in non-leap year 2025
        assert_eq!(
            next_occurrence_date(d(2025, 1, 31), &monthly),
            Some(d(2025, 2, 28))
        );

        let yearly = RecurrenceRule {
            kind: RecurrenceKind::Yearly,
            interval: 1,
            weekdays: vec![],
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        // Feb 29 2024 -> Feb 28 2025
        assert_eq!(
            next_occurrence_date(d(2024, 2, 29), &yearly),
            Some(d(2025, 2, 28))
        );
    }

    #[test]
    fn respects_end_date_and_max_occurrences() {
        let limited = RecurrenceRule {
            kind: RecurrenceKind::Daily,
            interval: 1,
            weekdays: vec![],
            end_date: Some("2026-12-22".into()),
            max_occurrences: Some(2),
            completed_count: 0,
        };
        assert_eq!(
            next_occurrence_date(d(2026, 12, 20), &limited),
            Some(d(2026, 12, 21))
        );

        let reached_count = RecurrenceRule {
            completed_count: 1,
            ..limited.clone()
        };
        assert_eq!(next_occurrence_date(d(2026, 12, 21), &reached_count), None);

        let past_end = RecurrenceRule {
            max_occurrences: None,
            ..limited
        };
        assert_eq!(next_occurrence_date(d(2026, 12, 22), &past_end), None);
    }
}
