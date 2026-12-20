# Data Storage

Dewdrop persists all user data locally on disk using SQLite (`rusqlite` with the bundled SQLite engine).

## Database Location

When running as a desktop application, Dewdrop opens `dewdrop.db` inside Tauri's `app_data_dir()` (`app.dewdrop.desktop`):

- **Windows:** `%APPDATA%\app.dewdrop.desktop\dewdrop.db`

SQLite runs with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and `PRAGMA synchronous = NORMAL`.

> In browser-only preview mode (`pnpm dev` outside Tauri), data is stored in `window.localStorage` under `dewdrop.preview.tasks` and `dewdrop.preview.preferences`.

## Current Schema (Migration `001_initial_schema.sql`)

### `tasks`

| Column       | Type      | Constraints            | Description                      |
| ------------ | --------- | ---------------------- | -------------------------------- |
| `id`         | `TEXT`    | `PRIMARY KEY NOT NULL` | UUID v4 string                   |
| `title`      | `TEXT`    | `NOT NULL`             | Trimmed task title (1–280 chars) |
| `completed`  | `INTEGER` | `NOT NULL DEFAULT 0`   | Boolean flag (`0` or `1`)        |
| `position`   | `INTEGER` | `NOT NULL`             | Zero-based display order         |
| `created_at` | `INTEGER` | `NOT NULL`             | Unix timestamp in milliseconds   |
| `updated_at` | `INTEGER` | `NOT NULL`             | Unix timestamp in milliseconds   |

Indexed by `idx_tasks_position (position ASC, created_at ASC)`.

### `preferences`

| Column       | Type      | Constraints            | Description                                  |
| ------------ | --------- | ---------------------- | -------------------------------------------- |
| `key`        | `TEXT`    | `PRIMARY KEY NOT NULL` | Preference namespace key (`app_preferences`) |
| `value`      | `TEXT`    | `NOT NULL`             | JSON-serialized `AppPreferences` object      |
| `updated_at` | `INTEGER` | `NOT NULL`             | Unix timestamp in milliseconds               |

### `schema_migrations`

Tracks applied migration versions (`version`, `name`, `applied_at`).

## Migration Strategy

- Migrations are stored as numbered SQL files in `src-tauri/migrations/` and embedded into the binary at compile time (`include_str!`).
- On startup, `Database::initialize` checks `schema_migrations` and executes any pending migrations inside individual transactions.
- **Immutability rule:** Never modify an already-released migration file. Add a new sequential migration instead.

## Data Deletion & Compatibility

- **Implemented:** Deleting a task immediately deletes its row from `tasks`. Deleting the `dewdrop.db` file (while Dewdrop is closed) resets all tasks and preferences cleanly.
- **Planned (not yet implemented):** Built-in JSON/CSV export, automated local snapshots, and restore workflows.
