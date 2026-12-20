# Configuration

Dewdrop stores preferences locally in SQLite and requires no manual configuration files or environment variables.

## User Preferences

| Setting                       | Options / Range                | Default              | Persistence                                                  |
| ----------------------------- | ------------------------------ | -------------------- | ------------------------------------------------------------ |
| `listTitle`                   | 1–40 characters                | `"Today"`            | Saved in `dewdrop.db` (`preferences` table)                  |
| `theme`                       | `system`, `light`, `dark`      | `system`             | Saved in `dewdrop.db`                                        |
| `accentColor`                 | `sage`, `sky`, `sand`, `slate` | `sage`               | Applied via `data-accent` on `:root`                         |
| `opacity`                     | `0.45` to `1.00` (45%–100%)    | `0.86`               | Clamped in Rust and applied via `--dewdrop-opacity`          |
| `alwaysOnTop`                 | `true` / `false`               | `false`              | Applied immediately to the main window                       |
| `launchAtStartup`             | `true` / `false`               | `false`              | Registered opt-in via `tauri-plugin-autostart`               |
| `rememberPosition`            | `true` / `false`               | `true`               | Controls restoring and saving `windowX` / `windowY`          |
| `rememberSize`                | `true` / `false`               | `true`               | Controls restoring and saving `windowWidth` / `windowHeight` |
| `showCompleted`               | `true` / `false`               | `true`               | Shows or hides completed tasks in the widget                 |
| `moveCompletedToBottom`       | `true` / `false`               | `true`               | Groups completed tasks below active tasks                    |
| `sortByPriority`              | `true` / `false`               | `false`              | Sorts tasks by priority (`High` > `Medium` > `Low` > `None`) |
| `selectedListId`              | Existing list ID               | `"default"`          | Remembers the last active task list                          |
| `globalShortcutEnabled`       | `true` / `false`               | `true`               | Enables or disables the system-wide summon shortcut          |
| `globalShortcut`              | Modifier + key                 | `"Ctrl+Shift+Space"` | Global shortcut to show, focus, or hide Dewdrop              |
| `windowX`, `windowY`          | Screen coordinates (pixels)    | Centered (`null`)    | Updated when moved (if `rememberPosition` is enabled)        |
| `windowWidth`, `windowHeight` | Min `280 x 340` (pixels)       | `320 x 420`          | Updated when resized (if `rememberSize` is enabled)          |

## Environment Variables

Dewdrop does not use `.env` files at runtime. The Vite dev server honors `TAURI_DEV_HOST` when set by the Tauri CLI for local development binding.
