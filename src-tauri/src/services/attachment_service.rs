use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::database::Database;
use crate::models::attachment::{
    AttachmentKind, CreateAttachmentInput, ReorderAttachmentsInput, TaskAttachment,
    TaskAttachmentCount, UpdateAttachmentInput, MAX_ATTACHMENT_PATH_BYTES,
    MAX_ATTACHMENT_TITLE_CHARS, MAX_ATTACHMENT_URL_BYTES,
};
use crate::models::error::{AppError, AppResult};

const BLOCKED_OPEN_EXTENSIONS: &[&str] = &[
    "exe", "bat", "cmd", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "msi", "msp",
    "scr", "lnk", "reg", "hta", "com", "pif", "cpl", "dll",
];

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_attachment_title(raw: &str) -> AppResult<String> {
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.chars().count() > MAX_ATTACHMENT_TITLE_CHARS {
        return Err(AppError::Validation(format!(
            "Attachment label must be {MAX_ATTACHMENT_TITLE_CHARS} characters or fewer."
        )));
    }
    Ok(normalized)
}

pub fn validate_web_url(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("URL cannot be empty.".into()));
    }
    if trimmed.len() > MAX_ATTACHMENT_URL_BYTES {
        return Err(AppError::Validation(format!(
            "URL exceeds maximum length of {MAX_ATTACHMENT_URL_BYTES} bytes."
        )));
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(AppError::Validation(
            "URL must not contain whitespace or control characters.".into(),
        ));
    }
    let lower = trimmed.to_ascii_lowercase();
    let rest = if let Some(r) = lower.strip_prefix("https://") {
        r
    } else if let Some(r) = lower.strip_prefix("http://") {
        r
    } else {
        return Err(AppError::Validation(
            "Only http:// and https:// web links are allowed.".into(),
        ));
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() {
        return Err(AppError::Validation(
            "URL must include a valid host.".into(),
        ));
    }
    if authority.contains('@') {
        return Err(AppError::Validation(
            "URLs with embedded credentials are not allowed.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

pub fn validate_local_path(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Path cannot be empty.".into()));
    }
    if trimmed.len() > MAX_ATTACHMENT_PATH_BYTES {
        return Err(AppError::Validation(format!(
            "Path exceeds maximum length of {MAX_ATTACHMENT_PATH_BYTES} bytes."
        )));
    }
    if trimmed.contains('\0') {
        return Err(AppError::Validation(
            "Path contains invalid characters.".into(),
        ));
    }
    let p = Path::new(trimmed);
    if !p.is_absolute() {
        return Err(AppError::Validation(
            "Attachment path must be an absolute path.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

pub fn is_unsafe_file_extension(target: &str) -> bool {
    let ext = Path::new(target)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    matches!(ext.as_deref(), Some(e) if BLOCKED_OPEN_EXTENSIONS.contains(&e))
}

pub fn default_title_for_target(kind: AttachmentKind, target: &str) -> String {
    match kind {
        AttachmentKind::Url => {
            let without_scheme = target
                .strip_prefix("https://")
                .or_else(|| target.strip_prefix("http://"))
                .unwrap_or(target);
            without_scheme
                .split(['/', '?', '#'])
                .next()
                .unwrap_or(target)
                .chars()
                .take(MAX_ATTACHMENT_TITLE_CHARS)
                .collect()
        }
        AttachmentKind::File | AttachmentKind::Folder => Path::new(target)
            .file_name()
            .and_then(|n| n.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(target)
            .chars()
            .take(MAX_ATTACHMENT_TITLE_CHARS)
            .collect(),
    }
}

pub fn validate_target(kind: AttachmentKind, raw: &str) -> AppResult<String> {
    match kind {
        AttachmentKind::Url => validate_web_url(raw),
        AttachmentKind::File | AttachmentKind::Folder => validate_local_path(raw),
    }
}

fn enrich_availability(mut item: TaskAttachment) -> TaskAttachment {
    match item.kind {
        AttachmentKind::Url => {
            item.exists = true;
            item.unsafe_to_open = false;
        }
        AttachmentKind::File => {
            let p = Path::new(&item.target);
            item.exists = p.exists() && p.is_file();
            item.unsafe_to_open = is_unsafe_file_extension(&item.target);
        }
        AttachmentKind::Folder => {
            let p = Path::new(&item.target);
            item.exists = p.exists() && p.is_dir();
            item.unsafe_to_open = false;
        }
    }
    item
}

fn map_row(row: &Row<'_>) -> rusqlite::Result<TaskAttachment> {
    let kind_str: String = row.get(2)?;
    let kind = AttachmentKind::parse(&kind_str).unwrap_or(AttachmentKind::Url);
    Ok(TaskAttachment {
        id: row.get(0)?,
        task_id: row.get(1)?,
        kind,
        title: row.get(3)?,
        target: row.get(4)?,
        position: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
        exists: true,
        unsafe_to_open: false,
    })
}

pub fn list_all_attachments_conn(conn: &Connection) -> AppResult<Vec<TaskAttachment>> {
    let mut stmt = conn.prepare(
        "SELECT id, task_id, kind, title, target, position, created_at, updated_at
         FROM task_attachments
         ORDER BY task_id ASC, position ASC, created_at ASC",
    )?;
    let rows = stmt.query_map([], map_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn list_attachments(db: &Database, task_id: &str) -> AppResult<Vec<TaskAttachment>> {
    let raw_items = {
        let conn = db.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, task_id, kind, title, target, position, created_at, updated_at
             FROM task_attachments
             WHERE task_id = ?1
             ORDER BY position ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([task_id], map_row)?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        out
    };
    // Perform filesystem existence checks outside the SQLite lock.
    Ok(raw_items.into_iter().map(enrich_availability).collect())
}

pub fn list_attachment_counts(db: &Database) -> AppResult<Vec<TaskAttachmentCount>> {
    let conn = db.lock()?;
    let mut stmt =
        conn.prepare("SELECT task_id, COUNT(*) FROM task_attachments GROUP BY task_id")?;
    let rows = stmt.query_map([], |row| {
        Ok(TaskAttachmentCount {
            task_id: row.get(0)?,
            count: row.get(1)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn create_attachment(db: &Database, input: CreateAttachmentInput) -> AppResult<TaskAttachment> {
    let target = validate_target(input.kind, &input.target)?;
    let title = match input.title {
        Some(t) if !t.trim().is_empty() => validate_attachment_title(&t)?,
        _ => default_title_for_target(input.kind, &target),
    };
    let now = now_unix_millis()?;
    let id = Uuid::new_v4().to_string();

    let created = {
        let conn = db.lock()?;
        let task_exists: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
            [&input.task_id],
            |row| row.get(0),
        )?;
        if !task_exists {
            return Err(AppError::NotFound(format!(
                "Task '{}' not found.",
                input.task_id
            )));
        }
        let duplicate: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM task_attachments WHERE task_id = ?1 AND kind = ?2 AND target = ?3)",
            params![input.task_id, input.kind.as_str(), target],
            |row| row.get(0),
        )?;
        if duplicate {
            return Err(AppError::Validation(
                "This link or file is already attached to the task.".into(),
            ));
        }
        let next_pos: i64 = conn.query_row(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM task_attachments WHERE task_id = ?1",
            [&input.task_id],
            |row| row.get(0),
        )?;
        conn.execute(
            "INSERT INTO task_attachments (id, task_id, kind, title, target, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![id, input.task_id, input.kind.as_str(), title, target, next_pos, now],
        )?;
        conn.query_row(
            "SELECT id, task_id, kind, title, target, position, created_at, updated_at
             FROM task_attachments WHERE id = ?1",
            [&id],
            map_row,
        )?
    };
    Ok(enrich_availability(created))
}

pub fn update_attachment(db: &Database, input: UpdateAttachmentInput) -> AppResult<TaskAttachment> {
    let now = now_unix_millis()?;
    let updated = {
        let conn = db.lock()?;
        let current: TaskAttachment = conn
            .query_row(
                "SELECT id, task_id, kind, title, target, position, created_at, updated_at
                 FROM task_attachments WHERE id = ?1",
                [&input.id],
                map_row,
            )
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("Attachment '{}' not found.", input.id)))?;

        let target = match input.target {
            Some(ref raw) => validate_target(current.kind, raw)?,
            None => current.target,
        };
        let title = match input.title {
            Some(ref t) if !t.trim().is_empty() => validate_attachment_title(t)?,
            Some(_) => default_title_for_target(current.kind, &target),
            None => current.title,
        };
        conn.execute(
            "UPDATE task_attachments SET title = ?2, target = ?3, updated_at = ?4 WHERE id = ?1",
            params![input.id, title, target, now],
        )?;
        conn.query_row(
            "SELECT id, task_id, kind, title, target, position, created_at, updated_at
             FROM task_attachments WHERE id = ?1",
            [&input.id],
            map_row,
        )?
    };
    Ok(enrich_availability(updated))
}

pub fn delete_attachment(db: &Database, id: &str) -> AppResult<()> {
    let conn = db.lock()?;
    let deleted = conn.execute("DELETE FROM task_attachments WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!(
            "Attachment '{}' not found.",
            id
        )));
    }
    Ok(())
}

pub fn reorder_attachments(
    db: &Database,
    input: ReorderAttachmentsInput,
) -> AppResult<Vec<TaskAttachment>> {
    let now = now_unix_millis()?;
    {
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;
        for (idx, id) in input.ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE task_attachments SET position = ?2, updated_at = ?3
                 WHERE id = ?1 AND task_id = ?4",
                params![id, idx as i64, now, input.task_id],
            )?;
        }
        tx.commit()?;
    }
    list_attachments(db, &input.task_id)
}

pub fn get_attachment(db: &Database, id: &str) -> AppResult<Option<TaskAttachment>> {
    let item = {
        let conn = db.lock()?;
        conn.query_row(
            "SELECT id, task_id, kind, title, target, position, created_at, updated_at
             FROM task_attachments WHERE id = ?1",
            [id],
            map_row,
        )
        .optional()?
    };
    Ok(item.map(enrich_availability))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::task::CreateTaskInput;
    use crate::services::task_service;

    #[test]
    fn validates_http_urls_and_rejects_unsafe_schemes_credentials_and_whitespace() {
        assert!(validate_web_url("https://example.com/docs").is_ok());
        assert!(validate_web_url("http://localhost:3000/test").is_ok());
        assert!(validate_web_url("javascript:alert(1)").is_err());
        assert!(validate_web_url("data:text/html,hi").is_err());
        assert!(validate_web_url("file:///C:/Windows/System32").is_err());
        assert!(validate_web_url("https://user:pass@example.com").is_err());
        assert!(validate_web_url("https://example.com/a b").is_err());
        assert!(validate_web_url("").is_err());
    }

    #[test]
    fn flags_executables_and_scripts_as_unsafe_to_open_directly() {
        assert!(is_unsafe_file_extension(r"C:\Temp\setup.exe"));
        assert!(is_unsafe_file_extension(r"C:\Temp\script.ps1"));
        assert!(is_unsafe_file_extension(r"C:\Temp\shortcut.lnk"));
        assert!(!is_unsafe_file_extension(r"C:\Temp\notes.pdf"));
        assert!(!is_unsafe_file_extension(r"C:\Temp\photo.png"));
    }

    #[test]
    fn supports_crud_counts_duplicate_rejection_reorder_and_cascade_delete() {
        let db = Database::open_in_memory().unwrap();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Design review".into(),
                ..Default::default()
            },
        )
        .unwrap();

        let a1 = create_attachment(
            &db,
            CreateAttachmentInput {
                task_id: task.id.clone(),
                kind: AttachmentKind::Url,
                title: None,
                target: "https://example.com/spec".into(),
            },
        )
        .unwrap();
        assert_eq!(a1.title, "example.com");

        // Duplicate rejection
        assert!(create_attachment(
            &db,
            CreateAttachmentInput {
                task_id: task.id.clone(),
                kind: AttachmentKind::Url,
                title: Some("Dup".into()),
                target: "https://example.com/spec".into(),
            }
        )
        .is_err());

        let a2 = create_attachment(
            &db,
            CreateAttachmentInput {
                task_id: task.id.clone(),
                kind: AttachmentKind::Url,
                title: Some("Figma".into()),
                target: "https://figma.com/file/123".into(),
            },
        )
        .unwrap();

        let counts = list_attachment_counts(&db).unwrap();
        assert_eq!(counts.len(), 1);
        assert_eq!(counts[0].count, 2);

        let reordered = reorder_attachments(
            &db,
            ReorderAttachmentsInput {
                task_id: task.id.clone(),
                ordered_ids: vec![a2.id.clone(), a1.id.clone()],
            },
        )
        .unwrap();
        assert_eq!(reordered[0].id, a2.id);

        let updated = update_attachment(
            &db,
            UpdateAttachmentInput {
                id: a1.id.clone(),
                title: Some("API Spec".into()),
                target: None,
            },
        )
        .unwrap();
        assert_eq!(updated.title, "API Spec");

        // Deleting task cascades attachment cleanup cleanly.
        task_service::delete_task(&db, &task.id).unwrap();
        assert!(list_attachments(&db, &task.id).unwrap().is_empty());
    }
}
