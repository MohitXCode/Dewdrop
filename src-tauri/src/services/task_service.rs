use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Local;
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::DEFAULT_LIST_ID;
use crate::models::task::{CreateTaskInput, RecurrenceRule, Task, TaskPriority, UpdateTaskInput};
use crate::services::recurrence_service::{
    format_iso_date, next_occurrence_date, parse_iso_date, shift_reminder_to_date,
    validate_recurrence_rule,
};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskOutcome {
    pub task: Task,
    pub next_occurrence: Option<Task>,
}

const MAX_TITLE_CHARS: usize = 280;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_title(raw: &str) -> AppResult<String> {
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

const TASK_COLUMNS: &str =
    "id, list_id, title, completed, priority, due_date, reminder_at, reminder_fired_at, recurrence_rule, recurrence_series_id, position, created_at, updated_at";

fn map_task_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let completed_int: i64 = row.get(3)?;
    let priority_raw: String = row.get(4)?;
    let recurrence_raw: Option<String> = row.get(8)?;
    let recurrence_rule = recurrence_raw
        .as_deref()
        .and_then(|json| serde_json::from_str::<RecurrenceRule>(json).ok());
    Ok(Task {
        id: row.get(0)?,
        list_id: row.get(1)?,
        title: row.get(2)?,
        completed: completed_int != 0,
        priority: TaskPriority::from_db(&priority_raw),
        due_date: row.get(5)?,
        reminder_at: row.get(6)?,
        reminder_fired_at: row.get(7)?,
        recurrence_rule,
        recurrence_series_id: row.get(9)?,
        position: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

pub fn list_tasks(db: &Database) -> AppResult<Vec<Task>> {
    let conn = db.lock()?;
    let sql = format!(
        "SELECT {TASK_COLUMNS} FROM tasks ORDER BY list_id ASC, position ASC, created_at ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], map_task_row)?;
    let mut tasks = Vec::new();
    for task in rows {
        tasks.push(task?);
    }
    Ok(tasks)
}

pub fn list_tasks_by_list(db: &Database, list_id: &str) -> AppResult<Vec<Task>> {
    let conn = db.lock()?;
    let sql = format!(
        "SELECT {TASK_COLUMNS} FROM tasks WHERE list_id = ?1 ORDER BY position ASC, created_at ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([list_id], map_task_row)?;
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
    let recurrence_rule = match input.recurrence_rule {
        Some(rule) => Some(validate_recurrence_rule(&rule)?),
        None => None,
    };
    let requested_id = input
        .id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);

    let mut validated_tag_names: Vec<(String, String)> = Vec::new();
    let mut seen_norm_names = std::collections::HashSet::new();
    if let Some(raw_names) = input.tag_names {
        for raw in raw_names {
            let (display, normalized) = crate::services::tag_service::validate_tag_name(&raw)?;
            if seen_norm_names.insert(normalized.clone()) {
                validated_tag_names.push((display, normalized));
            }
        }
    }

    let mut unique_tag_ids: Vec<String> = Vec::new();
    let mut seen_tag_ids = std::collections::HashSet::new();
    if let Some(raw_ids) = input.tag_ids {
        for raw in raw_ids {
            let tid = raw.trim().to_string();
            if !tid.is_empty() && seen_tag_ids.insert(tid.clone()) {
                unique_tag_ids.push(tid);
            }
        }
    }

    let recurrence_series_id = recurrence_rule.as_ref().map(|_| Uuid::new_v4().to_string());
    let recurrence_json = recurrence_rule
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;

    let now = now_unix_millis()?;
    let id = requested_id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    if let Some(ref client_id) = requested_id {
        let select_sql = format!("SELECT {TASK_COLUMNS} FROM tasks WHERE id = ?1");
        if let Some(existing) = tx
            .query_row(&select_sql, [client_id], map_task_row)
            .optional()?
        {
            return Ok(existing);
        }
    }

    let list_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
        [&list_id],
        |row| row.get(0),
    )?;
    if !list_exists {
        return Err(AppError::NotFound(format!("List {list_id}")));
    }

    for tid in &unique_tag_ids {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
            [tid],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!("Tag {tid}")));
        }
    }

    let next_position: i64 = tx.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE list_id = ?1",
        [&list_id],
        |row| row.get(0),
    )?;

    tx.execute(
        "
        INSERT INTO tasks (
            id, list_id, title, completed, priority, due_date,
            reminder_at, reminder_fired_at, recurrence_rule, recurrence_series_id,
            position, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, NULL, ?7, ?8, ?9, ?10, ?11)
        ",
        params![
            id,
            list_id,
            title,
            priority.as_str(),
            due_date,
            input.reminder_at,
            recurrence_json,
            recurrence_series_id,
            next_position,
            now,
            now
        ],
    )?;

    let mut assigned_tag_ids = unique_tag_ids;
    for (display_name, normalized_name) in validated_tag_names {
        let existing_tag_id: Option<String> = tx
            .query_row(
                "SELECT id FROM tags WHERE normalized_name = ?1",
                [&normalized_name],
                |row| row.get(0),
            )
            .optional()?;
        let tag_id = match existing_tag_id {
            Some(found) => found,
            None => {
                let new_tag_id = Uuid::new_v4().to_string();
                tx.execute(
                    "
                    INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                    ",
                    params![
                        new_tag_id,
                        display_name,
                        normalized_name,
                        crate::models::tag::TagColor::default().as_str(),
                        now,
                        now
                    ],
                )?;
                new_tag_id
            }
        };
        assigned_tag_ids.push(tag_id);
    }

    for tag_id in &assigned_tag_ids {
        tx.execute(
            "INSERT OR IGNORE INTO task_tags (task_id, tag_id, created_at) VALUES (?1, ?2, ?3)",
            params![id, tag_id, now],
        )?;
    }

    tx.commit()?;

    Ok(Task {
        id,
        list_id,
        title,
        completed: false,
        priority,
        due_date,
        reminder_at: input.reminder_at,
        reminder_fired_at: None,
        recurrence_rule,
        recurrence_series_id,
        position: next_position,
        created_at: now,
        updated_at: now,
    })
}

