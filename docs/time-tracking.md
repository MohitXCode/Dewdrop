# Task Time Tracking

Dewdrop includes a lightweight, local-first task time tracking system designed to stay completely unobtrusive on tasks without tracked time.

## Time-Accounting Rules

Recorded productive time comes from three sources:

1. **Stopwatch sessions (`time_entries`, `source = 'stopwatch'`):** User-controlled start, pause, resume, stop, and switch tracking.
2. **Manual historical entries (`time_entries`, `source = 'manual'`):** Logged retroactively with optional notes.
3. **Task-linked Pomodoro focus sessions (`focus_sessions`, `session_type = 'focus'`):** Kept authoritative inside `focus_sessions` — **never copied into `time_entries`** to prevent duplicate records and double counting.

- **Breaks and paused durations are excluded** from productive totals.
- **Interrupted sessions:** Genuinely elapsed focus time (`actual_focused_ms > 0`) from cancelled/interrupted focus sessions is included.
- **Single active productive timer:** A partial unique index (`idx_time_entries_single_active`) allows at most one active (`running`/`paused`) stopwatch at a time, and starting a stopwatch atomically saves/ends any active Focus session (and vice versa).
- **Restart recovery & clock safety:** Active stopwatches anchor to `std::time::Instant` in process. On restart, elapsed deltas clamp to `[0, 12h]` (`MAX_UNMONITORED_WALL_GAP_MS`) so exiting Dewdrop for days never adds runaway time.
- **Task deletion safety:** Deleting a task sets `time_entries.task_id` to `NULL` while preserving `task_title_snapshot` and the recorded entry.

## Estimates

Optional task estimates (`tasks.estimated_duration_ms`, e.g., `15m`, `30m`, `1h`, `1h 30m`, `2h 15m`) display a subtle progress bar inside the Time & Estimate panel with a clear over-estimate indicator. Exceeding an estimate never stops tracking or auto-completes a task.

## Privacy

Time tracking is 100% explicit, local-only, and user-controlled. Dewdrop never records screen contents, keystrokes, application usage, or browsing activity, and sends zero telemetry.

## Settings (`Settings → Time`)

| Setting                                | Default |
| -------------------------------------- | ------- |
| Show tracked time on task rows         | On      |
| Show task estimates                    | On      |
| Show estimate progress bar             | On      |
| Include Pomodoro focus time in totals  | On      |
| Confirm before switching active timers | On      |
