# Data Storage

Dewdrop persists all user data locally on disk using SQLite (`rusqlite` with the bundled SQLite engine).

## Database Location

When running as a desktop application, Dewdrop opens `dewdrop.db` inside Tauri's `app_data_dir()` (`app.dewdrop.desktop`):

- **Windows:** `%APPDATA%\app.dewdrop.desktop\dewdrop.db`

Automatic pre-replace recovery backups are written to `%APPDATA%\app.dewdrop.desktop\backups\dewdrop-recovery-<timestamp>.json`.

SQLite runs with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, and `PRAGMA busy_timeout = 5000`.

> In browser-only preview mode (`pnpm dev` outside Tauri), data is stored in `window.localStorage` under `dewdrop.preview.*` keys.

## Current Schema (Migrations `001`–`005`)

### `tags` & `task_tags` (`005_tags.sql`)

| Table       | Columns                                                                                                        | Notes                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `tags`      | `id`, `name`, `normalized_name` (`UNIQUE`), `color`, `created_at`, `updated_at`                                | Case-insensitive unique names; usage counts derived via `LEFT JOIN`.  |
| `task_tags` | `task_id` (`REFERENCES tasks ON DELETE CASCADE`), `tag_id` (`REFERENCES tags ON DELETE CASCADE`), `created_at` | Composite PK `(task_id, tag_id)`; deleting a tag never deletes tasks. |

Indexed by `idx_task_tags_tag_id` and `idx_task_tags_task_id`.

### `subtasks` (`004_subtasks.sql`)

| Column         | Type      | Constraints                                       | Description                            |
| -------------- | --------- | ------------------------------------------------- | -------------------------------------- |
| `id`           | `TEXT`    | `PRIMARY KEY NOT NULL`                            | UUID v4 string                         |
| `task_id`      | `TEXT`    | `NOT NULL REFERENCES tasks(id) ON DELETE CASCADE` | Owning parent task ID                  |
| `title`        | `TEXT`    | `NOT NULL`                                        | Normalized subtask title (1–280 chars) |
| `completed`    | `INTEGER` | `NOT NULL DEFAULT 0`                              | Boolean flag (`0` or `1`)              |
| `position`     | `INTEGER` | `NOT NULL`                                        | Per-parent zero-based display order    |
| `created_at`   | `INTEGER` | `NOT NULL`                                        | Unix timestamp in milliseconds         |
| `updated_at`   | `INTEGER` | `NOT NULL`                                        | Unix timestamp in milliseconds         |
| `completed_at` | `INTEGER` | `NULL`                                            | Unix timestamp when completed          |

Indexed by `idx_subtasks_task_position (task_id, position ASC, created_at ASC)`. Completion progress percentages are derived dynamically from subtask rows rather than stored redundantly.

### `lists`

| Column       | Type      | Constraints            | Description                    |
| ------------ | --------- | ---------------------- | ------------------------------ |
| `id`         | `TEXT`    | `PRIMARY KEY NOT NULL` | UUID v4 or `'default'`         |
| `name`       | `TEXT`    | `NOT NULL`             | Trimmed list name (1–40 chars) |
| `position`   | `INTEGER` | `NOT NULL`             | Zero-based display order       |
| `created_at` | `INTEGER` | `NOT NULL`             | Unix timestamp in milliseconds |
| `updated_at` | `INTEGER` | `NOT NULL`             | Unix timestamp in milliseconds |

### `tasks`

| Column                 | Type      | Constraints                                                         | Description                            |
| ---------------------- | --------- | ------------------------------------------------------------------- | -------------------------------------- |
| `id`                   | `TEXT`    | `PRIMARY KEY NOT NULL`                                              | UUID v4 string                         |
| `list_id`              | `TEXT`    | `NOT NULL DEFAULT 'default' REFERENCES lists(id) ON DELETE CASCADE` | Owning list ID                         |
| `title`                | `TEXT`    | `NOT NULL`                                                          | Normalized task title (1–280 chars)    |
| `completed`            | `INTEGER` | `NOT NULL DEFAULT 0`                                                | Boolean flag (`0` or `1`)              |
| `priority`             | `TEXT`    | `NOT NULL DEFAULT 'none'` (`none`, `low`, `medium`, `high`)         | Optional priority                      |
| `due_date`             | `TEXT`    | `NULL`                                                              | Optional local ISO date (`YYYY-MM-DD`) |
| `reminder_at`          | `INTEGER` | `NULL`                                                              | Optional UTC epoch ms reminder time    |
| `reminder_fired_at`    | `INTEGER` | `NULL`                                                              | UTC epoch ms when reminder fired       |
| `recurrence_rule`      | `TEXT`    | `NULL`                                                              | Optional JSON `RecurrenceRule`         |
| `recurrence_series_id` | `TEXT`    | `NULL`                                                              | Stable ID linking recurring instances  |
| `position`             | `INTEGER` | `NOT NULL`                                                          | Per-list zero-based display order      |
| `created_at`           | `INTEGER` | `NOT NULL`                                                          | Unix timestamp in milliseconds         |
| `updated_at`           | `INTEGER` | `NOT NULL`                                                          | Unix timestamp in milliseconds         |

Indexed by `idx_tasks_list_position (list_id, position ASC, created_at ASC)`, partial index `idx_tasks_reminder_pending`, and partial index `idx_tasks_recurrence_series`.

### `preferences` & `schema_migrations`

- `preferences`: stores `app_preferences` JSON (`theme`, `accentColor`, `opacity`, `alwaysOnTop`, `launchAtStartup`, `rememberPosition`, `rememberSize`, `showCompleted`, `moveCompletedToBottom`, `sortByPriority`, `selectedListId`, `globalShortcutEnabled`, `globalShortcut`, window bounds).
- `schema_migrations`: tracks applied migration versions (`version`, `name`, `applied_at`).

## Migration & Backup Strategy

- Forward-only SQL migrations in `src-tauri/migrations/` run inside individual transactions on startup; failed migrations roll back without partial schema changes.
- **Backup & Restore:** Users can export complete versioned JSON backups (`schemaVersion: 1`, backward-compatible with Phase 5 backups) or Markdown checklists, preview backups before importing, choose `merge` or `replace` (with explicit confirmation and automatic recovery backup creation), and restore safely inside a SQLite transaction. Imported files never automatically enable OS-level `launchAtStartup`, overwrite local global shortcut settings, or activate stored reminders without explicit user opt-in.
