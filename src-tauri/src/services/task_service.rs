use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::task::{CreateTaskInput, Task, UpdateTaskInput};

const MAX_TITLE_CHARS: usize = 280;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

fn validate_title(raw: &str) -> AppResult<String> {
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return Err(AppError::Validation("Task title cannot be empty".into()));
    }
    if normalized.chars().count() > MAX_TITLE_CHARS {
        return Err(AppError::Validation(format!(
            "Task title cannot exceed {MAX_TITLE_CHARS} characters"
        )));
    }
    Ok(normalized)
}

fn map_task_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let completed_int: i64 = row.get(2)?;
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        completed: completed_int != 0,
        position: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

pub fn list_tasks(db: &Database) -> AppResult<Vec<Task>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "
        SELECT id, title, completed, position, created_at, updated_at
        FROM tasks
        ORDER BY position ASC, created_at ASC
        ",
    )?;
    let rows = stmt.query_map([], map_task_row)?;
    let mut tasks = Vec::new();
    for task in rows {
        tasks.push(task?);
    }
    Ok(tasks)
}

pub fn create_task(db: &Database, input: CreateTaskInput) -> AppResult<Task> {
    let title = validate_title(&input.title)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    let next_position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks",
        [],
        |row| row.get(0),
    )?;

    conn.execute(
        "
        INSERT INTO tasks (id, title, completed, position, created_at, updated_at)
        VALUES (?1, ?2, 0, ?3, ?4, ?5)
        ",
        params![id, title, next_position, now, now],
    )?;

    Ok(Task {
        id,
        title,
        completed: false,
        position: next_position,
        created_at: now,
        updated_at: now,
    })
}

pub fn update_task(db: &Database, input: UpdateTaskInput) -> AppResult<Task> {
    let conn = db.lock()?;
    let existing: Option<Task> = conn
        .query_row(
            "
            SELECT id, title, completed, position, created_at, updated_at
            FROM tasks
            WHERE id = ?1
            ",
            [&input.id],
            map_task_row,
        )
        .optional()?;

    let mut task = existing.ok_or_else(|| AppError::NotFound(format!("Task {}", input.id)))?;

    if let Some(raw_title) = input.title {
        task.title = validate_title(&raw_title)?;
    }
    if let Some(completed) = input.completed {
        task.completed = completed;
    }
    task.updated_at = now_unix_millis()?;

    let completed_int: i64 = if task.completed { 1 } else { 0 };
    conn.execute(
        "
        UPDATE tasks
        SET title = ?1, completed = ?2, updated_at = ?3
        WHERE id = ?4
        ",
        params![task.title, completed_int, task.updated_at, task.id],
    )?;

    Ok(task)
}

pub fn delete_task(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let affected = conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Task {id}")));
    }
    Ok(())
}

