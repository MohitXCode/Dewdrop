# Configuration

Dewdrop stores preferences locally in SQLite and requires no manual configuration files or environment variables.

## User Preferences

| Setting                          | Options / Range                              | Default              | Persistence                                                          |
| -------------------------------- | -------------------------------------------- | -------------------- | -------------------------------------------------------------------- |
| `listTitle`                      | 1–40 characters                              | `"Inbox"`            | Saved in `dewdrop.db` (`preferences` table)                          |
| `theme`                          | `system`, `light`, `dark`                    | `system`             | Saved in `dewdrop.db`                                                |
| `accentColor`                    | `sage`, `sky`, `sand`, `slate`               | `sage`               | Applied via `data-accent` on `:root`                                 |
| `backgroundConfig`               | `Default`/`Solid`/`Gradient`/`Glass`/`Image` | `null` (`Default`)   | Global custom background (`preferences`); overridden per widget/note |
| `opacity`                        | `0.45` to `1.00` (45%–100%)                  | `0.86`               | Clamped in Rust and applied via `--dewdrop-opacity`                  |
| `alwaysOnTop`                    | `true` / `false`                             | `false`              | Applied immediately to the main window                               |
| `launchAtStartup`                | `true` / `false`                             | `false`              | Registered opt-in via `tauri-plugin-autostart`                       |
| `rememberPosition`               | `true` / `false`                             | `true`               | Controls restoring and saving `windowX` / `windowY`                  |
| `rememberSize`                   | `true` / `false`                             | `true`               | Controls restoring and saving `windowWidth` / `windowHeight`         |
| `settingsWindowWidth` / `Height` | `680–3840` × `480–2160`                      | `960 × 680`          | Persisted safe bounds for the dedicated Full Settings window         |
| `showCompleted`                  | `true` / `false`                             | `true`               | Shows or hides completed tasks in the widget                         |
| `moveCompletedToBottom`          | `true` / `false`                             | `true`               | Groups completed tasks below active tasks                            |
| `sortByPriority`                 | `true` / `false`                             | `false`              | Sorts tasks by priority (`High` > `Medium` > `Low` > `None`)         |
| `selectedListId`                 | Existing list ID                             | `"default"`          | Remembers the last active task list                                  |
| `globalShortcutEnabled`          | `true` / `false`                             | `true`               | Enables or disables the system-wide summon shortcut                  |
| `globalShortcut`                 | Modifier + key                               | `"Ctrl+Shift+Space"` | Global shortcut to show, focus, or hide Dewdrop                      |
| `quickCaptureEnabled`            | `true` / `false`                             | `true`               | Enables or disables the global Quick Capture shortcut                |
| `quickCaptureShortcut`           | Modifier + key                               | `"Ctrl+Shift+A"`     | Independent shortcut to open the floating Quick Capture bar          |
| `quickCaptureDefaultListId`      | Existing list ID / `null`                    | `null` (active list) | Default destination list for Quick Capture                           |
| `quickCaptureRememberLastList`   | `true` / `false`                             | `true`               | Remembers the last destination list used in Quick Capture            |
| `quickCaptureLastListId`         | Existing list ID / `null`                    | `null`               | Last destination list selected in Quick Capture                      |
| `quickCaptureKeepOpen`           | `true` / `false`                             | `false`              | Keeps Quick Capture open after pressing `Enter`                      |
| `quickCapturePreserveDraft`      | `true` / `false`                             | `true`               | Keeps unsaved Quick Capture text in memory when dismissed            |
| `remindersEnabled`               | `true` / `false`                             | `true`               | Enables local task reminder scheduling                               |
| `defaultReminderTime`            | `HH:MM` (24-hour)                            | `"09:00"`            | Default time used for `Tomorrow morning` presets                     |
| `reminderSoundEnabled`           | `true` / `false`                             | `true`               | Requests default notification sound when supported                   |
| `quietHoursEnabled`              | `true` / `false`                             | `false`              | Defers reminders during configured quiet hours                       |
| `quietHoursStart`                | `HH:MM` (24-hour)                            | `"22:00"`            | Start of quiet hours window                                          |
| `quietHoursEnd`                  | `HH:MM` (24-hour)                            | `"08:00"`            | End of quiet hours window                                            |
| `missedReminderBehavior`         | `notifyOnce`, `skip`                         | `"notifyOnce"`       | Behavior when a reminder was missed while exited/asleep              |
| `showTaskTitleInNotifications`   | `true` / `false`                             | `true`               | Shows or hides task titles in Windows toast previews                 |
| `smartParsingEnabled`            | `true` / `false`                             | `true`               | Enables local natural-language date/time/recurrence parsing          |
| `focusDurationMinutes`           | `1–180`                                      | `25`                 | Default Pomodoro focus duration                                      |
| `shortBreakMinutes`              | `1–60`                                       | `5`                  | Default Pomodoro short break duration                                |
| `longBreakMinutes`               | `1–90`                                       | `15`                 | Default Pomodoro long break duration                                 |
| `sessionsBeforeLongBreak`        | `1–12`                                       | `4`                  | Completed focus sessions before long break                           |
| `focusAutoStartBreaks`           | `true` / `false`                             | `false`              | Auto-start breaks after focus completion                             |
| `focusAutoStartNext`             | `true` / `false`                             | `false`              | Auto-start next focus after break completion                         |
| `focusNotificationsEnabled`      | `true` / `false`                             | `true`               | Native Windows notifications on phase completion (`v0.3.0`)          |
| `focusSoundEnabled`              | `true` / `false`                             | `true`               | Sound toggle for Focus Mode notifications (`v0.3.0`)                 |
| `showTrackedTimeOnTasks`         | `true` / `false`                             | `true`               | Shows subtle tracked-time pill on task rows (`v0.3.0`)               |
| `showTaskEstimates`              | `true` / `false`                             | `true`               | Shows task estimate badges (`v0.3.0`)                                |
| `showEstimateProgress`           | `true` / `false`                             | `true`               | Shows estimate progress bar in time history (`v0.3.0`)               |
| `includeFocusInTimeTotals`       | `true` / `false`                             | `true`               | Includes task-linked Pomodoro focus time (`v0.3.0`)                  |
| `confirmTimerSwitch`             | `true` / `false`                             | `true`               | Prompts before switching active productive timers (`v0.3.0`)         |
| `windowX`, `windowY`             | Screen coordinates (pixels)                  | Centered (`null`)    | Updated when moved (if `rememberPosition` is enabled)                |
| `windowWidth`, `windowHeight`    | Min `280 x 340` (pixels)                     | `320 x 420`          | Updated when resized (if `rememberSize` is enabled)                  |