pub fn update_task(db: &Database, input: UpdateTaskInput) -> AppResult<UpdateTaskOutcome> {
    update_task_with_auto_flag(db, input, false)
}

pub(crate) fn update_task_with_auto_flag(
    db: &Database,
    input: UpdateTaskInput,
    auto_completed_flag: bool,
) -> AppResult<UpdateTaskOutcome> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;
    let select_sql = format!("SELECT {TASK_COLUMNS} FROM tasks WHERE id = ?1");
    let existing: Option<Task> = tx
        .query_row(&select_sql, [&input.id], map_task_row)
        .optional()?;

    let mut task = existing.ok_or_else(|| AppError::NotFound(format!("Task {}", input.id)))?;
    let was_completed = task.completed;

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
    if input.clear_reminder_at.unwrap_or(false) {
        task.reminder_at = None;
        task.reminder_fired_at = None;
    } else if let Some(reminder_at) = input.reminder_at {
        if task.reminder_at != Some(reminder_at) {
            task.reminder_at = Some(reminder_at);
            task.reminder_fired_at = None;
        }
    }
    if input.clear_recurrence_rule.unwrap_or(false) {
        task.recurrence_rule = None;
        task.recurrence_series_id = None;
    } else if let Some(rule) = input.recurrence_rule {
        task.recurrence_rule = Some(validate_recurrence_rule(&rule)?);
        if task.recurrence_series_id.is_none() {
            task.recurrence_series_id = Some(Uuid::new_v4().to_string());
        }
    }
    task.updated_at = now_unix_millis()?;

    let recurrence_json = task
        .recurrence_rule
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let completed_int: i64 = if task.completed { 1 } else { 0 };
    let auto_completed_int: i64 = if task.completed && auto_completed_flag {
        1
    } else {
        0
    };
    let update_auto_flag = input.completed.is_some();
    if update_auto_flag {
        tx.execute(
            "
            UPDATE tasks
            SET title = ?1, completed = ?2, priority = ?3, due_date = ?4,
                reminder_at = ?5, reminder_fired_at = ?6, recurrence_rule = ?7,
                recurrence_series_id = ?8, updated_at = ?9, auto_completed = ?10
            WHERE id = ?11
            ",
            params![
                task.title,
                completed_int,
                task.priority.as_str(),
                task.due_date,
                task.reminder_at,
                task.reminder_fired_at,
                recurrence_json,
                task.recurrence_series_id,
                task.updated_at,
                auto_completed_int,
                task.id
            ],
        )?;
    } else {
        tx.execute(
            "
            UPDATE tasks
            SET title = ?1, completed = ?2, priority = ?3, due_date = ?4,
                reminder_at = ?5, reminder_fired_at = ?6, recurrence_rule = ?7,
                recurrence_series_id = ?8, updated_at = ?9
            WHERE id = ?10
            ",
            params![
                task.title,
                completed_int,
                task.priority.as_str(),
                task.due_date,
                task.reminder_at,
                task.reminder_fired_at,
                recurrence_json,
                task.recurrence_series_id,
                task.updated_at,
                task.id
            ],
        )?;
    }

    if was_completed && !task.completed {
        crate::services::insights_service::remove_latest_completion_event(&tx, &task.id)?;
    }

    let mut next_occurrence: Option<Task> = None;
    if !was_completed && task.completed {
        let source = if auto_completed_flag {
            "auto"
        } else {
            "manual"
        };
        crate::services::insights_service::record_completion_event(
            &tx,
            &task.id,
            &task.title,
            &task.list_id,
            task.recurrence_series_id.as_deref(),
            source,
            task.updated_at,
        )?;
        if let Some(rule) = &task.recurrence_rule {
            let series_id = task
                .recurrence_series_id
                .clone()
                .unwrap_or_else(|| Uuid::new_v4().to_string());
            let already_has_open_future: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE recurrence_series_id = ?1 AND completed = 0 AND id != ?2)",
                params![&series_id, &task.id],
                |row| row.get(0),
            )?;

            if !already_has_open_future {
                let anchor = task
                    .due_date
                    .as_deref()
                    .and_then(|s| parse_iso_date(s).ok())
                    .unwrap_or_else(|| Local::now().date_naive());
                if let Some(next_date) = next_occurrence_date(anchor, rule) {
                    let mut next_rule = rule.clone();
                    next_rule.completed_count = next_rule.completed_count.saturating_add(1);
                    let next_due = format_iso_date(next_date);
                    let next_reminder = task
                        .reminder_at
                        .and_then(|ms| shift_reminder_to_date(ms, next_date));
                    let next_pos: i64 = tx.query_row(
                        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE list_id = ?1",
                        [&task.list_id],
                        |row| row.get(0),
                    )?;
                    let next_id = Uuid::new_v4().to_string();
                    let next_rule_json = serde_json::to_string(&next_rule)?;

                    tx.execute(
                        "
                        INSERT INTO tasks (
                            id, list_id, title, completed, priority, due_date,
                            reminder_at, reminder_fired_at, recurrence_rule, recurrence_series_id,
                            position, created_at, updated_at
                        )
                        VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, NULL, ?7, ?8, ?9, ?10, ?11)
                        ",
                        params![
                            next_id,
                            task.list_id,
                            task.title,
                            task.priority.as_str(),
                            next_due,
                            next_reminder,
                            next_rule_json,
                            series_id,
                            next_pos,
                            task.updated_at,
                            task.updated_at
                        ],
                    )?;

                    crate::services::subtask_service::clone_subtasks_tx(
                        &tx,
                        &task.id,
                        &next_id,
                        true,
                        task.updated_at,
                    )?;
                    crate::services::tag_service::clone_task_tags_tx(
                        &tx,
                        &task.id,
                        &next_id,
                        task.updated_at,
                    )?;

                    next_occurrence = Some(Task {
                        id: next_id,
                        list_id: task.list_id.clone(),
                        title: task.title.clone(),
                        completed: false,
                        priority: task.priority,
                        due_date: Some(next_due),
                        reminder_at: next_reminder,
                        reminder_fired_at: None,
                        recurrence_rule: Some(next_rule),
                        recurrence_series_id: Some(series_id),
                        position: next_pos,
                        created_at: task.updated_at,
                        updated_at: task.updated_at,
                    });
                }
            }
        }
    }

    tx.commit()?;
    Ok(UpdateTaskOutcome {
        task,
        next_occurrence,
    })
}

