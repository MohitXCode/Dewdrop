use std::collections::HashSet;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension, Transaction};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::subtask::{
    CreateSubtaskInput, ReorderSubtasksInput, Subtask, ToggleSubtaskOutcome, UpdateSubtaskInput,
};
use crate::models::task::UpdateTaskInput;
use crate::services::{preferences_service, task_service};

const SUBTASK_COLUMNS: &str =
    "id, task_id, title, completed, position, created_at, updated_at, completed_at";

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

fn map_subtask_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Subtask> {
    let completed_int: i64 = row.get(3)?;
    Ok(Subtask {
        id: row.get(0)?,
        task_id: row.get(1)?,
        title: row.get(2)?,
        completed: completed_int != 0,
        position: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
        completed_at: row.get(7)?,
    })
}

pub fn list_subtasks(db: &Database, task_id: Option<&str>) -> AppResult<Vec<Subtask>> {
    let conn = db.lock()?;
    let mut subtasks = Vec::new();
    if let Some(tid) = task_id.map(str::trim).filter(|s| !s.is_empty()) {
        let sql = format!(
            "SELECT {SUBTASK_COLUMNS} FROM subtasks WHERE task_id = ?1 ORDER BY position ASC, created_at ASC"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([tid], map_subtask_row)?;
        for row in rows {
            subtasks.push(row?);
        }
    } else {
        let sql = format!(
            "SELECT {SUBTASK_COLUMNS} FROM subtasks ORDER BY task_id ASC, position ASC, created_at ASC"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_subtask_row)?;
        for row in rows {
            subtasks.push(row?);
        }
    }
    Ok(subtasks)
}

pub fn create_subtask(db: &Database, input: CreateSubtaskInput) -> AppResult<Subtask> {
    let task_id = input.task_id.trim();
    if task_id.is_empty() {
        return Err(AppError::Validation(
            "Parent task ID cannot be empty".into(),
        ));
    }
    let title = task_service::validate_title(&input.title)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let parent_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
        [task_id],
        |row| row.get(0),
    )?;
    if !parent_exists {
        return Err(AppError::NotFound(format!("Task {task_id}")));
    }

    let next_pos: i64 = tx.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM subtasks WHERE task_id = ?1",
        [task_id],
        |row| row.get(0),
    )?;

    tx.execute(
        "
        INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
        VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, NULL)
        ",
        params![id, task_id, title, next_pos, now, now],
    )?;

    tx.commit()?;
    Ok(Subtask {
        id,
        task_id: task_id.to_string(),
        title,
        completed: false,
        position: next_pos,
        created_at: now,
        updated_at: now,
        completed_at: None,
    })
}

