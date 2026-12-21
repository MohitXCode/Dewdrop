# Focus Mode (Pomodoro Timer)

Dewdrop includes an optional, distraction-free Pomodoro Focus Mode backed by Rust as the authoritative timer owner.

## Defaults

| Setting                    | Default  | Valid Range      |
| -------------------------- | -------- | ---------------- |
| Focus duration             | `25` min | `1–180` min      |
| Short break                | `5` min  | `1–60` min       |
| Long break                 | `15` min | `1–90` min       |
| Sessions before long break | `4`      | `1–12`           |
| Auto-start breaks          | Off      | `true` / `false` |
| Auto-start next focus      | Off      | `true` / `false` |
| Completion notifications   | On       | `true` / `false` |
| Completion sound           | On       | `true` / `false` |

## Architecture & Accuracy

- **Authoritative Rust state:** `FocusEngine` (`src-tauri/src/services/focus_service.rs`) owns session state, cycle progression, and completion notifications. The React UI interpolates display ticks smoothly between Rust snapshots without writing to SQLite every second or polling IPC.
- **Monotonic timing:** Active in-process countdowns anchor to `std::time::Instant`, so wall-clock adjustments cannot jump or invert the timer.
- **Restart recovery:** Active sessions are persisted in `focus_sessions` (`006_focus_sessions.sql`). On restart, elapsed time is computed safely with backward-clock clamping (`>= 0`).
- **Task safety:** Focus Mode never auto-completes a task when a timer finishes. Deleting a task sets `task_id` to `NULL` while preserving `task_title_snapshot` for future history.
- **Tray integration:** The system tray shows live timer status (`Focus · 24:15` / `Paused` / `Idle`) with `Start` / `Pause` / `Resume` and `End Focus Session` actions.
- **Limitations:** Reminders and timer notifications run while Dewdrop is open or minimized to the system tray. If Dewdrop is fully exited, the active session is recovered on next launch.
