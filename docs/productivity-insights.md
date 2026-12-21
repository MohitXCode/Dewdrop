# Productivity Insights

Dewdrop includes a calm, local-only Productivity Insights window (`900 × 680` default, `600 × 480` minimum, independent from the main widget's `alwaysOnTop` preference) accessible from the widget header (`BarChart3` icon) or the Windows system tray (**Productivity Insights**).

## Calculation Rules

- **Zero double counting:** `focus_sessions` remains authoritative for Pomodoro time; `time_entries` stores stopwatch and manual historical entries. Breaks and paused durations are excluded from productive totals. Unverified offline recovery gaps are excluded.
- **Additive multi-tag attribution:** When a task has multiple tags, its productive duration is split equally across those tags (with any integer remainder assigned to the first tag) so the sum across all tags equals total productive time.
- **Completion history (`008_task_completion_events.sql`):** Completion events are recorded durably on task completion (`manual` or `auto`) and removed if the task is reopened so repeated cycles do not inflate totals. Legacy tasks completed before migration `008` are never assigned fabricated completion dates and are surfaced honestly as excluded.
- **Chronological zero-activity buckets:** Day, week (ISO Monday start), and month charts pre-populate every calendar bucket inside the selected period with zero values so empty days remain visible.
- **Daily average:** Computed by dividing total productive time by the exact count of local calendar days intersecting the selected period (handling 23-hour and 25-hour DST transition days).
- **Streaks:** Calculated over the **entire** task, time, and focus history (no 365-day cutoff), spanning month, leap-year, and year boundaries accurately. The current streak allows today to be inactive while yesterday still preserves the active run. The activity heatmap displays up to the last 365 days.
- **Timezones & DST:** Historical date bucketing uses `chrono::Local` (host OS timezone with historical DST offsets) rather than a single fixed offset across past dates. An optional `tzOffsetMinutes` field exists solely for deterministic unit tests.
- **Cross-midnight attribution:** When an unpaused session (`paused_duration_ms == 0`) has an `ended_at` matching `duration_ms` (within 2 seconds), its duration is split across local calendar day boundaries (for example, `23:30–00:30` attributes 30 minutes to each day). For legacy records where exact pause placement cannot be reconstructed (`paused_duration_ms > 0` or missing `ended_at`), Dewdrop attributes the verified `duration_ms` honestly to the start date without fabricating pause timestamps.
- **Estimate accuracy:** Uses grouped SQLite queries (zero N+1 lookups) comparing completed tasks' estimates against their combined stopwatch, manual, and (when enabled) focus totals.
- **CSV Export:** Supports `daily_summary`, `task_completions`, `time_entries`, and `focus_sessions` via a native save dialog. Queries are date-filtered directly in SQLite with deterministic ordering (`ASC, id ASC`), zero arbitrary record limits, and streamed directly to a temporary `.csv.tmp` file via `BufWriter` before atomic rename. Canceling the save dialog performs no database query. Output is UTF-8, RFC 4180 escaped, includes both human-readable ISO timestamps (local + UTC) and machine-readable Unix ms values plus explicit duration units (`ms`, `minutes`, `hours`), and neutralizes spreadsheet formula injection (leading `=`, `+`, `-`, `@`, `\t`, `\r`).

## Privacy

All statistics are calculated locally on disk in SQLite. Dewdrop sends zero telemetry, uses no cloud sync, requires no account, and uses no AI APIs.

## Limitations

- Legacy records completed prior to migration `008` lack exact historical completion timestamps and are excluded from date-based charts rather than fabricated.
- Legacy paused sessions spanning midnight lack per-segment pause logs and fall back to start-day attribution.
- Native OS tray popup menus, physical sleep/resume cycles, and Windows Narrator walkthroughs require manual verification on target hardware.
