use std::collections::HashSet;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension, Transaction};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::tag::{
    CreateTagInput, SetTaskTagsInput, Tag, TagColor, TaskTagLink, UpdateTagInput,
};

const MAX_TAG_NAME_CHARS: usize = 32;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

/// Validates and returns `(display_name, normalized_name)`.
pub fn validate_tag_name(raw: &str) -> AppResult<(String, String)> {
    let stripped = raw.trim().trim_start_matches('#').trim();
    if stripped.is_empty() {
        return Err(AppError::Validation("Tag name cannot be empty".into()));
    }
    if stripped.chars().any(char::is_whitespace) {
        return Err(AppError::Validation(
            "Tag name cannot contain spaces".into(),
        ));
    }
    if stripped.chars().count() > MAX_TAG_NAME_CHARS {
        return Err(AppError::Validation(format!(
            "Tag name cannot exceed {MAX_TAG_NAME_CHARS} characters"
        )));
    }
    let normalized = stripped.to_lowercase();
    Ok((stripped.to_string(), normalized))
}

pub fn list_tags(db: &Database) -> AppResult<Vec<Tag>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "
        SELECT t.id, t.name, t.color, COUNT(tt.task_id) AS usage_count, t.created_at, t.updated_at
        FROM tags t
        LEFT JOIN task_tags tt ON tt.tag_id = t.id
        GROUP BY t.id
        ORDER BY usage_count DESC, t.normalized_name ASC
        ",
    )?;
    let rows = stmt.query_map([], |row| {
        let color_raw: String = row.get(2)?;
        Ok(Tag {
            id: row.get(0)?,
            name: row.get(1)?,
            color: TagColor::from_db(&color_raw),
            usage_count: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;
    let mut tags = Vec::new();
    for row in rows {
        tags.push(row?);
    }
    Ok(tags)
}

pub fn list_task_tags(db: &Database) -> AppResult<Vec<TaskTagLink>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare("SELECT task_id, tag_id FROM task_tags ORDER BY created_at ASC")?;
    let rows = stmt.query_map([], |row| {
        Ok(TaskTagLink {
            task_id: row.get(0)?,
            tag_id: row.get(1)?,
        })
    })?;
    let mut links = Vec::new();
    for row in rows {
        links.push(row?);
    }
    Ok(links)
}

pub fn create_tag(db: &Database, input: CreateTagInput) -> AppResult<Tag> {
    let (name, normalized) = validate_tag_name(&input.name)?;
    let color = input.color.unwrap_or_default();
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM tags WHERE normalized_name = ?1)",
        [&normalized],
        |row| row.get(0),
    )?;
    if exists {
        return Err(AppError::Validation(format!("Tag #{name} already exists")));
    }

    conn.execute(
        "
        INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ",
        params![id, name, normalized, color.as_str(), now, now],
    )?;

    Ok(Tag {
        id,
        name,
        color,
        usage_count: 0,
        created_at: now,
        updated_at: now,
    })
}

pub fn update_tag(db: &Database, input: UpdateTagInput) -> AppResult<Tag> {
    let now = now_unix_millis()?;
    let conn = db.lock()?;

    let existing: Option<(String, String, i64)> = conn
        .query_row(
            "SELECT name, color, created_at FROM tags WHERE id = ?1",
            [&input.id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    let (cur_name, cur_color, created_at) =
        existing.ok_or_else(|| AppError::NotFound(format!("Tag {}", input.id)))?;

    let (next_name, next_normalized) = match input.name {
        Some(raw) => validate_tag_name(&raw)?,
        None => {
            let norm = cur_name.to_lowercase();
            (cur_name, norm)
        }
    };

    let collision: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM tags WHERE normalized_name = ?1 AND id != ?2)",
        params![&next_normalized, &input.id],
        |row| row.get(0),
    )?;
    if collision {
        return Err(AppError::Validation(format!(
            "Tag #{next_name} already exists"
        )));
    }

    let next_color = input.color.unwrap_or_else(|| TagColor::from_db(&cur_color));
    conn.execute(
        "
        UPDATE tags
        SET name = ?1, normalized_name = ?2, color = ?3, updated_at = ?4
        WHERE id = ?5
        ",
        params![
            next_name,
            next_normalized,
            next_color.as_str(),
            now,
            input.id
        ],
    )?;

    let usage_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM task_tags WHERE tag_id = ?1",
        [&input.id],
        |row| row.get(0),
    )?;

    Ok(Tag {
        id: input.id,
        name: next_name,
        color: next_color,
        usage_count,
        created_at,
        updated_at: now,
    })
}