pub fn restore_task(db: &Database, task: Task) -> AppResult<Vec<Task>> {
    let title = validate_title(&task.title)?;
    let now = now_unix_millis()?;
    let completed_int: i64 = if task.completed { 1 } else { 0 };

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let target_pos = task.position.max(0);
    tx.execute(
        "UPDATE tasks SET position = position + 1 WHERE position >= ?1",
        [target_pos],
    )?;

    tx.execute(
        "
        INSERT INTO tasks (id, title, completed, position, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ",
        params![
            task.id,
            title,
            completed_int,
            target_pos,
            task.created_at,
            now
        ],
    )?;

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

pub fn clear_completed_tasks(db: &Database) -> AppResult<Vec<Task>> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    tx.execute("DELETE FROM tasks WHERE completed = 1", [])?;

    let mut remaining_ids = Vec::new();
    {
        let mut stmt = tx.prepare("SELECT id FROM tasks ORDER BY position ASC, created_at ASC")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        for id in rows {
            remaining_ids.push(id?);
        }
    }

    let now = now_unix_millis()?;
    for (index, id) in remaining_ids.iter().enumerate() {
        tx.execute(
            "UPDATE tasks SET position = ?1, updated_at = ?2 WHERE id = ?3",
            params![index as i64, now, id],
        )?;
    }

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

pub fn reorder_tasks(db: &Database, ordered_ids: Vec<String>) -> AppResult<Vec<Task>> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let existing_count: i64 = tx.query_row("SELECT COUNT(*) FROM tasks", [], |row| row.get(0))?;

    if ordered_ids.len() as i64 != existing_count {
        return Err(AppError::Validation(
            "Reorder payload must contain every existing task ID".into(),
        ));
    }

    let now = now_unix_millis()?;
    for (index, id) in ordered_ids.iter().enumerate() {
        let updated = tx.execute(
            "UPDATE tasks SET position = ?1, updated_at = ?2 WHERE id = ?3",
            params![index as i64, now, id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound(format!("Task {id}")));
        }
    }

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_lists_updates_reorders_and_deletes_tasks() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let first = create_task(
            &db,
            CreateTaskInput {
                title: "  Write architecture doc  ".into(),
            },
        )
        .expect("create first");
        assert_eq!(first.title, "Write architecture doc");
        assert_eq!(first.position, 0);
        assert!(!first.completed);

        let second = create_task(
            &db,
            CreateTaskInput {
                title: "Run tests".into(),
            },
        )
        .expect("create second");
        assert_eq!(second.position, 1);

        let updated = update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                title: Some("Review architecture doc".into()),
                completed: Some(true),
            },
        )
        .expect("update first");
        assert_eq!(updated.title, "Review architecture doc");
        assert!(updated.completed);

        let reordered =
            reorder_tasks(&db, vec![second.id.clone(), first.id.clone()]).expect("reorder");
        assert_eq!(reordered[0].id, second.id);
        assert_eq!(reordered[0].position, 0);
        assert_eq!(reordered[1].id, first.id);
        assert_eq!(reordered[1].position, 1);

        delete_task(&db, &first.id).expect("delete first");
        let remaining = list_tasks(&db).expect("list");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, second.id);
    }

    #[test]
    fn restores_deleted_task_and_clears_completed() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let first = create_task(
            &db,
            CreateTaskInput {
                title: "One".into(),
            },
        )
        .expect("t1");
        let second = create_task(
            &db,
            CreateTaskInput {
                title: "Two".into(),
            },
        )
        .expect("t2");
        let third = create_task(
            &db,
            CreateTaskInput {
                title: "Three".into(),
            },
        )
        .expect("t3");

        update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                title: None,
                completed: Some(true),
            },
        )
        .expect("complete first");

        delete_task(&db, &second.id).expect("delete second");
        let after_restore = restore_task(&db, second.clone()).expect("restore second");
        assert_eq!(
            after_restore
                .iter()
                .map(|t| t.title.as_str())
                .collect::<Vec<_>>(),
            vec!["One", "Two", "Three"]
        );

        let after_clear = clear_completed_tasks(&db).expect("clear completed");
        assert_eq!(
            after_clear
                .iter()
                .map(|t| t.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Two", "Three"]
        );
        assert_eq!(after_clear[0].position, 0);
        assert_eq!(after_clear[1].id, third.id);
        assert_eq!(after_clear[1].position, 1);
    }

    #[test]
    fn rejects_empty_and_oversized_titles() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let empty_err = create_task(
            &db,
            CreateTaskInput {
                title: "   ".into(),
            },
        )
        .expect_err("empty title should fail");
        assert!(matches!(empty_err, AppError::Validation(_)));

        let too_long = "a".repeat(MAX_TITLE_CHARS + 1);
        let long_err = create_task(&db, CreateTaskInput { title: too_long })
            .expect_err("oversized title should fail");
        assert!(matches!(long_err, AppError::Validation(_)));
    }

    #[test]
    fn rejects_incomplete_reorder_payload() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let t1 = create_task(
            &db,
            CreateTaskInput {
                title: "One".into(),
            },
        )
        .expect("t1");
        let _t2 = create_task(
            &db,
            CreateTaskInput {
                title: "Two".into(),
            },
        )
        .expect("t2");

        let err = reorder_tasks(&db, vec![t1.id]).expect_err("partial reorder should fail");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn normalizes_multiline_pasted_text_and_supports_unicode_and_500_tasks() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let multiline = create_task(
            &db,
            CreateTaskInput {
                title: "Line one\r\nLine two\tLine three 🚀 日本語".into(),
            },
        )
        .expect("multiline unicode");
        assert_eq!(multiline.title, "Line one Line two Line three 🚀 日本語");

        // Duplicate titles and 280-char boundary are supported.
        let max_title = "é".repeat(MAX_TITLE_CHARS);
        let d1 = create_task(
            &db,
            CreateTaskInput {
                title: max_title.clone(),
            },
        )
        .expect("d1");
        let d2 = create_task(
            &db,
            CreateTaskInput {
                title: max_title.clone(),
            },
        )
        .expect("d2");
        assert_ne!(d1.id, d2.id);
        assert_eq!(d1.title, d2.title);

        let start = std::time::Instant::now();
        for i in 0..500 {
            create_task(
                &db,
                CreateTaskInput {
                    title: format!("Bulk task {i}"),
                },
            )
            .expect("bulk create");
        }
        let elapsed = start.elapsed();
        assert!(elapsed.as_secs_f64() < 5.0, "500 creates took {elapsed:?}");
        assert_eq!(list_tasks(&db).expect("list 503").len(), 503);
    }
}
