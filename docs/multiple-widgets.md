# Multiple Desktop Widgets

Dewdrop supports multiple independent desktop widgets running inside a single application process and sharing one local SQLite database (`009_desktop_widgets.sql`).

## Architecture

- **Single shared backend:** One reminder scheduler, one Focus engine, one stopwatch engine, one timer coordinator, one global shortcut registration, one system tray icon, and one SQLite database.
- **Persistent widget configuration:** Stored in `desktop_widgets` with stable UUID IDs, unique window labels (`main` or `widget-<id>`), optional `list_id` (`ON DELETE SET NULL` so deleting a list never deletes a widget), logical dimensions, physical window positions, pinning state, visibility, `restore_on_startup`, and optional appearance overrides.
- **Real-time synchronization:** Mutations emit `dewdrop://data-changed` and `dewdrop://widgets-changed` events from Rust so every open widget refreshes safely without frontend-to-frontend loops.
- **Least-privilege capabilities:** Dynamic `widget-*` windows use `src-tauri/capabilities/widgets.json`, isolated from Quick Capture and Productivity Insights permissions.

## Management & Recovery

- Open **Settings → Widgets** to create (including creating a new list inline), rename, switch lists, pin, adjust independent opacity, toggle completed-task visibility, toggle **Restore on startup**, bring to front, show/hide, duplicate, reset appearance, reset position, or remove widgets.
- Use the system tray menu (**Show all widgets**, **Hide all widgets**, **New widget**, **Manage widgets...**, and the live **Widgets** submenu) to restore any individual widget — even if every widget is hidden.
- Secondary widgets validate their identity against SQLite on load and show a recoverable error state rather than displaying another widget's data if a record is missing or removed.
- Removing a widget displays `"Remove this widget? Your list and tasks will be kept."` and never deletes lists, tasks, subtasks, tags, reminders, or time/insights history. The protected `main` host widget cannot be deleted.

## Backup Compatibility

JSON backups include `desktopWidgets` when present. Importing older backups without widget records keeps the workspace valid and seeds the default `main` widget automatically.