pub fn update_subtask(db: &Database, input: UpdateSubtaskInput) -> AppResult<Subtask> {
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let sql = format!("SELECT {SUBTASK_COLUMNS} FROM subtasks WHERE id = ?1");
    let mut subtask = tx
        .query_row(&sql, [&input.id], map_subtask_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Subtask {}", input.id)))?;

    if let Some(raw_title) = input.title {
        subtask.title = task_service::validate_title(&raw_title)?;
    }
    if let Some(completed) = input.completed {
        subtask.completed = completed;
        subtask.completed_at = if completed { Some(now) } else { None };
    }
    subtask.updated_at = now;

    tx.execute(
        "
        UPDATE subtasks
        SET title = ?1, completed = ?2, updated_at = ?3, completed_at = ?4
        WHERE id = ?5
        ",
        params![
            subtask.title,
            if subtask.completed { 1_i64 } else { 0_i64 },
            subtask.updated_at,
            subtask.completed_at,
            subtask.id
        ],
    )?;

    tx.commit()?;
    Ok(subtask)
}

pub fn toggle_subtask(db: &Database, id: &str, completed: bool) -> AppResult<ToggleSubtaskOutcome> {
    let auto_complete_parent = preferences_service::get_preferences(db)
        .map(|p| p.auto_complete_parent_on_subtasks)
        .unwrap_or(false);

    let subtask = update_subtask(
        db,
        UpdateSubtaskInput {
            id: id.to_string(),
            title: None,
            completed: Some(completed),
        },
    )?;

    if !auto_complete_parent {
        return Ok(ToggleSubtaskOutcome {
            subtask,
            parent_task: None,
            parent_auto_changed: false,
            next_occurrence: None,
        });
    }

    let (total, completed_count, parent_completed, parent_auto_completed): (i64, i64, bool, bool) = {
        let conn = db.lock()?;
        let total: i64 = conn.query_row(
            "SELECT COUNT(*) FROM subtasks WHERE task_id = ?1",
            [&subtask.task_id],
            |row| row.get(0),
        )?;
        let done: i64 = conn.query_row(
            "SELECT COUNT(*) FROM subtasks WHERE task_id = ?1 AND completed = 1",
            [&subtask.task_id],
            |row| row.get(0),
        )?;
        let (p_done, p_auto): (i64, i64) = conn.query_row(
            "SELECT completed, auto_completed FROM tasks WHERE id = ?1",
            [&subtask.task_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        (total, done, p_done != 0, p_auto != 0)
    };

    if completed && total > 0 && completed_count == total && !parent_completed {
        let outcome = task_service::update_task_with_auto_flag(
            db,
            UpdateTaskInput {
                id: subtask.task_id.clone(),
                completed: Some(true),
                ..Default::default()
            },
            true,
        )?;
        return Ok(ToggleSubtaskOutcome {
            subtask,
            parent_task: Some(outcome.task),
            parent_auto_changed: true,
            next_occurrence: outcome.next_occurrence,
        });
    }

    if !completed && parent_completed && parent_auto_completed {
        let outcome = task_service::update_task_with_auto_flag(
            db,
            UpdateTaskInput {
                id: subtask.task_id.clone(),
                completed: Some(false),
                ..Default::default()
            },
            false,
        )?;
        return Ok(ToggleSubtaskOutcome {
            subtask,
            parent_task: Some(outcome.task),
            parent_auto_changed: true,
            next_occurrence: outcome.next_occurrence,
        });
    }

    Ok(ToggleSubtaskOutcome {
        subtask,
        parent_task: None,
        parent_auto_changed: false,
        next_occurrence: None,
    })
}

pub fn delete_subtask(db: &Database, id: &str) -> AppResult<Subtask> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let sql = format!("SELECT {SUBTASK_COLUMNS} FROM subtasks WHERE id = ?1");
    let subtask = tx
        .query_row(&sql, [id], map_subtask_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Subtask {id}")))?;

    tx.execute("DELETE FROM subtasks WHERE id = ?1", [id])?;

    let mut remaining_ids = Vec::new();
    {
        let mut stmt = tx.prepare(
            "SELECT id FROM subtasks WHERE task_id = ?1 ORDER BY position ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([&subtask.task_id], |row| row.get::<_, String>(0))?;
        for rid in rows {
            remaining_ids.push(rid?);
        }
    }
    for (idx, rid) in remaining_ids.iter().enumerate() {
        tx.execute(
            "UPDATE subtasks SET position = ?1 WHERE id = ?2",
            params![idx as i64, rid],
        )?;
    }

    tx.commit()?;
    Ok(subtask)
}

pub fn restore_subtask(db: &Database, subtask: Subtask) -> AppResult<Vec<Subtask>> {
    let title = task_service::validate_title(&subtask.title)?;
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let parent_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
        [&subtask.task_id],
        |row| row.get(0),
    )?;
    if !parent_exists {
        return Err(AppError::NotFound(format!("Task {}", subtask.task_id)));
    }

    let target_pos = subtask.position.max(0);
    tx.execute(
        "UPDATE subtasks SET position = position + 1 WHERE task_id = ?1 AND position >= ?2",
        params![subtask.task_id, target_pos],
    )?;

    tx.execute(
        "
        INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ",
        params![
            subtask.id,
            subtask.task_id,
            title,
            if subtask.completed { 1_i64 } else { 0_i64 },
            target_pos,
            subtask.created_at,
            now,
            subtask.completed_at
        ],
    )?;

    tx.commit()?;
    drop(conn);
    list_subtasks(db, Some(&subtask.task_id))
}

pub fn reorder_subtasks(db: &Database, input: ReorderSubtasksInput) -> AppResult<Vec<Subtask>> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let existing_count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM subtasks WHERE task_id = ?1",
        [&input.task_id],
        |row| row.get(0),
    )?;

    let unique: HashSet<&str> = input.ordered_ids.iter().map(String::as_str).collect();
    if input.ordered_ids.len() as i64 != existing_count || unique.len() != input.ordered_ids.len() {
        return Err(AppError::Validation(
            "Reorder payload must contain every unique subtask ID for the parent task".into(),
        ));
    }

    let now = now_unix_millis()?;
    for (idx, id) in input.ordered_ids.iter().enumerate() {
        let updated = tx.execute(
            "UPDATE subtasks SET position = ?1, updated_at = ?2 WHERE id = ?3 AND task_id = ?4",
            params![idx as i64, now, id, input.task_id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound(format!(
                "Subtask {id} in task {}",
                input.task_id
            )));
        }
    }

    tx.commit()?;
    drop(conn);
    list_subtasks(db, Some(&input.task_id))
}

/// Copies all subtasks from `source_task_id` to `target_task_id` inside an active transaction.
/// When `reset_completion` is `true` (recurring occurrences), copied subtasks start unchecked.
pub fn clone_subtasks_tx(
    tx: &Transaction<'_>,
    source_task_id: &str,
    target_task_id: &str,
    reset_completion: bool,
    now: i64,
) -> AppResult<()> {
    let mut rows_to_copy = Vec::new();
    {
        let mut stmt = tx.prepare(
            "
            SELECT title, completed, position, completed_at
            FROM subtasks
            WHERE task_id = ?1
            ORDER BY position ASC, created_at ASC
            ",
        )?;
        let rows = stmt.query_map([source_task_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, Option<i64>>(3)?,
            ))
        })?;
        for r in rows {
            rows_to_copy.push(r?);
        }
    }

    for (idx, (title, completed, _pos, completed_at)) in rows_to_copy.into_iter().enumerate() {
        let new_id = Uuid::new_v4().to_string();
        let (done, done_at) = if reset_completion {
            (0_i64, None)
        } else {
            (completed, completed_at)
        };
        tx.execute(
            "
            INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
            ",
            params![new_id, target_task_id, title, done, idx as i64, now, now, done_at],
        )?;
    }

    Ok(())
}

