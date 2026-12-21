# Multiple Desktop Widgets

Dewdrop supports multiple independent desktop widgets running inside a single application process and sharing one local SQLite database (`009_desktop_widgets.sql`).

## Architecture

- **Single shared backend:** One reminder scheduler, one Focus engine, one stopwatch engine, one timer coordinator, one global shortcut registration, one system tray icon, and one SQLite database.
- **Persistent widget configuration:** Stored in `desktop_widgets` with stable UUID IDs, unique window labels (`main` or `widget-<id>`), optional `list_id` (`ON DELETE SET NULL` so deleting a list never deletes a widget), logical dimensions, physical window positions, pinning state, visibility, `restore_on_startup`, and optional appearance overrides.
- **Real-time synchronization:** Mutations emit `dewdrop://data-changed` and `dewdrop://widgets-changed` events from Rust so every open widget refreshes safely without frontend-to-frontend loops.
- **Least-privilege capabilities:** Dynamic `widget-*` windows use `src-tauri/capabilities/widgets.json`, isolated from Quick Capture and Productivity Insights permissions.

## Management & Recovery

- Open **Settings → Widgets** to create, rename, switch lists, pin, show/hide, duplicate, reset position, or remove widgets.
- Use the system tray menu (**Show all widgets**, **Hide all widgets**, **New widget**) to recover anytime, even if every widget is hidden.
- Removing a widget displays `"Remove this widget? Your list and tasks will be kept."` and never deletes lists, tasks, subtasks, tags, reminders, or time/insights history. The final remaining widget cannot be deleted.

## Backup Compatibility

JSON backups include `desktopWidgets` when present. Importing older backups without widget records keeps the workspace valid and seeds the default `main` widget automatically.
