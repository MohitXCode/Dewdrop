# Productivity Insights

Dewdrop includes a calm, local-only Productivity Insights window (`900 × 680` default, `600 × 480` minimum) accessible from the widget header (`BarChart3` icon) or the Windows system tray (**Productivity Insights**).

## Calculation Rules

- **Zero double counting:** `focus_sessions` remains authoritative for Pomodoro time; `time_entries` stores stopwatch and manual historical entries. Breaks and paused durations are excluded from productive totals. Unverified offline recovery gaps are excluded.
- **Additive multi-tag attribution:** When a task has multiple tags, its productive duration is split equally across those tags (with any integer remainder assigned to the first tag) so the sum across all tags equals total productive time.
- **Completion history (`008_task_completion_events.sql`):** Completion events are recorded durably on task completion (`manual` or `auto`) and removed if the task is reopened so repeated cycles do not inflate totals. Legacy tasks completed before migration `008` are never assigned fabricated completion dates and are surfaced honestly as excluded.
- **Streaks:** Active days include any day with a completed task event, productive time entry, or completed focus session. The current streak allows today to be inactive while yesterday still preserves the active run.
- **Timezones & DST:** Local date bucketing uses the browser's current timezone offset (`tzOffsetMinutes`) passed to the Rust analytics service.
- **CSV Export:** Supports `daily_summary`, `task_completions`, `time_entries`, and `focus_sessions` via a native save dialog with UTF-8 encoding, RFC 4180 escaping, and spreadsheet formula-injection protection (neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r`).

## Privacy

All statistics are calculated locally on disk in SQLite. Dewdrop sends zero telemetry, uses no cloud sync, requires no account, and uses no AI APIs.

## Limitations

- Legacy records completed prior to migration `008` lack exact historical completion timestamps.
- Cross-midnight sessions are currently attributed to the local date of `started_at`.