/// Restores a snapshot of subtasks inside an active transaction (used when undoing parent delete).
pub fn restore_subtasks_tx(tx: &Transaction<'_>, subtasks: &[Subtask], now: i64) -> AppResult<()> {
    for sub in subtasks {
        let title = task_service::validate_title(&sub.title)?;
        tx.execute(
            "
            INSERT OR REPLACE INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
            ",
            params![
                sub.id,
                sub.task_id,
                title,
                if sub.completed { 1_i64 } else { 0_i64 },
                sub.position.max(0),
                sub.created_at,
                now,
                sub.completed_at
            ],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::preferences::UpdatePreferencesInput;
    use crate::models::task::{CreateTaskInput, RecurrenceKind, RecurrenceRule};
    use crate::services::backup_service;

    #[test]
    fn creates_updates_validates_and_reorders_subtasks() {
        let db = Database::open_in_memory().expect("db");
        let parent = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Launch site".into(),
                ..Default::default()
            },
        )
        .expect("parent");

        // Empty and whitespace rejected
        assert!(create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "   ".into(),
            }
        )
        .is_err());

        // Missing parent rejected
        assert!(create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: "nonexistent".into(),
                title: "Orphan".into(),
            }
        )
        .is_err());

        let s1 = create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "  Design  homepage ðŸš€  ".into(),
            },
        )
        .expect("s1");
        assert_eq!(s1.title, "Design homepage ðŸš€");
        assert_eq!(s1.position, 0);

        let s2 = create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "Publish".into(),
            },
        )
        .expect("s2");
        assert_eq!(s2.position, 1);

        // Reorder
        let reordered = reorder_subtasks(
            &db,
            ReorderSubtasksInput {
                task_id: parent.id.clone(),
                ordered_ids: vec![s2.id.clone(), s1.id.clone()],
            },
        )
        .expect("reorder");
        assert_eq!(reordered[0].id, s2.id);
        assert_eq!(reordered[1].id, s1.id);

        // Reject incomplete reorder
        assert!(reorder_subtasks(
            &db,
            ReorderSubtasksInput {
                task_id: parent.id.clone(),
                ordered_ids: vec![s1.id.clone()],
            }
        )
        .is_err());

        // Reject duplicate reorder
        assert!(reorder_subtasks(
            &db,
            ReorderSubtasksInput {
                task_id: parent.id.clone(),
                ordered_ids: vec![s1.id.clone(), s1.id.clone()],
            }
        )
        .is_err());
    }

    #[test]
    fn auto_completes_parent_and_clones_subtasks_on_recurring_completion() {
        let db = Database::open_in_memory().expect("db");
        preferences_service::update_preferences(
            &db,
            UpdatePreferencesInput {
                auto_complete_parent_on_subtasks: Some(true),
                ..Default::default()
            },
        )
        .expect("prefs");

        let parent = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Weekly release".into(),
                due_date: Some("2026-12-21".into()),
                recurrence_rule: Some(RecurrenceRule {
                    kind: RecurrenceKind::Weekly,
                    interval: 1,
                    weekdays: vec![],
                    end_date: None,
                    max_occurrences: None,
                    completed_count: 0,
                }),
                ..Default::default()
            },
        )
        .expect("parent");

        let s1 = create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "Run tests".into(),
            },
        )
        .expect("s1");
        let s2 = create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "Tag release".into(),
            },
        )
        .expect("s2");

        let o1 = toggle_subtask(&db, &s1.id, true).expect("toggle s1");
        assert!(!o1.parent_auto_changed);

        let o2 = toggle_subtask(&db, &s2.id, true).expect("toggle s2");
        assert!(o2.parent_auto_changed);
        assert!(o2.parent_task.as_ref().expect("parent").completed);
        let next = o2.next_occurrence.expect("next occurrence");

        let next_subs = list_subtasks(&db, Some(&next.id)).expect("next subs");
        assert_eq!(next_subs.len(), 2);
        assert_eq!(next_subs[0].title, "Run tests");
        assert_eq!(next_subs[1].title, "Tag release");
        assert!(!next_subs[0].completed && !next_subs[1].completed);
        assert_ne!(next_subs[0].id, s1.id);

        // Reopening subtask reopens an automatically completed parent
        let reopen = toggle_subtask(&db, &s1.id, false).expect("reopen s1");
        assert!(reopen.parent_auto_changed);
        assert!(!reopen.parent_task.expect("reopened parent").completed);

        // Manually completing parent must NOT be reopened when a subtask is reopened
        task_service::update_task(
            &db,
            UpdateTaskInput {
                id: parent.id.clone(),
                completed: Some(true),
                ..Default::default()
            },
        )
        .expect("manual complete");
        let after_manual = toggle_subtask(&db, &s2.id, false).expect("reopen s2");
        assert!(!after_manual.parent_auto_changed);
        assert!(after_manual.parent_task.is_none());
        let parent_still_done: i64 = db
            .lock()
            .expect("lock")
            .query_row(
                "SELECT completed FROM tasks WHERE id = ?1",
                [&parent.id],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(parent_still_done, 1);
    }

    #[test]
    fn cascades_delete_restores_with_parent_and_roundtrips_backup() {
        let db = Database::open_in_memory().expect("db");
        let parent = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Pack bag".into(),
                ..Default::default()
            },
        )
        .expect("parent");
        let s1 = create_subtask(
            &db,
            CreateSubtaskInput {
                task_id: parent.id.clone(),
                title: "Charger".into(),
            },
        )
        .expect("s1");

        // Export JSON + Markdown
        let json = backup_service::export_json(&db, "0.1.2").expect("export json");
        let md = backup_service::export_markdown(&db).expect("export md");
        assert!(md.contains("- [ ] Pack bag"));
        assert!(md.contains("  - [ ] Charger"));

        // Orphaned subtask rejected
        let orphan_json = r#"{"schemaVersion":1,"exportedAt":1,"appVersion":"0.1.2","lists":[{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],"tasks":[],"subtasks":[{"id":"s-orphan","taskId":"missing","title":"Oops","completed":false,"position":0,"createdAt":1,"updatedAt":1,"completedAt":null}]}"#;
        assert!(backup_service::parse_and_validate_backup(orphan_json).is_err());

        // Legacy v0.1.2 backup without subtasks key still imports cleanly
        let legacy_json = r#"{"schemaVersion":1,"exportedAt":1,"appVersion":"0.1.2","lists":[{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],"tasks":[{"id":"t-legacy","listId":"default","title":"Legacy task","completed":false,"priority":"none","dueDate":null,"reminderAt":null,"reminderFiredAt":null,"recurrenceRule":null,"recurrenceSeriesId":null,"position":0,"createdAt":1,"updatedAt":1}]}"#;
        assert!(backup_service::parse_and_validate_backup(legacy_json).is_ok());

        // Cascade delete and restore with subtasks
        let saved_subs = list_subtasks(&db, Some(&parent.id)).expect("saved");
        task_service::delete_task(&db, &parent.id).expect("delete parent");
        assert!(list_subtasks(&db, Some(&parent.id))
            .expect("empty")
            .is_empty());

        task_service::restore_task_with_subtasks(&db, parent.clone(), saved_subs).expect("restore");
        let after_restore = list_subtasks(&db, Some(&parent.id)).expect("after restore");
        assert_eq!(after_restore.len(), 1);
        assert_eq!(after_restore[0].id, s1.id);

        // Replace import round-trip
        let db2 = Database::open_in_memory().expect("db2");
        backup_service::import_backup_from_str(
            &db2,
            &json,
            backup_service::ImportMode::Replace,
            None,
            "0.1.2",
        )
        .expect("replace import");
        assert_eq!(list_subtasks(&db2, None).expect("db2 subs").len(), 1);
    }
}
