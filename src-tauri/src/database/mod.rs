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
    Migration {
        version: 16,
        name: "016_rename_default_list_to_inbox",
        sql: include_str!("../../migrations/016_rename_default_list_to_inbox.sql"),
    },
    Migration {
        version: 17,
        name: "017_onboarding_state",
        sql: include_str!("../../migrations/017_onboarding_state.sql"),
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

        let had_prior_migrations: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations')",
            [],
            |row| row.get(0),
        )? && conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations)",
            [],
            |row| row.get(0),
        )?;

        Self::apply_migrations(&mut conn, MIGRATIONS)?;
        Self::sync_legacy_list_title(&conn)?;
        crate::services::onboarding_service::seed_initial_state_in_conn(
            &conn,
            had_prior_migrations,
        )?;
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
                    if !trimmed.is_empty() && trimmed != "Today" && trimmed != "Inbox" {
                        conn.execute(
                            "UPDATE lists SET name = ?1 WHERE id = 'default' AND name IN ('Today', 'Inbox')",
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

    fn verify_integrity_and_fk(conn: &Connection) {
        let integrity: String = conn
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .expect("integrity_check");
        assert_eq!(integrity, "ok");

        let mut fk_stmt = conn.prepare("PRAGMA foreign_key_check").expect("fk_check");
        let fk_rows: Vec<String> = fk_stmt
            .query_map([], |r| r.get::<_, String>(0))
            .expect("fk map")
            .collect::<Result<Vec<_>, _>>()
            .expect("fk collect");
        assert!(fk_rows.is_empty(), "foreign key violations: {fk_rows:?}");
    }

    #[test]
    fn upgrades_early_schema_001_only_safely() {
        let mut conn = Connection::open_in_memory().unwrap();
        Database::apply_migrations(&mut conn, &MIGRATIONS[..1]).unwrap();
        conn.execute(
            "INSERT INTO tasks (id, title, completed, position, created_at, updated_at)
             VALUES ('early-t1', 'Early 任务 💧', 0, 0, 1700000001000, 1700000001000)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO preferences (key, value, updated_at)
             VALUES ('app_preferences', '{\"theme\":\"dark\",\"opacity\":0.88}', 1700000001000)",
            [],
        )
        .unwrap();

        Database::apply_migrations(&mut conn, MIGRATIONS).unwrap();
        Database::apply_migrations(&mut conn, MIGRATIONS).unwrap(); // idempotent re-init
        verify_integrity_and_fk(&conn);

        let (title, list_id, priority): (String, String, String) = conn
            .query_row(
                "SELECT title, list_id, priority FROM tasks WHERE id = 'early-t1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(title, "Early 任务 💧");
        assert_eq!(list_id, "default");
        assert_eq!(priority, "none");
    }

    #[test]
    fn upgrades_historical_v010_v011_v012_v020_and_v030_schemas_to_015_safely() {
        // 1. v0.1.0, v0.1.1, and v0.1.2 all shipped with migrations 001..003
        {
            let mut conn = Connection::open_in_memory().unwrap();
            Database::apply_migrations(&mut conn, &MIGRATIONS[..3]).unwrap();
            conn.execute(
                "INSERT INTO lists (id, name, position, created_at, updated_at)
                 VALUES ('work', 'Work 💼', 1, 1700000002000, 1700000002000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO tasks (id, title, completed, position, list_id, priority, due_date, reminder_at, recurrence_rule, created_at, updated_at)
                 VALUES ('v010-t1', 'Legacy 任务 💧', 0, 0, 'work', 'high', '2026-12-25', 1766656800000, '{\"kind\":\"daily\",\"interval\":1}', 1700000002000, 1700000002000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO preferences (key, value, updated_at)
                 VALUES ('app_preferences', '{\"theme\":\"dark\",\"opacity\":0.88}', 1700000002000)",
                [],
            )
            .unwrap();

            Database::apply_migrations(&mut conn, MIGRATIONS).unwrap();
            Database::apply_migrations(&mut conn, MIGRATIONS).unwrap(); // idempotent re-init
            verify_integrity_and_fk(&conn);

            let list_name: String = conn
                .query_row("SELECT name FROM lists WHERE id = 'work'", [], |r| r.get(0))
                .unwrap();
            assert_eq!(list_name, "Work 💼");

            let (title, list_id, priority, due_date, reminder, recurrence): (
                String,
                String,
                String,
                Option<String>,
                Option<i64>,
                Option<String>,
            ) = conn
                .query_row(
                    "SELECT title, list_id, priority, due_date, reminder_at, recurrence_rule FROM tasks WHERE id = 'v010-t1'",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
                )
                .unwrap();
            assert_eq!(title, "Legacy 任务 💧");
            assert_eq!(list_id, "work");
            assert_eq!(priority, "high");
            assert_eq!(due_date.as_deref(), Some("2026-12-25"));
            assert_eq!(reminder, Some(1766656800000));
            assert_eq!(
                recurrence.as_deref(),
                Some("{\"kind\":\"daily\",\"interval\":1}")
            );
        }

        // 3. v0.2.0 (migrations 001..005: subtasks + tags)
        {
            let mut conn = Connection::open_in_memory().unwrap();
            Database::apply_migrations(&mut conn, &MIGRATIONS[..5]).unwrap();
            conn.execute(
                "INSERT INTO tasks (id, title, completed, position, list_id, created_at, updated_at)
                 VALUES ('v020-t1', 'Parent task', 0, 0, 'default', 1700000003000, 1700000003000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at)
                 VALUES ('v020-s1', 'v020-t1', 'Subtask α', 1, 0, 1700000003000, 1700000003000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at)
                 VALUES ('v020-tag1', 'Design', 'design', 'sage', 1700000003000, 1700000003000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO task_tags (task_id, tag_id, created_at) VALUES ('v020-t1', 'v020-tag1', 1700000003000)",
                [],
            )
            .unwrap();

            Database::apply_migrations(&mut conn, MIGRATIONS).unwrap();
            verify_integrity_and_fk(&conn);
            let sub_count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM subtasks WHERE task_id = 'v020-t1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            let tag_count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM task_tags WHERE task_id = 'v020-t1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!((sub_count, tag_count), (1, 1));
        }

        // 4. v0.3.0 (migrations 001..008: Focus sessions, time tracking, completion events)
        {
            let mut conn = Connection::open_in_memory().unwrap();
            Database::apply_migrations(&mut conn, &MIGRATIONS[..8]).unwrap();
            conn.execute(
                "INSERT INTO tasks (id, title, completed, position, list_id, estimated_duration_ms, created_at, updated_at)
                 VALUES ('v030-t1', 'Deep Work', 1, 0, 'default', 3600000, 1700000004000, 1700000005000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO focus_sessions (id, task_id, task_title_snapshot, session_type, planned_duration_ms, actual_focused_ms, paused_duration_ms, cycle_position, status, started_at, ended_at, last_state_change_at, updated_at)
                 VALUES ('v030-f1', 'v030-t1', 'Deep Work', 'focus', 1500000, 1500000, 0, 1, 'completed', 1700000004000, 1700150004000, 1700150004000, 1700150004000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO time_entries (id, task_id, task_title_snapshot, source, started_at, ended_at, duration_ms, paused_duration_ms, status, last_state_change_at, created_at, updated_at)
                 VALUES ('v030-te1', 'v030-t1', 'Deep Work', 'stopwatch', 1700000004000, 1700180004000, 1800000, 0, 'completed', 1700180004000, 1700000004000, 1700180004000)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO task_completion_events (id, task_id, task_title_snapshot, list_id, source, completed_at, created_at)
                 VALUES ('v030-ce1', 'v030-t1', 'Deep Work', 'default', 'manual', 1700000005000, 1700000005000)",
                [],
            )
            .unwrap();

            Database::apply_migrations(&mut conn, MIGRATIONS).unwrap();
            Database::apply_migrations(&mut conn, MIGRATIONS).unwrap();
            verify_integrity_and_fk(&conn);

            let (f_elapsed, te_dur, ce_count): (i64, i64, i64) = (
                conn.query_row(
                    "SELECT actual_focused_ms FROM focus_sessions WHERE id = 'v030-f1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap(),
                conn.query_row(
                    "SELECT duration_ms FROM time_entries WHERE id = 'v030-te1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap(),
                conn.query_row(
                    "SELECT COUNT(*) FROM task_completion_events WHERE task_id = 'v030-t1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap(),
            );
            assert_eq!((f_elapsed, te_dur, ce_count), (1500000, 1800000, 1));
            let mig_count: i64 = conn
                .query_row("SELECT COUNT(*) FROM schema_migrations", [], |r| r.get(0))
                .unwrap();
            assert_eq!(mig_count, MIGRATIONS.len() as i64);
        }
    }

    #[test]
    fn renames_default_today_list_to_inbox_safely_and_handles_collisions() {
        // 1. Fresh DB initializes default list as 'Inbox'
        let fresh = Database::open_in_memory().expect("fresh db");
        {
            let conn = fresh.lock().expect("lock");
            let name: String = conn
                .query_row("SELECT name FROM lists WHERE id = 'default'", [], |r| {
                    r.get(0)
                })
                .expect("default list");
            assert_eq!(name, "Inbox");
        }

        // 2. Historical DB with system 'default' ('Today') + user-created 'Today' list renames only 'default'
        let mut conn = Connection::open_in_memory().expect("mem");
        Database::apply_migrations(&mut conn, &MIGRATIONS[..15]).expect("apply 001..015");
        conn.execute(
            "INSERT INTO lists (id, name, position, created_at, updated_at) VALUES ('user-today', 'Today', 1, 1, 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO tasks (id, list_id, title, completed, priority, position, created_at, updated_at) VALUES ('t1', 'default', 'In default', 0, 'none', 0, 1, 1)",
            [],
        )
        .unwrap();
        Database::apply_migrations(&mut conn, MIGRATIONS).expect("apply 016");
        Database::apply_migrations(&mut conn, MIGRATIONS).expect("idempotent 016");

        let default_name: String = conn
            .query_row("SELECT name FROM lists WHERE id = 'default'", [], |r| {
                r.get(0)
            })
            .unwrap();
        let user_today_name: String = conn
            .query_row("SELECT name FROM lists WHERE id = 'user-today'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(default_name, "Inbox");
        assert_eq!(user_today_name, "Today");

        // 3. Collision: if user already created a separate 'Inbox' list, preserve both without duplicate 'Inbox'
        let mut coll = Connection::open_in_memory().expect("mem");
        Database::apply_migrations(&mut coll, &MIGRATIONS[..15]).expect("apply 001..015");
        coll.execute(
            "INSERT INTO lists (id, name, position, created_at, updated_at) VALUES ('user-inbox', 'Inbox', 1, 1, 1)",
            [],
        )
        .unwrap();
        Database::apply_migrations(&mut coll, MIGRATIONS).expect("apply 016 with collision");
        let coll_default_name: String = coll
            .query_row("SELECT name FROM lists WHERE id = 'default'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(coll_default_name, "Today");

        // 4. Custom renamed default list is preserved
        let mut custom = Connection::open_in_memory().expect("mem");
        Database::apply_migrations(&mut custom, &MIGRATIONS[..15]).expect("apply 001..015");
        custom
            .execute(
                "UPDATE lists SET name = 'My Tasks' WHERE id = 'default'",
                [],
            )
            .unwrap();
        Database::apply_migrations(&mut custom, MIGRATIONS).expect("apply 016 with custom");
        let custom_name: String = custom
            .query_row("SELECT name FROM lists WHERE id = 'default'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(custom_name, "My Tasks");
    }
}
