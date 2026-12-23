use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::{Connection, OptionalExtension};

use crate::models::error::{AppError, AppResult};

struct Migration {
    version: i64,
    name: &'static str,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "001_initial_schema",
        sql: include_str!("../../migrations/001_initial_schema.sql"),
    },
    Migration {
        version: 2,
        name: "002_lists_priorities_due_dates",
        sql: include_str!("../../migrations/002_lists_priorities_due_dates.sql"),
    },
    Migration {
        version: 3,
        name: "003_reminders_and_recurrence",
        sql: include_str!("../../migrations/003_reminders_and_recurrence.sql"),
    },
    Migration {
        version: 4,
        name: "004_subtasks",
        sql: include_str!("../../migrations/004_subtasks.sql"),
    },
    Migration {
        version: 5,
        name: "005_tags",
        sql: include_str!("../../migrations/005_tags.sql"),
    },
    Migration {
        version: 6,
        name: "006_focus_sessions",
        sql: include_str!("../../migrations/006_focus_sessions.sql"),
    },
    Migration {
        version: 7,
        name: "007_time_tracking",
        sql: include_str!("../../migrations/007_time_tracking.sql"),
    },
    Migration {
        version: 8,
        name: "008_task_completion_events",
        sql: include_str!("../../migrations/008_task_completion_events.sql"),
    },
    Migration {
        version: 9,
        name: "009_desktop_widgets",
        sql: include_str!("../../migrations/009_desktop_widgets.sql"),
    },
    Migration {
        version: 10,
        name: "010_sticky_notes",
        sql: include_str!("../../migrations/010_sticky_notes.sql"),
    },
    Migration {
        version: 11,
        name: "011_task_attachments",
        sql: include_str!("../../migrations/011_task_attachments.sql"),
    },
    Migration {
        version: 12,
        name: "012_window_modes",
        sql: include_str!("../../migrations/012_window_modes.sql"),
    },
    Migration {
        version: 13,
        name: "013_click_through",
        sql: include_str!("../../migrations/013_click_through.sql"),
    },
    Migration {
        version: 14,
        name: "014_widget_backgrounds",
        sql: include_str!("../../migrations/014_widget_backgrounds.sql"),
    },
    Migration {
        version: 15,
        name: "015_personalization_library",
        sql: include_str!("../../migrations/015_personalization_library.sql"),
    },
];

