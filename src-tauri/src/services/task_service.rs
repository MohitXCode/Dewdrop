use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::DEFAULT_LIST_ID;
use crate::models::task::{CreateTaskInput, Task, TaskPriority, UpdateTaskInput};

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

pub fn validate_due_date(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    let parts: Vec<&str> = trimmed.split('-').collect();
    if parts.len() != 3 || parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 {
        return Err(AppError::Validation(
            "Due date must use YYYY-MM-DD format".into(),
        ));
    }
    let year: u32 = parts[0]
        .parse()
        .map_err(|_| AppError::Validation("Invalid due date year".into()))?;
    let month: u32 = parts[1]
        .parse()
        .map_err(|_| AppError::Validation("Invalid due date month".into()))?;
    let day: u32 = parts[2]
        .parse()
        .map_err(|_| AppError::Validation("Invalid due date day".into()))?;

    if !(1900..=2100).contains(&year) || !(1..=12).contains(&month) {
        return Err(AppError::Validation(
            "Due date out of supported range".into(),
        ));
    }
    let is_leap = (year.is_multiple_of(4) && !year.is_multiple_of(100)) || year.is_multiple_of(400);
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap => 29,
        2 => 28,
        _ => 0,
    };
    if !(1..=max_day).contains(&day) {
        return Err(AppError::Validation(
            "Invalid calendar day for due date".into(),
        ));
    }

    Ok(trimmed.to_string())
}