## Environment Variables

Dewdrop does not use `.env` files at runtime. The Vite dev server honors `TAURI_DEV_HOST` when set by the Tauri CLI for local development binding.

## Attachment Security Defaults

Task attachments (`011_task_attachments.sql`) require no configuration: they are reference-only, restrict web links to `http://`/`https://` without credentials, reject UNC/network/device paths, and reveal executable or script files in Windows Explorer instead of launching them directly. Native drag-and-drop onto task rows is disabled (`dragDropEnabled: false`) to preserve HTML5 task reordering; use the native file and folder pickers instead.

## Window Modes

Each widget and Sticky Note stores an independent `windowMode` (`"normal"`, `"always_on_top"`, or `"desktop"`). Legacy `alwaysOnTop` remains synchronized (`true` only for `"always_on_top"`). Recovery actions are always available from the system tray (**Reset all window modes to Normal**, **Recover off-screen windows**, **Disable click-through for all windows**).

## Click-through Mode

Each widget and Sticky Note also stores an independent `clickThrough` boolean (`false` by default). On startup, Dewdrop resets `click_through` to `0` unless `restoreClickThroughOnStartup` (`false` by default) is enabled and tray recovery is verified. An optional emergency recovery shortcut (`clickThroughRecoveryShortcutEnabled`, `true` for new profiles; `clickThroughRecoveryShortcut`, `"Ctrl+Shift+L"` default) disables click-through and brings Desktop Mode windows forward. See [docs/click-through.md](./click-through.md) for recovery steps.
