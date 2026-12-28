# Dewdrop Data Protection & Privacy Reference

This document details what user data Dewdrop stores locally, where it resides, how it is protected, and how users can export or delete it. It aligns with [PRIVACY.md](../PRIVACY.md) and the website privacy documentation.

## Data Inventory

| Data Category          | What Is Stored                                                                | Storage Location                                                          | Retention                      | Leaves Device?                  |
| ---------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------ | ------------------------------- |
| Tasks, Subtasks, Tags  | Titles, completion state, order, priority, due dates, recurrence, tags        | `dewdrop.db` (`tasks`, `subtasks`, `tags`, `task_tags`)                   | Until deleted by user          | Never                           |
| Sticky Notes           | Titles, formatted ProseMirror JSON, color, bounds, archive/soft-delete state  | `dewdrop.db` (`sticky_notes`)                                             | Until permanently deleted      | Never                           |
| Focus & Time Tracking  | Session timestamps, durations, linked task IDs, completion events             | `dewdrop.db` (`focus_sessions`, `time_entries`, `task_completion_events`) | Until deleted or replaced      | Never                           |
| Reminders              | Reminder timestamps, fired state, notification privacy preference             | `dewdrop.db` (`tasks`, `preferences`)                                     | Until cleared or task deleted  | Never (local OS toasts)         |
| Local Attachments      | Reference-only URLs (`http`/`https`), local file/folder paths, display labels | `dewdrop.db` (`task_attachments`)                                         | Until unlinked or task deleted | Never                           |
| Managed Backgrounds    | Normalized WebP/PNG images (EXIF/GPS stripped), SHA-256 hash, dimensions      | `%APPDATA%\app.dewdrop.desktop\backgrounds\` + `background_assets`        | Until unused & cleaned up      | Never                           |
| Personalization Themes | Presets, favorites, recents, workspace snapshots, `.dewtheme` exports         | `dewdrop.db` + user-chosen `.dewtheme` path                               | Until deleted                  | Only if user shares `.dewtheme` |
| Backups & Snapshots    | JSON/Markdown exports; automatic pre-replace recovery JSON snapshots          | User-chosen path; `%APPDATA%\app.dewdrop.desktop\backups\`                | Until deleted by user          | Only if user moves/shares file  |
| WebView2 Cache         | Chromium/WebView2 local profile cache                                         | `%APPDATA%\app.dewdrop.desktop\EBWebView\`                                | Managed by WebView2            | Never                           |
| Browser Preview Mode   | Dev/preview tasks & preferences (outside Tauri desktop shell)                 | Browser `localStorage` (`dewdrop.preview.*`)                              | Until browser storage cleared  | Never                           |
| Diagnostic Logs        | Stderr console diagnostics (`eprintln!`) during development/CLI runs          | Process stderr (no persistent log file written by Dewdrop)                | Ephemeral (process lifetime)   | Never                           |

## Encryption at Rest

- **Local SQLite database, recovery snapshots, exported JSON backups, and `.dewtheme` files are NOT encrypted at rest.**
- Protection at rest relies on the user's Windows account NTFS permissions and full-disk encryption (such as BitLocker, if enabled on the host).
- Exported JSON backups contain plaintext tasks, sticky notes, and `taskAttachments` local file/folder paths (which may include Windows usernames or folder names).
- Exported `.dewtheme` files contain only appearance tokens and optional embedded background images using anonymous IDs (`asset-1`), never tasks, notes, or local paths.

## Export, Deletion & Uninstall Behavior

- **Export:** Users can export full JSON backups (with optional embedded background images) or Markdown task lists from **Settings → Data**, and portable `.dewtheme` files from **Settings → Appearance → Library**.
- **In-App Deletion:** Deleting tasks or attachments removes rows from `dewdrop.db` immediately.
- **Uninstalling Dewdrop:** The Windows NSIS/MSI uninstaller removes the application binary and shortcuts, **but preserves** `%APPDATA%\app.dewdrop.desktop\` (`dewdrop.db`, `backgrounds/`, `backups/`, `EBWebView/`) so user data is not accidentally lost on upgrade or reinstall.
- **Complete Data Removal:** Close Dewdrop (including from the system tray) and delete `%APPDATA%\app.dewdrop.desktop\` (along with any `-wal` / `-shm` SQLite files).

## Alignment with Published Privacy Statements

Dewdrop's actual runtime behavior matches [PRIVACY.md](../PRIVACY.md) and `website/src/pages/privacy.astro`:

- Zero telemetry, zero analytics, zero cloud sync, and zero outbound network requests from the desktop app.
- `Show note titles in tray menu` is disabled by default; `Show task titles in notifications` can be disabled in **Settings → Reminders**.
- Note: `website/src/pages/privacy.astro` refers to **Settings → Notifications** while the desktop UI labels the section **Settings → Reminders**; both describe the same local notification privacy toggle.