pub fn delete_task(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let affected = conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Task {id}")));
    }
    Ok(())
}

pub fn delete_future_occurrences(db: &Database, task_id: &str) -> AppResult<Vec<Task>> {
    let conn = db.lock()?;
    let series_id: Option<String> = conn
        .query_row(
            "SELECT recurrence_series_id FROM tasks WHERE id = ?1",
            [task_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();

    if let Some(series) = series_id {
        conn.execute(
            "DELETE FROM tasks WHERE recurrence_series_id = ?1 AND (completed = 0 OR id = ?2)",
            params![series, task_id],
        )?;
    } else {
        let affected = conn.execute("DELETE FROM tasks WHERE id = ?1", [task_id])?;
        if affected == 0 {
            return Err(AppError::NotFound(format!("Task {task_id}")));
        }
    }
    drop(conn);
    list_tasks(db)
}

#[cfg(test)]
pub fn restore_task(db: &Database, task: Task) -> AppResult<Vec<Task>> {
    restore_task_with_subtasks(db, task, Vec::new())
}

#[cfg(test)]
pub fn restore_task_with_subtasks(
    db: &Database,
    task: Task,
    subtasks: Vec<crate::models::subtask::Subtask>,
) -> AppResult<Vec<Task>> {
    restore_task_full(db, task, subtasks, Vec::new(), Vec::new())
}

pub fn restore_task_full(
    db: &Database,
    task: Task,
    subtasks: Vec<crate::models::subtask::Subtask>,
    tag_ids: Vec<String>,
    attachments: Vec<crate::models::attachment::TaskAttachment>,
) -> AppResult<Vec<Task>> {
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

    let recurrence_json = task
        .recurrence_rule
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;

    tx.execute(
        "
        INSERT INTO tasks (
            id, list_id, title, completed, priority, due_date,
            reminder_at, reminder_fired_at, recurrence_rule, recurrence_series_id,
            position, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
        ",
        params![
            task.id,
            target_list_id,
            title,
            completed_int,
            task.priority.as_str(),
            due_date,
            task.reminder_at,
            task.reminder_fired_at,
            recurrence_json,
            task.recurrence_series_id,
            target_pos,
            task.created_at,
            now
        ],
    )?;

    if !subtasks.is_empty() {
        let mut owned = subtasks;
        for sub in &mut owned {
            sub.task_id = task.id.clone();
        }
        crate::services::subtask_service::restore_subtasks_tx(&tx, &owned, now)?;
    }

    if !tag_ids.is_empty() {
        crate::services::tag_service::restore_task_tags_tx(&tx, &task.id, &tag_ids, now)?;
    }

    if !attachments.is_empty() {
        crate::services::attachment_service::restore_attachments_tx(
            &tx,
            &task.id,
            &attachments,
            now,
        )?;
    }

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
                ..Default::default()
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
                ..Default::default()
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
        assert_eq!(updated.task.title, "Review architecture doc");
        assert!(updated.task.completed);
        assert_eq!(updated.task.priority, TaskPriority::Low);
        assert_eq!(updated.task.due_date, None);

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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                ..Default::default()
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
                    ..Default::default()
                },
            )
            .expect("bulk create");
        }
        let elapsed = start.elapsed();
        assert!(elapsed.as_secs_f64() < 5.0, "500 creates took {elapsed:?}");
        assert_eq!(list_tasks(&db).expect("list 503").len(), 503);
    }

    #[test]
    fn recurring_task_completion_undo_and_delete_future() {
        let db = Database::open_in_memory().expect("in-memory DB");
        let rule = RecurrenceRule {
            kind: crate::models::task::RecurrenceKind::Daily,
            interval: 1,
            weekdays: vec![],
            end_date: None,
            max_occurrences: None,
            completed_count: 0,
        };
        let first = create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Standup".into(),
                priority: Some(TaskPriority::Medium),
                due_date: Some("2026-12-20".into()),
                reminder_at: Some(1_797_753_600_000),
                recurrence_rule: Some(rule),
                ..Default::default()
            },
        )
        .expect("create recurring");

        let outcome = update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                completed: Some(true),
                ..Default::default()
            },
        )
        .expect("complete recurring");
        let next = outcome.next_occurrence.expect("next occurrence generated");
        assert_eq!(next.due_date.as_deref(), Some("2026-12-21"));
        assert_eq!(next.priority, TaskPriority::Medium);
        assert!(next.reminder_at.is_some());
        assert_eq!(next.recurrence_series_id, outcome.task.recurrence_series_id);

        // Undo completion and re-complete should NOT duplicate the open next occurrence.
        update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                completed: Some(false),
                ..Default::default()
            },
        )
        .expect("undo complete");
        let re_complete = update_task(
            &db,
            UpdateTaskInput {
                id: first.id.clone(),
                completed: Some(true),
                ..Default::default()
            },
        )
        .expect("re-complete");
        assert!(re_complete.next_occurrence.is_none());
        assert_eq!(list_tasks(&db).expect("all").len(), 2);

        // Delete future occurrences removes open next while keeping completed history if invoked on open task.
        let remaining = delete_future_occurrences(&db, &next.id).expect("delete future");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, first.id);
    }

    #[test]
    fn creates_task_and_tags_atomically_and_rolls_back_on_error() {
        let db = Database::open_in_memory().expect("db");
        let existing_tag = crate::services::tag_service::create_tag(
            &db,
            crate::models::tag::CreateTagInput {
                name: "Work".into(),
                color: None,
            },
        )
        .expect("existing tag");

        // Invalid tag name rolls back before creating task or new tags.
        let bad = create_task(
            &db,
            CreateTaskInput {
                title: "Should rollback".into(),
                tag_names: Some(vec!["valid".into(), "bad tag with spaces".into()]),
                ..Default::default()
            },
        );
        assert!(bad.is_err());
        assert!(list_tasks(&db).expect("tasks").is_empty());
        assert_eq!(
            crate::services::tag_service::list_tags(&db)
                .expect("tags")
                .len(),
            1
        );

        // Nonexistent tag ID rolls back before creating task or new tags.
        let bad_id = create_task(
            &db,
            CreateTaskInput {
                title: "Should rollback id".into(),
                tag_ids: Some(vec!["missing-tag-id".into()]),
                tag_names: Some(vec!["newtag".into()]),
                ..Default::default()
            },
        );
        assert!(bad_id.is_err());
        assert!(list_tasks(&db).expect("tasks").is_empty());
        assert_eq!(
            crate::services::tag_service::list_tags(&db)
                .expect("tags")
                .len(),
            1
        );

        // Successful atomic creation reuses normalized existing tag and creates missing tag.
        let client_id = "11111111-1111-4111-8111-111111111111".to_string();
        let created = create_task(
            &db,
            CreateTaskInput {
                id: Some(client_id.clone()),
                title: "Plan release".into(),
                tag_names: Some(vec!["work".into(), "Launch".into(), "launch".into()]),
                ..Default::default()
            },
        )
        .expect("atomic create");
        assert_eq!(created.id, client_id);
        let tags = crate::services::tag_service::list_tags(&db).expect("tags");
        assert_eq!(tags.len(), 2);
        let links = crate::services::tag_service::list_task_tags(&db).expect("links");
        assert_eq!(links.len(), 2);
        assert!(links
            .iter()
            .any(|l| l.task_id == created.id && l.tag_id == existing_tag.id));

        // Retrying with the same client id is idempotent (no duplicate task or links).
        let retry = create_task(
            &db,
            CreateTaskInput {
                id: Some(client_id),
                title: "Plan release".into(),
                tag_names: Some(vec!["work".into(), "Launch".into()]),
                ..Default::default()
            },
        )
        .expect("retry");
        assert_eq!(retry.id, created.id);
        assert_eq!(list_tasks(&db).expect("tasks").len(), 1);
        assert_eq!(
            crate::services::tag_service::list_task_tags(&db)
                .expect("links")
                .len(),
            2
        );
    }

    #[test]
    fn handles_1000_tasks_with_5_tags_each() {
        let db = Database::open_in_memory().expect("db");
        let start = std::time::Instant::now();
        let mut tag_ids = Vec::new();
        for i in 0..5 {
            let t = crate::services::tag_service::create_tag(
                &db,
                crate::models::tag::CreateTagInput {
                    name: format!("tag{i}"),
                    color: None,
                },
            )
            .expect("tag");
            tag_ids.push(t.id);
        }
        for i in 0..1000 {
            create_task(
                &db,
                CreateTaskInput {
                    title: format!("Benchmark task {i}"),
                    tag_ids: Some(tag_ids.clone()),
                    ..Default::default()
                },
            )
            .expect("bench task");
        }
        let elapsed = start.elapsed();
        assert_eq!(list_tasks(&db).expect("tasks").len(), 1000);
        assert_eq!(
            crate::services::tag_service::list_task_tags(&db)
                .expect("links")
                .len(),
            5000
        );
        // Generous sanity bound; actual timing printed with --nocapture
        assert!(elapsed.as_secs() < 30, "1000x5 took {:?}", elapsed);
    }

    #[test]
    fn restore_task_full_preserves_attachments() {
        let db = Database::open_in_memory().expect("db");
        let task = create_task(
            &db,
            CreateTaskInput {
                title: "Task with attachment".into(),
                ..Default::default()
            },
        )
        .expect("create");
        let att = crate::services::attachment_service::create_attachment(
            &db,
            crate::models::attachment::CreateAttachmentInput {
                task_id: task.id.clone(),
                kind: crate::models::attachment::AttachmentKind::Url,
                title: Some("Example".into()),
                target: "https://example.com/undo-test".into(),
            },
        )
        .expect("attach");
        let saved_atts =
            crate::services::attachment_service::list_attachments(&db, &task.id).expect("list");
        assert_eq!(saved_atts.len(), 1);

        delete_task(&db, &task.id).expect("delete");
        assert!(
            crate::services::attachment_service::list_attachments(&db, &task.id)
                .expect("after delete")
                .is_empty()
        );

        restore_task_full(&db, task.clone(), vec![], vec![], saved_atts).expect("restore");
        let restored_atts =
            crate::services::attachment_service::list_attachments(&db, &task.id).expect("restored");
        assert_eq!(restored_atts.len(), 1);
        assert_eq!(restored_atts[0].id, att.id);
        assert_eq!(restored_atts[0].target, "https://example.com/undo-test");
    }

    #[test]
    fn stress_1000_tasks_reorder_move_delete_preserves_index_integrity() {
        let db = Database::open_in_memory().expect("db");
        let work_list = crate::services::list_service::create_list(
            &db,
            crate::models::list::CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("work");

        let mut ids = Vec::with_capacity(1000);
        for i in 0..1000 {
            let t = create_task(
                &db,
                CreateTaskInput {
                    title: format!("Stress task {i}"),
                    ..Default::default()
                },
            )
            .expect("create");
            ids.push(t.id);
        }

        // Reorder in reverse
        let mut reversed = ids.clone();
        reversed.reverse();
        reorder_tasks(&db, Some("default"), reversed).expect("reorder");

        // Move subset to Work, toggle completion, delete & restore
        for id in ids.iter().take(50) {
            move_task_to_list(&db, id, &work_list.id).expect("move");
            update_task(
                &db,
                UpdateTaskInput {
                    id: id.clone(),
                    completed: Some(true),
                    ..Default::default()
                },
            )
            .expect("complete");
            update_task(
                &db,
                UpdateTaskInput {
                    id: id.clone(),
                    completed: Some(false),
                    ..Default::default()
                },
            )
            .expect("restore completed");
        }

        let victim = list_tasks(&db)
            .expect("list")
            .into_iter()
            .find(|t| t.id == ids[10])
            .expect("victim");
        delete_task(&db, &victim.id).expect("delete");
        restore_task_full(&db, victim, vec![], vec![], vec![]).expect("undo delete");

        let conn = db.lock().expect("lock");
        let integrity: String = conn
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .expect("integrity");
        assert_eq!(integrity, "ok");
        let quick: String = conn
            .query_row("PRAGMA quick_check", [], |r| r.get(0))
            .expect("quick");
        assert_eq!(quick, "ok");
        let mut fk_stmt = conn.prepare("PRAGMA foreign_key_check").expect("fk");
        let fk_count = fk_stmt.query_map([], |_| Ok(())).expect("fk map").count();
        assert_eq!(fk_count, 0);
    }

    #[test]
    fn list_tasks_by_list_filters_accurately() {
        let db = Database::open_in_memory().expect("db");
        let work = crate::services::list_service::create_list(
            &db,
            crate::models::list::CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("create list");
        create_task(
            &db,
            CreateTaskInput {
                list_id: Some("default".into()),
                title: "Inbox task".into(),
                ..Default::default()
            },
        )
        .expect("create inbox");
        create_task(
            &db,
            CreateTaskInput {
                list_id: Some(work.id.clone()),
                title: "Work task".into(),
                ..Default::default()
            },
        )
        .expect("create work");

        let inbox_only = list_tasks_by_list(&db, "default").expect("inbox");
        assert_eq!(inbox_only.len(), 1);
        assert_eq!(inbox_only[0].title, "Inbox task");

        let work_only = list_tasks_by_list(&db, &work.id).expect("work");
        assert_eq!(work_only.len(), 1);
        assert_eq!(work_only[0].title, "Work task");
    }
}
