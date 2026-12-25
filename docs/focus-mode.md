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

- **Authoritative Rust state:** `FocusEngine` (`src-tauri/src/services/focus_service.rs`) owns session state, cycle progression, and completion notifications. The React UI derives display countdowns from a shared monotonic anchor (`focusStateReceivedAt = performance.now()`) stored in `useAppStore`, so switching views or remounting components never resets the timer. No per-second IPC polling or SQLite writes occur.
- **Monotonic timing & clock safety:** Active in-process countdowns anchor to `std::time::Instant`, so wall-clock adjustments cannot jump or invert the timer. Out-of-order `dewdrop://focus-state` push events for the same active session are ignored.
- **Single active timer & replacement safety:** A partial unique index (`idx_focus_sessions_single_active`) enforces at most one `running` or `paused` row in SQLite. Starting focus on the already active task reopens its timer; switching to a different task asks for confirmation before atomically preserving the replaced session's elapsed focus time and paused duration. Automatic transitions (`start_session_if_idle`) never cancel a newer manually started session.
- **Retry & recovery:** Background completion ticks distinguish idle state from DB errors and retry with bounded exponential backoff (up to 5s). On restart, elapsed time is clamped (`>= 0`) and cycle progress is reconstructed strictly from genuinely completed focus sessions (ignoring cancelled/skipped sessions and breaks). Long breaks require genuinely completed focus sessions; skipping a focus session never earns progress toward a long break.
- **Backup safety:** Importing a JSON backup normalizes any `running`/`paused` rows so the single-active-session unique index is never violated.
- **Task safety:** Focus Mode never auto-completes a task when a timer finishes. Deleting a task sets `task_id` to `NULL` while preserving `task_title_snapshot` for future history.
- **Tray integration:** The system tray shows live timer status (`Focus · 24:15` / `Paused` / `Idle`) with `Start` / `Pause` / `Resume` and `End Focus Session` actions.
- **Notifications & sound:** Completion notifications use Windows native toast notifications (`show_native_notification`). **Completion sound** plays the Windows notification sound when **Completion notifications** is enabled; sound does not play independently when visual notifications are disabled.
- **Live sync:** Natural completions, skips, ends, restarts, and cross-timer switches emit `dewdrop://data-changed` (`focus,time`) and trigger immediate `taskTimeTotals` / `timeHistory` / Insights refreshes across all open windows.
- **Limitations:** Reminders and timer notifications run while Dewdrop is open or minimized to the system tray. If Dewdrop is fully exited, the active session is recovered on next launch. Visual toast delivery remains subject to Windows Focus Assist / Do Not Disturb settings.