fn map_task_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let completed_int: i64 = row.get(3)?;
    let priority_raw: String = row.get(4)?;
    Ok(Task {
        id: row.get(0)?,
        list_id: row.get(1)?,
        title: row.get(2)?,
        completed: completed_int != 0,
        priority: TaskPriority::from_db(&priority_raw),
        due_date: row.get(5)?,
        position: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub fn list_tasks(db: &Database) -> AppResult<Vec<Task>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "
        SELECT id, list_id, title, completed, priority, due_date, position, created_at, updated_at
        FROM tasks
        ORDER BY list_id ASC, position ASC, created_at ASC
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
    let list_id = input
        .list_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_LIST_ID)
        .to_string();
    let priority = input.priority.unwrap_or_default();
    let due_date = match input.due_date {
        Some(raw) => Some(validate_due_date(&raw)?),
        None => None,
    };

    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    let list_exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
        [&list_id],
        |row| row.get(0),
    )?;
    if !list_exists {
        return Err(AppError::NotFound(format!("List {list_id}")));
    }

    let next_position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE list_id = ?1",
        [&list_id],
        |row| row.get(0),
    )?;

    conn.execute(
        "
        INSERT INTO tasks (id, list_id, title, completed, priority, due_date, position, created_at, updated_at)
        VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8)
        ",
        params![
            id,
            list_id,
            title,
            priority.as_str(),
            due_date,
            next_position,
            now,
            now
        ],
    )?;

    Ok(Task {
        id,
        list_id,
        title,
        completed: false,
        priority,
        due_date,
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
            SELECT id, list_id, title, completed, priority, due_date, position, created_at, updated_at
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
    if let Some(priority) = input.priority {
        task.priority = priority;
    }
    if input.clear_due_date.unwrap_or(false) {
        task.due_date = None;
    } else if let Some(raw_date) = input.due_date {
        task.due_date = Some(validate_due_date(&raw_date)?);
    }
    task.updated_at = now_unix_millis()?;

    let completed_int: i64 = if task.completed { 1 } else { 0 };
    conn.execute(
        "
        UPDATE tasks
        SET title = ?1, completed = ?2, priority = ?3, due_date = ?4, updated_at = ?5
        WHERE id = ?6
        ",
        params![
            task.title,
            completed_int,
            task.priority.as_str(),
            task.due_date,
            task.updated_at,
            task.id
        ],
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
    let due_date = match task.due_date {
        Some(raw) => Some(validate_due_date(&raw)?),
        None => None,
    };
    let now = now_unix_millis()?;
    let completed_int: i64 = if task.completed { 1 } else { 0 };

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let list_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
        [&task.list_id],
        |row| row.get(0),
    )?;
    let target_list_id = if list_exists {
        task.list_id
    } else {
        DEFAULT_LIST_ID.to_string()
    };

    let target_pos = task.position.max(0);
    tx.execute(
        "UPDATE tasks SET position = position + 1 WHERE list_id = ?1 AND position >= ?2",
        params![target_list_id, target_pos],
    )?;

    tx.execute(
        "
        INSERT INTO tasks (id, list_id, title, completed, priority, due_date, position, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
        ",
        params![
            task.id,
            target_list_id,
            title,
            completed_int,
            task.priority.as_str(),
            due_date,
            target_pos,
            task.created_at,
            now
        ],
    )?;

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

pub fn clear_completed_tasks(db: &Database, list_id: Option<&str>) -> AppResult<Vec<Task>> {
    let target_list = list_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_LIST_ID);

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    tx.execute(
        "DELETE FROM tasks WHERE list_id = ?1 AND completed = 1",
        [target_list],
    )?;

    let mut remaining_ids = Vec::new();
    {
        let mut stmt = tx.prepare(
            "SELECT id FROM tasks WHERE list_id = ?1 ORDER BY position ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([target_list], |row| row.get::<_, String>(0))?;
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

pub fn reorder_tasks(
    db: &Database,
    list_id: Option<&str>,
    ordered_ids: Vec<String>,
) -> AppResult<Vec<Task>> {
    let target_list = list_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_LIST_ID);

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let existing_count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM tasks WHERE list_id = ?1",
        [target_list],
        |row| row.get(0),
    )?;

    if ordered_ids.len() as i64 != existing_count {
        return Err(AppError::Validation(
            "Reorder payload must contain every task ID in the active list".into(),
        ));
    }

    let now = now_unix_millis()?;
    for (index, id) in ordered_ids.iter().enumerate() {
        let updated = tx.execute(
            "UPDATE tasks SET position = ?1, updated_at = ?2 WHERE id = ?3 AND list_id = ?4",
            params![index as i64, now, id, target_list],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound(format!(
                "Task {id} in list {target_list}"
            )));
        }
    }

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

pub fn move_task_to_list(
    db: &Database,
    task_id: &str,
    target_list_id: &str,
) -> AppResult<Vec<Task>> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let source_list_id: Option<String> = tx
        .query_row(
            "SELECT list_id FROM tasks WHERE id = ?1",
            [task_id],
            |row| row.get(0),
        )
        .optional()?;
    let source_list_id =
        source_list_id.ok_or_else(|| AppError::NotFound(format!("Task {task_id}")))?;

    let target_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
        [target_list_id],
        |row| row.get(0),
    )?;
    if !target_exists {
        return Err(AppError::NotFound(format!("List {target_list_id}")));
    }

    if source_list_id == target_list_id {
        drop(tx);
        drop(conn);
        return list_tasks(db);
    }

    let next_pos: i64 = tx.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE list_id = ?1",
        [target_list_id],
        |row| row.get(0),
    )?;
    let now = now_unix_millis()?;

    tx.execute(
        "UPDATE tasks SET list_id = ?1, position = ?2, updated_at = ?3 WHERE id = ?4",
        params![target_list_id, next_pos, now, task_id],
    )?;

    let mut source_ids = Vec::new();
    {
        let mut stmt = tx.prepare(
            "SELECT id FROM tasks WHERE list_id = ?1 ORDER BY position ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([&source_list_id], |row| row.get::<_, String>(0))?;
        for id in rows {
            source_ids.push(id?);
        }
    }
    for (index, id) in source_ids.iter().enumerate() {
        tx.execute(
            "UPDATE tasks SET position = ?1 WHERE id = ?2",
            params![index as i64, id],
        )?;
    }

    tx.commit()?;
    drop(conn);
    list_tasks(db)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::list::CreateListInput;
    use crate::services::list_service;

    #[test]
    fn creates_lists_updates_reorders_and_deletes_tasks() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let first = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "  Write architecture doc  ".into(),
                priority: Some(TaskPriority::High),
                due_date: Some("2026-12-25".into()),
            },
        )
        .expect("create first");
        assert_eq!(first.title, "Write architecture doc");
        assert_eq!(first.list_id, "default");
        assert_eq!(first.priority, TaskPriority::High);
        assert_eq!(first.due_date.as_deref(), Some("2026-12-25"));
        assert_eq!(first.position, 0);
        assert!(!first.completed);

        let second = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Run tests".into(),
                priority: None,
                due_date: None,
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
                priority: Some(TaskPriority::Low),
                clear_due_date: Some(true),
                ..Default::default()
            },
        )
        .expect("update first");
        assert_eq!(updated.title, "Review architecture doc");
        assert!(updated.completed);
        assert_eq!(updated.priority, TaskPriority::Low);
        assert_eq!(updated.due_date, None);

        let reordered =
            reorder_tasks(&db, None, vec![second.id.clone(), first.id.clone()]).expect("reorder");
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
                list_id: None,
                title: "One".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("t1");
        let second = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Two".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("t2");
        let third = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Three".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("t3");

        update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                completed: Some(true),
                ..Default::default()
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

        let after_clear = clear_completed_tasks(&db, None).expect("clear completed");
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
    fn moves_tasks_between_lists_preserving_independent_order() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let work = list_service::create_list(
            &db,
            CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("create work");

        let a = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Default A".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("a");
        let b = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Default B".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("b");

        let all = move_task_to_list(&db, &a.id, &work.id).expect("move to work");
        let moved = all.iter().find(|t| t.id == a.id).expect("moved task");
        let stayed = all.iter().find(|t| t.id == b.id).expect("stayed task");
        assert_eq!(moved.list_id, work.id);
        assert_eq!(moved.position, 0);
        assert_eq!(stayed.list_id, "default");
        assert_eq!(stayed.position, 0);
    }

    #[test]
    fn validates_due_dates() {
        assert!(validate_due_date("2026-02-28").is_ok());
        assert!(validate_due_date("2024-02-29").is_ok());
        assert!(validate_due_date("2026-02-29").is_err());
        assert!(validate_due_date("2026-13-01").is_err());
        assert!(validate_due_date("12/20/2026").is_err());
    }

    #[test]
    fn rejects_empty_and_oversized_titles() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let empty_err = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "   ".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect_err("empty title should fail");
        assert!(matches!(empty_err, AppError::Validation(_)));

        let too_long = "a".repeat(MAX_TITLE_CHARS + 1);
        let long_err = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: too_long,
                priority: None,
                due_date: None,
            },
        )
        .expect_err("oversized title should fail");
        assert!(matches!(long_err, AppError::Validation(_)));
    }

    #[test]
    fn rejects_incomplete_reorder_payload() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let t1 = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "One".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("t1");
        let _t2 = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Two".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("t2");

        let err = reorder_tasks(&db, None, vec![t1.id]).expect_err("partial reorder should fail");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn normalizes_multiline_pasted_text_and_supports_unicode_and_500_tasks() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let multiline = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Line one\r\nLine two\tLine three 🚀 日本語".into(),
                priority: None,
                due_date: None,
            },
        )
        .expect("multiline unicode");
        assert_eq!(multiline.title, "Line one Line two Line three 🚀 日本語");

        let max_title = "é".repeat(MAX_TITLE_CHARS);
        let d1 = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: max_title.clone(),
                priority: None,
                due_date: None,
            },
        )
        .expect("d1");
        let d2 = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: max_title,
                priority: None,
                due_date: None,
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
                    list_id: None,
                    title: format!("Bulk task {i}"),
                    priority: None,
                    due_date: None,
                },
            )
            .expect("bulk create");
        }
        let elapsed = start.elapsed();
        assert!(elapsed.as_secs_f64() < 5.0, "500 creates took {elapsed:?}");
        assert_eq!(list_tasks(&db).expect("list 503").len(), 503);
    }
}
