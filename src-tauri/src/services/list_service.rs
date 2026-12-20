use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::list::{CreateListInput, RenameListInput, TaskList};
use crate::models::preferences::MAX_LIST_TITLE_CHARS;

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_list_name(raw: &str) -> AppResult<String> {
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return Err(AppError::Validation("List name cannot be empty".into()));
    }
    if normalized.chars().count() > MAX_LIST_TITLE_CHARS {
        return Err(AppError::Validation(format!(
            "List name cannot exceed {MAX_LIST_TITLE_CHARS} characters"
        )));
    }
    Ok(normalized)
}

fn map_list_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskList> {
    Ok(TaskList {
        id: row.get(0)?,
        name: row.get(1)?,
        position: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

pub fn list_lists(db: &Database) -> AppResult<Vec<TaskList>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "
        SELECT id, name, position, created_at, updated_at
        FROM lists
        ORDER BY position ASC, created_at ASC
        ",
    )?;
    let rows = stmt.query_map([], map_list_row)?;
    let mut lists = Vec::new();
    for item in rows {
        lists.push(item?);
    }
    Ok(lists)
}

pub fn create_list(db: &Database, input: CreateListInput) -> AppResult<TaskList> {
    let name = validate_list_name(&input.name)?;
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let conn = db.lock()?;
    let next_position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM lists",
        [],
        |row| row.get(0),
    )?;

    conn.execute(
        "
        INSERT INTO lists (id, name, position, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5)
        ",
        params![id, name, next_position, now, now],
    )?;

    Ok(TaskList {
        id,
        name,
        position: next_position,
        created_at: now,
        updated_at: now,
    })
}

pub fn rename_list(db: &Database, input: RenameListInput) -> AppResult<TaskList> {
    let name = validate_list_name(&input.name)?;
    let now = now_unix_millis()?;
    let conn = db.lock()?;

    let existing: Option<TaskList> = conn
        .query_row(
            "SELECT id, name, position, created_at, updated_at FROM lists WHERE id = ?1",
            [&input.id],
            map_list_row,
        )
        .optional()?;

    let mut list = existing.ok_or_else(|| AppError::NotFound(format!("List {}", input.id)))?;
    list.name = name;
    list.updated_at = now;

    conn.execute(
        "UPDATE lists SET name = ?1, updated_at = ?2 WHERE id = ?3",
        params![list.name, list.updated_at, list.id],
    )?;

    Ok(list)
}

pub fn delete_list(db: &Database, id: &str) -> AppResult<Vec<TaskList>> {
    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let total_lists: i64 = tx.query_row("SELECT COUNT(*) FROM lists", [], |row| row.get(0))?;
    if total_lists <= 1 {
        return Err(AppError::Validation(
            "Cannot delete the final remaining list".into(),
        ));
    }

    let affected = tx.execute("DELETE FROM lists WHERE id = ?1", [id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("List {id}")));
    }

    let mut remaining_ids = Vec::new();
    {
        let mut stmt = tx.prepare("SELECT id FROM lists ORDER BY position ASC, created_at ASC")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        for row_id in rows {
            remaining_ids.push(row_id?);
        }
    }

    let now = now_unix_millis()?;
    for (index, row_id) in remaining_ids.iter().enumerate() {
        tx.execute(
            "UPDATE lists SET position = ?1, updated_at = ?2 WHERE id = ?3",
            params![index as i64, now, row_id],
        )?;
    }

    tx.commit()?;
    drop(conn);
    list_lists(db)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_renames_and_deletes_lists_while_protecting_final_list() {
        let db = Database::open_in_memory().expect("in-memory DB");

        let initial = list_lists(&db).expect("initial lists");
        assert_eq!(initial.len(), 1);
        assert_eq!(initial[0].id, "default");

        let err = delete_list(&db, "default").expect_err("cannot delete last list");
        assert!(matches!(err, AppError::Validation(_)));

        let work = create_list(
            &db,
            CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("create work");
        assert_eq!(work.name, "Work");
        assert_eq!(work.position, 1);

        let renamed = rename_list(
            &db,
            RenameListInput {
                id: work.id.clone(),
                name: "  Deep Work  ".into(),
            },
        )
        .expect("rename");
        assert_eq!(renamed.name, "Deep Work");

        let remaining = delete_list(&db, &work.id).expect("delete work");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, "default");
    }
}
