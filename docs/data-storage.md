# Data Storage

Dewdrop persists all user data locally on disk using SQLite (`rusqlite` with the bundled SQLite engine).

## Database Location

When running as a desktop application, Dewdrop opens `dewdrop.db` inside Tauri's `app_data_dir()` (`app.dewdrop.desktop`):

- **Windows:** `%APPDATA%\app.dewdrop.desktop\dewdrop.db`

Automatic pre-replace recovery backups are written to `%APPDATA%\app.dewdrop.desktop\backups\dewdrop-recovery-<timestamp>.json`.

SQLite runs with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, and `PRAGMA busy_timeout = 5000`.

> In browser-only preview mode (`pnpm dev` outside Tauri), data is stored in `window.localStorage` under `dewdrop.preview.*` keys.

## Current Schema (Migrations `001`–`017`)

### `preferences.onboarding_state` (`017_onboarding_state.sql`)

Tracks first-time onboarding lifecycle (`status`: `'pending' | 'completed' | 'skipped'`, `version`, `completed_at`, `updated_at`) under `preferences` key `'onboarding_state'`. On initialization, existing databases with prior migrations or user data are automatically seeded as `'completed'` so upgrading users are never forced through onboarding; restored backups likewise ensure `'onboarding_state'` is never left `'pending'`.

### `desktop_widgets.background_config_json`, `sticky_notes.background_config_json`, & `background_assets` (`014_widget_backgrounds.sql`)

Adds nullable `background_config_json TEXT DEFAULT NULL` to `desktop_widgets` and `sticky_notes` (alongside `preferences.background_config`) storing validated version-1 JSON (`Default`, `Solid`, `Gradient`, `Glass`, `Image`), plus the `background_assets` table tracking SHA-256 deduplicated, EXIF-stripped local WebP/PNG copies stored under `%APPDATA%\<bundle-id>\backgrounds\` (with opt-in `backgroundAssets` portable backup export/restore).

### `appearance_presets`, `favorite_appearances`, `recent_appearances`, & `workspace_themes` (`015_personalization_library.sql`)

Stores saved/imported custom themes, fingerprint-deduplicated favorites, the latest `12` unique applied appearances, and coordinated workspace appearance snapshots (including 6 starter collections). `collect_asset_reference_counts` inspects all four tables alongside widgets, notes, and preferences so referenced background images are never deleted prematurely.

### `desktop_widgets.click_through` & `sticky_notes.click_through` (`013_click_through.sql`)

Adds `click_through INTEGER NOT NULL DEFAULT 0 CHECK (click_through IN (0, 1))` to `desktop_widgets` and `sticky_notes`. Independent of `window_mode`, reset to `0` on startup by default so users are never locked out.

### `desktop_widgets.window_mode` & `sticky_notes.window_mode` (`012_window_modes.sql`)

Adds `window_mode TEXT NOT NULL DEFAULT 'normal' CHECK (window_mode IN ('normal', 'always_on_top', 'desktop'))` to both `desktop_widgets` and `sticky_notes`, backfilled from `always_on_top` (`1 -> 'always_on_top'`, `0 -> 'normal'`). Legacy `always_on_top` remains synchronized for backward compatibility.

### `task_attachments` (`011_task_attachments.sql`)

Stores reference-only task attachments (`id`, `task_id` `REFERENCES tasks(id) ON DELETE CASCADE`, `kind` `'url' | 'file' | 'folder'`, `title`, `target`, `position`, `created_at`, `updated_at`), indexed by `idx_task_attachments_task_pos`. Original local files and folders are never copied, moved, modified, or deleted. URLs are validated with the `url` crate (`http`/`https` only, no credentials/whitespace/control chars); UNC, network share, and device paths are rejected. `exists` and `unsafe_to_open` are computed dynamically outside the SQLite lock.

### `sticky_notes` (`010_sticky_notes.sql`)

Stores independent local-first sticky notes (`id`, `window_label`, `title`, `content_json`, `content_text`, `color_preset`, `font_size`, `opacity`, `always_on_top`, window bounds, `visible`, `restore_on_startup`, `archived`, `deleted_at`, `revision`).

### `desktop_widgets` (`009_desktop_widgets.sql`)

Stores independent desktop widget configurations (`id`, `window_label`, `name`, `list_id`, appearance overrides, `always_on_top`, `visible`, `restore_on_startup`, logical bounds, `show_completed`, `sort_mode`).

### `task_completion_events` (`008_task_completion_events.sql`)

Stores durable task completion history (`id`, `task_id` `ON DELETE SET NULL`, `task_title_snapshot`, `list_id`, `list_name_snapshot`, `recurrence_series_id`, `source` `'manual' | 'auto'`, `completed_at`, `created_at`). Reopening a task deletes its most recent event so repeated toggles do not inflate stats. Legacy completed tasks are never backfilled with invented dates.

### `time_entries` (`007_time_tracking.sql`)

| Column                 | Type      | Constraints                                                   | Description                               |
| ---------------------- | --------- | ------------------------------------------------------------- | ----------------------------------------- |
| `id`                   | `TEXT`    | `PRIMARY KEY NOT NULL`                                        | UUID v4 string                            |
| `task_id`              | `TEXT`    | `NULL REFERENCES tasks(id) ON DELETE SET NULL`                | Optional task link (survives task delete) |
| `task_title_snapshot`  | `TEXT`    | `NULL`                                                        | Preserved task title for history          |
| `source`               | `TEXT`    | `NOT NULL CHECK (source IN ('stopwatch', 'manual'))`          | Entry origin (Pomodoro stays separate)    |
| `started_at`           | `INTEGER` | `NOT NULL`                                                    | Start Unix timestamp in ms                |
| `ended_at`             | `INTEGER` | `NULL`                                                        | End Unix timestamp in ms                  |
| `duration_ms`          | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (duration_ms >= 0)`                 | Recorded productive duration in ms        |
| `paused_duration_ms`   | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (paused_duration_ms >= 0)`          | Accumulated paused time in ms             |
| `status`               | `TEXT`    | `NOT NULL CHECK (status IN ('running','paused','completed'))` | Active or completed state                 |
| `notes`                | `TEXT`    | `NULL`                                                        | Optional notes (<= 500 chars)             |
| `last_state_change_at` | `INTEGER` | `NOT NULL`                                                    | Last persisted state transition timestamp |
| `created_at`           | `INTEGER` | `NOT NULL`                                                    | Creation Unix timestamp in ms             |
| `updated_at`           | `INTEGER` | `NOT NULL`                                                    | Modification Unix timestamp in ms         |

Partial unique index `idx_time_entries_single_active` allows at most one `running`/`paused` stopwatch row. `tasks.estimated_duration_ms` stores optional nullable time estimates.

### `focus_sessions` (`006_focus_sessions.sql`)

Stores authoritative Pomodoro focus and break sessions (`session_type`, `planned_duration_ms`, `actual_focused_ms`, `paused_duration_ms`, `cycle_position`, `status`). Partial unique index `idx_focus_sessions_single_active` allows at most one `running`/`paused` session. Focus sessions are never copied into `time_entries`.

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
