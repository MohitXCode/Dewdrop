# Task Time Tracking

Dewdrop includes a lightweight, local-first task time tracking system designed to stay completely unobtrusive on tasks without tracked time.

## Time-Accounting Rules

Recorded productive time comes from three sources:

1. **Stopwatch sessions (`time_entries`, `source = 'stopwatch'`):** User-controlled start, pause, resume, stop, and switch tracking.
2. **Manual historical entries (`time_entries`, `source = 'manual'`):** Logged retroactively with date, optional start time, Today/Yesterday shortcuts, and optional notes.
3. **Task-linked Pomodoro focus sessions (`focus_sessions`, `session_type = 'focus'`):** Kept authoritative inside `focus_sessions` — **never copied into `time_entries`** to prevent duplicate records and double counting.

- **Breaks and paused durations are excluded** from productive totals.
- **Interrupted sessions:** Genuinely elapsed focus time (`actual_focused_ms > 0`) from cancelled/interrupted focus sessions is included when enabled.
- **Atomic timer coordination:** `TimerCoordinator` (`src-tauri/src/services/timer_coordinator.rs`) serializes all cross-timer transitions between Focus Mode and the task stopwatch. Starting a stopwatch validates the target task before ending any active Focus session, so a failed start preserves the existing timer intact. Automatic Pomodoro transitions never override an active stopwatch.
- **Single active productive timer:** Partial unique indexes (`idx_time_entries_single_active`, `idx_focus_sessions_single_active`) enforce at most one active session in SQLite.
- **Overlap & future validation:** Manual historical entries and edits reject future timestamps (beyond a 60s clock-skew tolerance) and overlapping intervals against existing completed `time_entries` and task-linked `focus_sessions`.
- **Live elapsed display & formatting:** Task rows and the Time & Estimate panel combine persisted totals with monotonic active elapsed time (`useLiveTaskTrackedMs`) only for the actively tracked task (avoiding unrelated row re-renders), freezing when paused and excluding breaks. `formatDurationCompact` preserves sub-10-minute second precision (`35s`, `1m 30s`, `25m`, `1h 15m`), while active timers use `MM:SS` / `HH:MM:SS` (`formatElapsedClock`).
- **Delete & undo:** Deleting a completed time entry surfaces an undo toast backed by `restore_time_entry`, preventing accidental silent loss of recorded work.
- **Task deletion safety:** Deleting a task sets `time_entries.task_id` to `NULL` while preserving `task_title_snapshot` and the recorded entry.

## Safe Restart & Sleep Recovery Policy

- Active stopwatches anchor to `std::time::Instant` in process (no per-second SQLite writes).
- Confirmed elapsed time is checkpointed to SQLite every **60 seconds** by a lightweight background worker (`dewdrop-time-checkpoint`) using `WHERE status = 'running'` so checkpoints can never revive paused or stopped sessions, and flushed on pause, stop, and graceful exit.
- On restart after an unexpected exit or sleep:
  - Dewdrop **never automatically credits unverified offline gaps** (even short gaps under 2 minutes). Any session that was `running` recovers in **`paused` state** using only the last confirmed checkpointed `duration_ms`, and surfaces an unverified-gap banner so the user can review or adjust time explicitly.

## System Tray Controls

When a stopwatch is active, the Windows system tray displays live status (`Tracking: <Task> · MM:SS` or `(Paused)`) along with dedicated actions: **Open Tracked Task**, **Pause Tracking** / **Resume Tracking**, and **Stop & Save Tracking**. Starting Focus from the tray routes through `TimerCoordinator::start_focus_atomic` so it never creates conflicting timers.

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