pub struct Database {
    connection: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let conn = Connection::open(path)?;
        let db = Self {
            connection: Mutex::new(conn),
        };
        db.initialize()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        let db = Self {
            connection: Mutex::new(conn),
        };
        db.initialize()?;
        Ok(db)
    }

    pub fn lock(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))
    }

    fn initialize(&self) -> AppResult<()> {
        let mut conn = self.lock()?;
        conn.execute_batch(
            "
            PRAGMA foreign_keys = ON;
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA busy_timeout = 5000;
            ",
        )?;

        Self::apply_migrations(&mut conn, MIGRATIONS)?;
        Self::sync_legacy_list_title(&conn)?;
        Ok(())
    }

    fn apply_migrations(conn: &mut Connection, migrations: &[Migration]) -> AppResult<()> {
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                applied_at INTEGER NOT NULL DEFAULT (unixepoch())
            );
            ",
        )?;

        for migration in migrations {
            let already_applied: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
                [migration.version],
                |row| row.get(0),
            )?;

            if !already_applied {
                let tx = conn.transaction()?;
                tx.execute_batch(migration.sql)?;
                tx.execute(
                    "INSERT INTO schema_migrations (version, name) VALUES (?1, ?2)",
                    rusqlite::params![migration.version, migration.name],
                )?;
                tx.commit()?;
            }
        }

        Ok(())
    }

    fn sync_legacy_list_title(conn: &Connection) -> AppResult<()> {
        let list_count: i64 = conn.query_row("SELECT COUNT(*) FROM lists", [], |row| row.get(0))?;
        if list_count != 1 {
            return Ok(());
        }

        let prefs_json: Option<String> = conn
            .query_row(
                "SELECT value FROM preferences WHERE key = 'app_preferences'",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if let Some(raw) = prefs_json {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(title) = value.get("listTitle").and_then(|v| v.as_str()) {
                    let trimmed = title.trim();
                    if !trimmed.is_empty() && trimmed != "Today" {
                        conn.execute(
                            "UPDATE lists SET name = ?1 WHERE id = 'default' AND name = 'Today'",
                            [trimmed],
                        )?;
                    }
                }
            }
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_v1_database_preserving_tasks_and_legacy_list_title() {
        let mut conn = Connection::open_in_memory().expect("in-memory sqlite");
        Database::apply_migrations(&mut conn, &MIGRATIONS[..1]).expect("apply v1");

        conn.execute(
            "INSERT INTO tasks (id, title, completed, position, created_at, updated_at) VALUES ('t1', 'Legacy task', 0, 0, 100, 100)",
            [],
        )
        .expect("insert v1 task");
        conn.execute(
            "INSERT INTO preferences (key, value, updated_at) VALUES ('app_preferences', '{\"listTitle\":\"Work\"}', 100)",
            [],
        )
        .expect("insert v1 prefs");

        Database::apply_migrations(&mut conn, MIGRATIONS).expect("upgrade to v2");
        Database::sync_legacy_list_title(&conn).expect("sync title");

        let list_name: String = conn
            .query_row("SELECT name FROM lists WHERE id = 'default'", [], |row| {
                row.get(0)
            })
            .expect("default list");
        assert_eq!(list_name, "Work");

        let (list_id, priority, due_date): (String, String, Option<String>) = conn
            .query_row(
                "SELECT list_id, priority, due_date FROM tasks WHERE id = 't1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .expect("migrated task");
        assert_eq!(list_id, "default");
        assert_eq!(priority, "none");
        assert_eq!(due_date, None);
    }

    #[test]
    fn migrates_v2_database_preserving_tasks_for_reminders_and_recurrence() {
        let mut conn = Connection::open_in_memory().expect("in-memory sqlite");
        Database::apply_migrations(&mut conn, &MIGRATIONS[..2]).expect("apply v1+v2");

        conn.execute(
            "INSERT INTO lists (id, name, position, created_at, updated_at) VALUES ('work', 'Work', 1, 100, 100)",
            [],
        )
        .expect("insert v2 list");
        conn.execute(
            "INSERT INTO tasks (id, list_id, title, completed, priority, due_date, position, created_at, updated_at) VALUES ('t2', 'work', 'Phase 5 task', 0, 'high', '2026-12-25', 3, 100, 100)",
            [],
        )
        .expect("insert v2 task");

        Database::apply_migrations(&mut conn, MIGRATIONS).expect("upgrade to v3");

        let (title, priority, due_date, reminder_at, recurrence_rule): (
            String,
            String,
            Option<String>,
            Option<i64>,
            Option<String>,
        ) = conn
            .query_row(
                "SELECT title, priority, due_date, reminder_at, recurrence_rule FROM tasks WHERE id = 't2'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
            )
            .expect("migrated v3 task");
        assert_eq!(title, "Phase 5 task");
        assert_eq!(priority, "high");
        assert_eq!(due_date.as_deref(), Some("2026-12-25"));
        assert_eq!(reminder_at, None);
        assert_eq!(recurrence_rule, None);
    }

    #[test]
    fn rolls_back_failed_migration_without_corrupting_schema() {
        let mut conn = Connection::open_in_memory().expect("in-memory sqlite");
        Database::apply_migrations(&mut conn, MIGRATIONS).expect("apply valid migrations");

        let bad_migrations = [Migration {
            version: 99,
            name: "099_broken",
            sql: "CREATE TABLE temp_ok (id TEXT PRIMARY KEY); INVALID SQL SYNTAX;",
        }];
        let err = Database::apply_migrations(&mut conn, &bad_migrations)
            .expect_err("broken migration must fail");
        assert!(matches!(err, AppError::Database(_)));

        let table_exists: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'temp_ok')",
                [],
                |row| row.get(0),
            )
            .expect("check table");
        assert!(!table_exists);
    }
}