pub fn delete_tag(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let affected = conn.execute("DELETE FROM tags WHERE id = ?1", [id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Tag {id}")));
    }
    Ok(())
}

pub fn set_task_tags(db: &Database, input: SetTaskTagsInput) -> AppResult<Vec<TaskTagLink>> {
    let now = now_unix_millis()?;
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let task_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
        [&input.task_id],
        |row| row.get(0),
    )?;
    if !task_exists {
        return Err(AppError::NotFound(format!("Task {}", input.task_id)));
    }

    let mut unique_ids = Vec::new();
    let mut seen = HashSet::new();
    for raw_id in input.tag_ids {
        let tid = raw_id.trim().to_string();
        if tid.is_empty() || !seen.insert(tid.clone()) {
            continue;
        }
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
            [&tid],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!("Tag {tid}")));
        }
        unique_ids.push(tid);
    }

    tx.execute("DELETE FROM task_tags WHERE task_id = ?1", [&input.task_id])?;
    for tag_id in &unique_ids {
        tx.execute(
            "INSERT INTO task_tags (task_id, tag_id, created_at) VALUES (?1, ?2, ?3)",
            params![input.task_id, tag_id, now],
        )?;
    }

    tx.commit()?;
    drop(conn);
    list_task_tags(db)
}

pub fn clone_task_tags_tx(
    tx: &Transaction<'_>,
    source_task_id: &str,
    target_task_id: &str,
    now: i64,
) -> AppResult<()> {
    tx.execute(
        "
        INSERT OR IGNORE INTO task_tags (task_id, tag_id, created_at)
        SELECT ?1, tag_id, ?2 FROM task_tags WHERE task_id = ?3
        ",
        params![target_task_id, now, source_task_id],
    )?;
    Ok(())
}

pub fn restore_task_tags_tx(
    tx: &Transaction<'_>,
    task_id: &str,
    tag_ids: &[String],
    now: i64,
) -> AppResult<()> {
    for tag_id in tag_ids {
        tx.execute(
            "
            INSERT OR IGNORE INTO task_tags (task_id, tag_id, created_at)
            SELECT ?1, id, ?2 FROM tags WHERE id = ?3
            ",
            params![task_id, now, tag_id],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::{CreateTaskInput, RecurrenceKind, RecurrenceRule, UpdateTaskInput};
    use crate::services::{backup_service, task_service};

    #[test]
    fn creates_renames_deduplicates_and_deletes_tags_without_deleting_tasks() {
        let db = Database::open_in_memory().expect("db");
        let t1 = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Ship portfolio".into(),
                ..Default::default()
            },
        )
        .expect("task");

        let work = create_tag(
            &db,
            CreateTagInput {
                name: "#Work".into(),
                color: Some(TagColor::Ocean),
            },
        )
        .expect("work");
        assert_eq!(work.name, "Work");
        assert_eq!(work.color, TagColor::Ocean);

        // Case-insensitive duplicate rejected
        assert!(create_tag(
            &db,
            CreateTagInput {
                name: "work".into(),
                color: None
            }
        )
        .is_err());

        // Assign tag to task
        set_task_tags(
            &db,
            SetTaskTagsInput {
                task_id: t1.id.clone(),
                tag_ids: vec![work.id.clone(), work.id.clone()],
            },
        )
        .expect("set");
        let tags = list_tags(&db).expect("list");
        assert_eq!(tags[0].usage_count, 1);

        // Rename tag globally
        let renamed = update_tag(
            &db,
            UpdateTagInput {
                id: work.id.clone(),
                name: Some("Career".into()),
                color: Some(TagColor::Lavender),
            },
        )
        .expect("rename");
        assert_eq!(renamed.name, "Career");
        assert_eq!(renamed.usage_count, 1);

        // Delete tag must NOT delete task
        delete_tag(&db, &work.id).expect("delete tag");
        assert_eq!(task_service::list_tasks(&db).expect("tasks").len(), 1);
        assert!(list_task_tags(&db).expect("links").is_empty());
    }

    #[test]
    fn preserves_tags_across_recurring_tasks_and_backup_roundtrip() {
        let db = Database::open_in_memory().expect("db");
        let tag = create_tag(
            &db,
            CreateTagInput {
                name: "design".into(),
                color: Some(TagColor::Coral),
            },
        )
        .expect("tag");

        let parent = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Weekly design review".into(),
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
        set_task_tags(
            &db,
            SetTaskTagsInput {
                task_id: parent.id.clone(),
                tag_ids: vec![tag.id.clone()],
            },
        )
        .expect("assign");

        let outcome = task_service::update_task(
            &db,
            UpdateTaskInput {
                id: parent.id.clone(),
                completed: Some(true),
                ..Default::default()
            },
        )
        .expect("complete recurring");
        let next = outcome.next_occurrence.expect("next occurrence");
        let links = list_task_tags(&db).expect("links");
        assert!(links
            .iter()
            .any(|l| l.task_id == next.id && l.tag_id == tag.id));

        // JSON + Markdown export & replace import round-trip
        let json = backup_service::export_json(&db, "0.1.2").expect("export json");
        let md = backup_service::export_markdown(&db).expect("export md");
        assert!(md.contains("#design"));

        let db2 = Database::open_in_memory().expect("db2");
        backup_service::import_backup_from_str(
            &db2,
            &json,
            backup_service::ImportMode::Replace,
            None,
            "0.1.2",
        )
        .expect("import");
        assert_eq!(list_tags(&db2).expect("db2 tags").len(), 1);
        assert_eq!(list_task_tags(&db2).expect("db2 links").len(), 2);
    }
}
