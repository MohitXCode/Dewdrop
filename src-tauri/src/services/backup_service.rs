use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::database::Database;
use crate::models::attachment::TaskAttachment;
use crate::models::error::{AppError, AppResult};
use crate::models::focus::FocusSession;
use crate::models::insights::TaskCompletionEvent;
use crate::models::list::TaskList;
use crate::models::note::StickyNote;
use crate::models::preferences::{AppPreferences, UpdatePreferencesInput};
use crate::models::subtask::Subtask;
use crate::models::tag::{Tag, TaskTagLink};
use crate::models::task::{Task, TaskPriority};
use crate::models::time_tracking::TimeEntry;
use crate::models::widget::DesktopWidget;
use crate::services::{
    attachment_service, background_asset_service, focus_service, insights_service, list_service,
    note_service, preferences_service, subtask_service, tag_service, task_service,
    time_tracking_service, widget_service,
};

pub const MAX_BACKUP_IMAGE_PAYLOAD_BYTES: usize = 48 * 1024 * 1024;
pub const PENDING_BACKUP_TTL_MS: i64 = 15 * 60 * 1000;
pub const MAX_RECOVERY_SNAPSHOTS: usize = 5;

#[derive(Debug, Clone)]
struct PendingBackupEntry {
    token: String,
    path: std::path::PathBuf,
    sha256: String,
    created_at_ms: i64,
}

#[derive(Debug, Default)]
pub struct PendingBackupSelectionState {
    inner: std::sync::Mutex<Option<PendingBackupEntry>>,
}

impl PendingBackupSelectionState {
    pub fn register(&self, path: std::path::PathBuf, sha256: String) -> AppResult<String> {
        self.register_at(path, sha256, now_unix_millis()?)
    }

    pub fn register_at(
        &self,
        path: std::path::PathBuf,
        sha256: String,
        created_at_ms: i64,
    ) -> AppResult<String> {
        let token = uuid::Uuid::new_v4().to_string();
        let mut guard = self
            .inner
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;
        *guard = Some(PendingBackupEntry {
            token: token.clone(),
            path,
            sha256,
            created_at_ms,
        });
        Ok(token)
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = None;
        }
    }

    pub fn consume_matching(
        &self,
        token: &str,
        now_ms: i64,
    ) -> AppResult<(std::path::PathBuf, String)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|err| AppError::Lock(err.to_string()))?;
        let Some(entry) = guard.take() else {
            return Err(AppError::Validation(
                "No pending backup selection. Please select and preview a backup file first."
                    .into(),
            ));
        };
        if entry.token != token {
            return Err(AppError::Validation(
                "Backup selection is stale or invalid. Please select and preview the backup file again."
                    .into(),
            ));
        }
        if now_ms.saturating_sub(entry.created_at_ms) > PENDING_BACKUP_TTL_MS {
            return Err(AppError::Validation(
                "Backup selection expired. Please select and preview the backup file again.".into(),
            ));
        }
        Ok((entry.path, entry.sha256))
    }
}

pub fn read_and_verify_pending_backup(path: &Path, expected_sha256: &str) -> AppResult<String> {
    use sha2::{Digest, Sha256};
    let raw = std::fs::read_to_string(path)?;
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    let actual_sha = format!("{:x}", hasher.finalize());
    if actual_sha != expected_sha256 {
        return Err(AppError::Validation(
            "Selected backup file changed after preview. Please select and preview it again."
                .into(),
        ));
    }
    Ok(raw)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupBackgroundAsset {
    pub id: String,
    pub sha256: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
    pub byte_size: u64,
    pub created_at: i64,
    pub data_base64: String,
}

pub const BACKUP_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
    pub schema_version: u32,
    pub exported_at: i64,
    pub app_version: String,
    pub lists: Vec<TaskList>,
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub subtasks: Vec<Subtask>,
    #[serde(default)]
    pub tags: Vec<Tag>,
    #[serde(default)]
    pub task_tags: Vec<TaskTagLink>,
    #[serde(default)]
    pub focus_sessions: Vec<FocusSession>,
    #[serde(default)]
    pub time_entries: Vec<TimeEntry>,
    #[serde(default)]
    pub task_completion_events: Vec<TaskCompletionEvent>,
    #[serde(default)]
    pub desktop_widgets: Vec<DesktopWidget>,
    #[serde(default)]
    pub sticky_notes: Option<Vec<StickyNote>>,
    #[serde(default)]
    pub task_attachments: Option<Vec<TaskAttachment>>,
    #[serde(default)]
    pub appearance_presets: Vec<crate::models::theme_library::AppearancePreset>,
    #[serde(default)]
    pub favorite_appearances: Vec<crate::models::theme_library::FavoriteAppearance>,
    #[serde(default)]
    pub recent_appearances: Vec<crate::models::theme_library::RecentAppearance>,
    #[serde(default)]
    pub workspace_themes: Vec<crate::models::theme_library::WorkspaceTheme>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background_assets: Option<Vec<BackupBackgroundAsset>>,
    pub preferences: Option<AppPreferences>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub import_token: String,
    pub schema_version: u32,
    pub exported_at: i64,
    pub list_count: usize,
    pub task_count: usize,
    pub reminder_count: usize,
    pub has_preferences: bool,
    pub background_image_count: usize,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ImportMode {
    Merge,
    Replace,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub mode: String,
    pub lists_imported: usize,
    pub tasks_imported: usize,
    pub recovery_backup_path: Option<String>,
}

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn build_backup_payload(db: &Database, app_version: &str) -> AppResult<BackupPayload> {
    let lists = list_service::list_lists(db)?;
    let tasks = task_service::list_tasks(db)?;
    let subtasks = subtask_service::list_subtasks(db, None)?;
    let tags = tag_service::list_tags(db)?;
    let task_tags = tag_service::list_task_tags(db)?;
    let preferences = preferences_service::get_preferences(db)?;
    // Read all historical tables without arbitrary limits on a single locked connection.
    let (
        focus_sessions,
        time_entries,
        task_completion_events,
        desktop_widgets,
        sticky_notes,
        task_attachments,
        appearance_presets,
        favorite_appearances,
        recent_appearances,
        workspace_themes,
    ) = {
        let conn = db.lock()?;
        (
            focus_service::list_all_focus_sessions_conn(&conn)?,
            time_tracking_service::list_all_time_entries_conn(&conn)?,
            insights_service::list_all_completion_events_conn(&conn)?,
            widget_service::list_widgets_conn(&conn)?,
            note_service::list_all_notes_conn(&conn)?,
            attachment_service::list_all_attachments_conn(&conn)?,
            crate::services::theme_library_service::list_presets_conn(&conn)?,
            crate::services::theme_library_service::list_favorites_conn(&conn)?,
            crate::services::theme_library_service::list_recents_conn(&conn)?,
            crate::services::theme_library_service::list_workspaces_conn(&conn)?,
        )
    };
    Ok(BackupPayload {
        schema_version: BACKUP_SCHEMA_VERSION,
        exported_at: now_unix_millis()?,
        app_version: app_version.to_string(),
        lists,
        tasks,
        subtasks,
        tags,
        task_tags,
        focus_sessions,
        time_entries,
        task_completion_events,
        desktop_widgets,
        sticky_notes: Some(sticky_notes),
        task_attachments: Some(task_attachments),
        appearance_presets,
        favorite_appearances,
        recent_appearances,
        workspace_themes,
        background_assets: None,
        preferences: Some(preferences),
    })
}

#[cfg(test)]
pub fn export_json(db: &Database, app_version: &str) -> AppResult<String> {
    export_json_with_options(db, None, app_version, false)
}

pub fn create_recovery_snapshot(
    db: &Database,
    bg_dir: Option<&Path>,
    recovery_dir: &Path,
    app_version: &str,
    now_ms: i64,
) -> AppResult<String> {
    use std::io::Write;
    std::fs::create_dir_all(recovery_dir)?;
    let recovery_json = export_json_with_options(db, bg_dir, app_version, bg_dir.is_some())?;
    // Verify the generated recovery snapshot parses cleanly before writing or mutating user data.
    parse_and_validate_backup(&recovery_json)?;

    let short_id = &uuid::Uuid::new_v4().simple().to_string()[..8];
    let recovery_file = recovery_dir.join(format!("dewdrop-recovery-{now_ms}-{short_id}.json"));
    crate::commands::insights::write_file_atomically(&recovery_file, |writer| {
        writer.write_all(recovery_json.as_bytes())?;
        Ok(())
    })?;
    prune_recovery_snapshots(recovery_dir, &recovery_file, MAX_RECOVERY_SNAPSHOTS);
    Ok(recovery_file.to_string_lossy().to_string())
}

fn prune_recovery_snapshots(recovery_dir: &Path, keep_latest: &Path, max_keep: usize) {
    let Ok(entries) = std::fs::read_dir(recovery_dir) else {
        return;
    };
    let mut snapshots: Vec<(std::path::PathBuf, std::time::SystemTime)> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.is_file() || path == keep_latest {
                return None;
            }
            let name = path.file_name()?.to_str()?;
            if !name.starts_with("dewdrop-recovery-") || !name.ends_with(".json") {
                return None;
            }
            let modified = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            Some((path, modified))
        })
        .collect();

    // keep_latest is already excluded from `snapshots`, so keep at most `max_keep - 1` older ones.
    let keep_older = max_keep.saturating_sub(1);
    if snapshots.len() <= keep_older {
        return;
    }
    snapshots.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| b.0.cmp(&a.0)));
    for (old_path, _) in snapshots.into_iter().skip(keep_older) {
        let _ = std::fs::remove_file(old_path);
    }
}

pub fn export_json_with_options(
    db: &Database,
    bg_dir: Option<&Path>,
    app_version: &str,
    include_background_images: bool,
) -> AppResult<String> {
    let mut payload = build_backup_payload(db, app_version)?;
    if include_background_images {
        if let Some(dir) = bg_dir {
            let mut needed_ids = HashSet::new();
            if let Some(ref prefs) = payload.preferences {
                if let Some(ref bg) = prefs.background_config {
                    if let Some(ref id) = bg.image_asset_id {
                        needed_ids.insert(id.clone());
                    }
                }
            }
            for w in &payload.desktop_widgets {
                if let Some(ref bg) = w.background_config {
                    if let Some(ref id) = bg.image_asset_id {
                        needed_ids.insert(id.clone());
                    }
                }
            }
            if let Some(ref notes) = payload.sticky_notes {
                for n in notes {
                    if let Some(ref bg) = n.background_config {
                        if let Some(ref id) = bg.image_asset_id {
                            needed_ids.insert(id.clone());
                        }
                    }
                }
            }

            let mut assets_out = Vec::new();
            let mut total_bytes = 0usize;
            for id in needed_ids {
                if let Some(meta) = background_asset_service::get_background_asset(db, &id)? {
                    let path =
                        background_asset_service::asset_file_path(dir, &meta.id, &meta.mime_type)?;
                    if path.is_file() {
                        let bytes = std::fs::read(&path)?;
                        total_bytes = total_bytes.saturating_add(bytes.len());
                        if total_bytes > MAX_BACKUP_IMAGE_PAYLOAD_BYTES {
                            return Err(AppError::Validation(
                                "Portable background image payload exceeds 48 MB export limit."
                                    .into(),
                            ));
                        }
                        use base64::Engine;
                        let data_base64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                        assets_out.push(BackupBackgroundAsset {
                            id: meta.id,
                            sha256: meta.sha256,
                            mime_type: meta.mime_type,
                            width: meta.width,
                            height: meta.height,
                            byte_size: meta.byte_size,
                            created_at: meta.created_at,
                            data_base64,
                        });
                    }
                }
            }
            payload.background_assets = Some(assets_out);
        }
    }
    Ok(serde_json::to_string_pretty(&payload)?)
}

pub fn export_markdown(db: &Database) -> AppResult<String> {
    let lists = list_service::list_lists(db)?;
    let tasks = task_service::list_tasks(db)?;
    let subtasks = subtask_service::list_subtasks(db, None)?;
    let tags = tag_service::list_tags(db)?;
    let task_tags = tag_service::list_task_tags(db)?;
    let tag_names: HashMap<&str, &str> = tags
        .iter()
        .map(|t| (t.id.as_str(), t.name.as_str()))
        .collect();

    let mut out = String::from("# Dewdrop Tasks\n\n");
    for list in lists {
        out.push_str(&format!("## {}\n\n", list.name));
        let list_tasks: Vec<&Task> = tasks.iter().filter(|t| t.list_id == list.id).collect();
        if list_tasks.is_empty() {
            out.push_str("_No tasks_\n\n");
            continue;
        }
        for task in list_tasks {
            let check = if task.completed { "x" } else { " " };
            let priority_tag = match task.priority {
                TaskPriority::None => String::new(),
                TaskPriority::Low => " [Low]".to_string(),
                TaskPriority::Medium => " [Medium]".to_string(),
                TaskPriority::High => " [High]".to_string(),
            };
            let due_tag = match &task.due_date {
                Some(d) => format!(" (due {d})"),
                None => String::new(),
            };
            let hashtags: String = task_tags
                .iter()
                .filter(|l| l.task_id == task.id)
                .filter_map(|l| tag_names.get(l.tag_id.as_str()))
                .map(|n| format!(" #{n}"))
                .collect();
            out.push_str(&format!(
                "- [{check}] {}{priority_tag}{due_tag}{hashtags}\n",
                task.title
            ));
            for sub in subtasks.iter().filter(|s| s.task_id == task.id) {
                let sub_check = if sub.completed { "x" } else { " " };
                out.push_str(&format!("  - [{sub_check}] {}\n", sub.title));
            }
        }
        out.push('\n');
    }

    Ok(out)
}

fn normalize_window_mode_in_array(arr: &mut [serde_json::Value]) -> AppResult<()> {
    use crate::models::window_mode::WindowMode;
    for entry in arr {
        let Some(obj) = entry.as_object_mut() else {
            continue;
        };
        let legacy_pin = obj
            .get("alwaysOnTop")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let resolved = match obj.get("windowMode") {
            Some(serde_json::Value::String(s)) => WindowMode::validate(s)?,
            Some(serde_json::Value::Null) | None => WindowMode::from_legacy_pin(legacy_pin),
            Some(_) => {
                return Err(AppError::Validation(
                    "Invalid windowMode value in backup (expected string).".into(),
                ));
            }
        };
        obj.insert(
            "windowMode".into(),
            serde_json::Value::String(resolved.as_str().into()),
        );
        obj.insert(
            "alwaysOnTop".into(),
            serde_json::Value::Bool(resolved.is_always_on_top()),
        );
    }
    Ok(())
}

pub fn parse_and_validate_backup(raw: &str) -> AppResult<BackupPayload> {
    let mut raw_val: serde_json::Value = serde_json::from_str(raw).map_err(|err| {
        AppError::Validation(format!("Backup file is not valid Dewdrop JSON: {err}"))
    })?;
    if let Some(arr) = raw_val
        .get_mut("desktopWidgets")
        .and_then(|v| v.as_array_mut())
    {
        normalize_window_mode_in_array(arr)?;
    }
    if let Some(arr) = raw_val
        .get_mut("stickyNotes")
        .and_then(|v| v.as_array_mut())
    {
        normalize_window_mode_in_array(arr)?;
    }
    let mut payload: BackupPayload = serde_json::from_value(raw_val).map_err(|err| {
        AppError::Validation(format!("Backup file is not valid Dewdrop JSON: {err}"))
    })?;

    if payload.schema_version != BACKUP_SCHEMA_VERSION {
        return Err(AppError::Validation(format!(
            "Unsupported backup schema version {} (expected {BACKUP_SCHEMA_VERSION})",
            payload.schema_version
        )));
    }

    if payload.lists.is_empty() {
        return Err(AppError::Validation(
            "Backup file must contain at least one task list".into(),
        ));
    }

    let mut list_ids = HashSet::new();
    for list in &mut payload.lists {
        if list.id.trim().is_empty() {
            return Err(AppError::Validation("Backup list has an empty ID".into()));
        }
        list.name = list_service::validate_list_name(&list.name)?;
        if !list_ids.insert(list.id.clone()) {
            return Err(AppError::Validation(format!(
                "Backup contains duplicate list ID {}",
                list.id
            )));
        }
    }

    let mut task_ids = HashSet::new();
    for task in &mut payload.tasks {
        if task.id.trim().is_empty() {
            return Err(AppError::Validation("Backup task has an empty ID".into()));
        }
        if !task_ids.insert(task.id.clone()) {
            return Err(AppError::Validation(format!(
                "Backup contains duplicate task ID {}",
                task.id
            )));
        }
        if !list_ids.contains(&task.list_id) {
            return Err(AppError::Validation(format!(
                "Backup task \"{}\" references missing list {}",
                task.title, task.list_id
            )));
        }
        let normalized = task.title.split_whitespace().collect::<Vec<_>>().join(" ");
        if normalized.is_empty() {
            return Err(AppError::Validation(
                "Backup contains a task with an empty title".into(),
            ));
        }
        task.title = normalized;
        if let Some(ref due) = task.due_date {
            task.due_date = Some(task_service::validate_due_date(due)?);
        }
    }

    let mut subtask_ids = HashSet::new();
    for subtask in &mut payload.subtasks {
        if subtask.id.trim().is_empty() {
            return Err(AppError::Validation(
                "Backup subtask has an empty ID".into(),
            ));
        }
        if !subtask_ids.insert(subtask.id.clone()) {
            return Err(AppError::Validation(format!(
                "Backup contains duplicate subtask ID {}",
                subtask.id
            )));
        }
        if !task_ids.contains(&subtask.task_id) {
            return Err(AppError::Validation(format!(
                "Backup subtask \"{}\" references missing task {}",
                subtask.title, subtask.task_id
            )));
        }
        subtask.title = task_service::validate_title(&subtask.title)?;
    }

    let mut tag_ids = HashSet::new();
    let mut tag_norms = HashSet::new();
    for tag in &mut payload.tags {
        if tag.id.trim().is_empty() {
            return Err(AppError::Validation("Backup tag has an empty ID".into()));
        }
        if !tag_ids.insert(tag.id.clone()) {
            return Err(AppError::Validation(format!(
                "Backup contains duplicate tag ID {}",
                tag.id
            )));
        }
        let (display, norm) = tag_service::validate_tag_name(&tag.name)?;
        if !tag_norms.insert(norm) {
            return Err(AppError::Validation(format!(
                "Backup contains duplicate tag name #{display}"
            )));
        }
        tag.name = display;
    }

    for link in &payload.task_tags {
        if !task_ids.contains(&link.task_id) {
            return Err(AppError::Validation(format!(
                "Backup task-tag references missing task {}",
                link.task_id
            )));
        }
        if !tag_ids.contains(&link.tag_id) {
            return Err(AppError::Validation(format!(
                "Backup task-tag references missing tag {}",
                link.tag_id
            )));
        }
    }

    Ok(payload)
}

pub fn preview_backup_file_with_hash(path: &Path) -> AppResult<(BackupPreview, String)> {
    use sha2::{Digest, Sha256};
    let raw = std::fs::read_to_string(path)?;
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    let sha256 = format!("{:x}", hasher.finalize());
    let payload = parse_and_validate_backup(&raw)?;
    let reminder_count = payload
        .tasks
        .iter()
        .filter(|t| t.reminder_at.is_some() && !t.completed)
        .count();
    let preview = BackupPreview {
        import_token: String::new(),
        schema_version: payload.schema_version,
        exported_at: payload.exported_at,
        list_count: payload.lists.len(),
        task_count: payload.tasks.len(),
        reminder_count,
        has_preferences: payload.preferences.is_some(),
        background_image_count: payload
            .background_assets
            .as_ref()
            .map_or(0, |items| items.len()),
    };
    Ok((preview, sha256))
}

#[cfg(test)]
pub fn import_backup_from_str(
    db: &Database,
    raw: &str,
    mode: ImportMode,
    recovery_dir: Option<&Path>,
    app_version: &str,
) -> AppResult<ImportSummary> {
    import_backup_from_str_with_options(db, raw, mode, recovery_dir, app_version, false)
}

#[cfg(test)]
pub fn import_backup_from_str_with_options(
    db: &Database,
    raw: &str,
    mode: ImportMode,
    recovery_dir: Option<&Path>,
    app_version: &str,
    activate_reminders: bool,
) -> AppResult<ImportSummary> {
    import_backup_from_str_with_assets(
        db,
        None,
        raw,
        mode,
        recovery_dir,
        app_version,
        activate_reminders,
    )
}

pub fn import_backup_from_str_with_assets(
    db: &Database,
    bg_dir: Option<&Path>,
    raw: &str,
    mode: ImportMode,
    recovery_dir: Option<&Path>,
    app_version: &str,
    activate_reminders: bool,
) -> AppResult<ImportSummary> {
    let mut payload = parse_and_validate_backup(raw)?;
    let now = now_unix_millis()?;

    // Validate and stage/store portable background assets before mutating database tables.
    let mut asset_id_remap: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    if let Some(ref assets) = payload.background_assets {
        use base64::Engine;
        use sha2::{Digest, Sha256};
        let mut total_bytes = 0usize;
        let mut decoded_assets = Vec::with_capacity(assets.len());
        for a in assets {
            let valid_id = background_asset_service::validate_asset_id(&a.id)?;
            let _ = background_asset_service::extension_for_mime(&a.mime_type)?;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(&a.data_base64)
                .map_err(|err| {
                    AppError::Validation(format!("Invalid base64 image in backup: {err}"))
                })?;
            if bytes.len() as u64 > background_asset_service::MAX_INPUT_IMAGE_BYTES {
                return Err(AppError::Validation(
                    "Backup background image exceeds 15 MB limit.".into(),
                ));
            }
            total_bytes = total_bytes.saturating_add(bytes.len());
            if total_bytes > MAX_BACKUP_IMAGE_PAYLOAD_BYTES {
                return Err(AppError::Validation(
                    "Backup background images exceed 48 MB total limit.".into(),
                ));
            }
            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            let actual_sha = format!("{:x}", hasher.finalize());
            if actual_sha != a.sha256 {
                return Err(AppError::Validation(format!(
                    "Backup background image '{}' failed SHA-256 integrity verification.",
                    valid_id
                )));
            }
            let normalized = background_asset_service::validate_and_normalize_image_bytes(&bytes)?;
            decoded_assets.push((valid_id, normalized));
        }

        if let Some(dir) = bg_dir {
            for (orig_id, norm) in decoded_assets {
                let stored = background_asset_service::store_normalized_image(db, dir, norm)?;
                asset_id_remap.insert(orig_id, stored.asset.id);
            }
        }
    }

    if !asset_id_remap.is_empty() {
        if let Some(ref mut prefs) = payload.preferences {
            if let Some(ref mut bg) = prefs.background_config {
                if let Some(ref id) = bg.image_asset_id {
                    if let Some(mapped) = asset_id_remap.get(id) {
                        bg.image_asset_id = Some(mapped.clone());
                    }
                }
            }
        }
        for w in &mut payload.desktop_widgets {
            if let Some(ref mut bg) = w.background_config {
                if let Some(ref id) = bg.image_asset_id {
                    if let Some(mapped) = asset_id_remap.get(id) {
                        bg.image_asset_id = Some(mapped.clone());
                    }
                }
            }
        }
        if let Some(ref mut notes) = payload.sticky_notes {
            for n in notes {
                if let Some(ref mut bg) = n.background_config {
                    if let Some(ref id) = bg.image_asset_id {
                        if let Some(mapped) = asset_id_remap.get(id) {
                            bg.image_asset_id = Some(mapped.clone());
                        }
                    }
                }
            }
        }
        for p in &mut payload.appearance_presets {
            if let Some(ref id) = p.background_config.image_asset_id {
                if let Some(mapped) = asset_id_remap.get(id) {
                    p.background_config.image_asset_id = Some(mapped.clone());
                }
            }
        }
        for f in &mut payload.favorite_appearances {
            if let Some(ref id) = f.background_config.image_asset_id {
                if let Some(mapped) = asset_id_remap.get(id) {
                    f.background_config.image_asset_id = Some(mapped.clone());
                }
            }
        }
        for r in &mut payload.recent_appearances {
            if let Some(ref id) = r.background_config.image_asset_id {
                if let Some(mapped) = asset_id_remap.get(id) {
                    r.background_config.image_asset_id = Some(mapped.clone());
                }
            }
        }
        for ws in &mut payload.workspace_themes {
            if let Some(ref id) = ws.global_snapshot.background_config.image_asset_id {
                if let Some(mapped) = asset_id_remap.get(id) {
                    ws.global_snapshot.background_config.image_asset_id = Some(mapped.clone());
                }
            }
            for w in &mut ws.widget_snapshots {
                if let Some(ref mut bg) = w.background_config {
                    if let Some(ref id) = bg.image_asset_id {
                        if let Some(mapped) = asset_id_remap.get(id) {
                            bg.image_asset_id = Some(mapped.clone());
                        }
                    }
                }
            }
            for n in &mut ws.note_snapshots {
                if let Some(ref mut bg) = n.background_config {
                    if let Some(ref id) = bg.image_asset_id {
                        if let Some(mapped) = asset_id_remap.get(id) {
                            bg.image_asset_id = Some(mapped.clone());
                        }
                    }
                }
            }
        }
    }

    let recovery_backup_path = if mode == ImportMode::Replace {
        if let Some(dir) = recovery_dir {
            Some(create_recovery_snapshot(db, bg_dir, dir, app_version, now)?)
        } else {
            None
        }
    } else {
        None
    };

    let mut conn = db.lock()?;
    let tx = conn.transaction()?;

    let (lists_imported, tasks_imported) = match mode {
        ImportMode::Replace => {
            // Preserve existing attachments for legacy backups that omit taskAttachments,
            // because deleting tasks below would otherwise cascade-delete them.
            let legacy_preserved_attachments = if payload.task_attachments.is_none() {
                attachment_service::list_all_attachments_conn(&tx)?
            } else {
                Vec::new()
            };
            // Strictly validate modern backup attachments before deleting any rows.
            let validated_attachments = if let Some(ref items) = payload.task_attachments {
                let mut seen_ids = HashSet::new();
                let mut out = Vec::with_capacity(items.len());
                for a in items {
                    if a.id.trim().is_empty() || !seen_ids.insert(a.id.clone()) {
                        return Err(AppError::Validation(format!(
                            "Backup contains empty or duplicate attachment ID '{}'.",
                            a.id
                        )));
                    }
                    let target = attachment_service::validate_target(a.kind, &a.target)?;
                    let title = attachment_service::validate_attachment_title(&a.title)?;
                    out.push((a, title, target));
                }
                Some(out)
            } else {
                None
            };
            tx.execute("DELETE FROM task_tags", [])?;
            tx.execute("DELETE FROM tags", [])?;
            tx.execute("DELETE FROM tasks", [])?;
            tx.execute("DELETE FROM lists", [])?;

            for (idx, list) in payload.lists.iter().enumerate() {
                tx.execute(
                    "INSERT INTO lists (id, name, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![list.id, list.name, idx as i64, list.created_at, now],
                )?;
            }

            for task in &payload.tasks {
                let completed_int: i64 = if task.completed { 1 } else { 0 };
                let reminder_at = if activate_reminders {
                    task.reminder_at
                } else {
                    None
                };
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
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, ?9, ?10, ?11, ?12)
                    ",
                    params![
                        task.id,
                        task.list_id,
                        task.title,
                        completed_int,
                        task.priority.as_str(),
                        task.due_date,
                        reminder_at,
                        recurrence_json,
                        task.recurrence_series_id,
                        task.position,
                        task.created_at,
                        now
                    ],
                )?;
            }

            for subtask in &payload.subtasks {
                tx.execute(
                    "
                    INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                    ",
                    params![
                        subtask.id,
                        subtask.task_id,
                        subtask.title,
                        if subtask.completed { 1_i64 } else { 0_i64 },
                        subtask.position.max(0),
                        subtask.created_at,
                        now,
                        subtask.completed_at
                    ],
                )?;
            }

            for tag in &payload.tags {
                tx.execute(
                    "INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        tag.id,
                        tag.name,
                        tag.name.to_lowercase(),
                        tag.color.as_str(),
                        tag.created_at,
                        now
                    ],
                )?;
            }

            for link in &payload.task_tags {
                tx.execute(
                    "INSERT OR IGNORE INTO task_tags (task_id, tag_id, created_at) VALUES (?1, ?2, ?3)",
                    params![link.task_id, link.tag_id, now],
                )?;
            }

            let valid_task_ids: HashSet<&str> =
                payload.tasks.iter().map(|t| t.id.as_str()).collect();
            let mut imported_active_session = false;
            for fs in &payload.focus_sessions {
                let task_id = fs
                    .task_id
                    .as_deref()
                    .filter(|tid| valid_task_ids.contains(tid));
                let status = match fs.status {
                    crate::models::focus::FocusSessionStatus::Running
                    | crate::models::focus::FocusSessionStatus::Paused => {
                        if imported_active_session {
                            "cancelled"
                        } else {
                            imported_active_session = true;
                            "paused"
                        }
                    }
                    other => other.as_str(),
                };
                tx.execute(
                    "
                    INSERT OR IGNORE INTO focus_sessions (
                        id, task_id, task_title_snapshot, session_type,
                        planned_duration_ms, actual_focused_ms, paused_duration_ms,
                        cycle_position, status, started_at, ended_at, last_state_change_at, updated_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    ",
                    params![
                        fs.id,
                        task_id,
                        fs.task_title_snapshot,
                        fs.session_type.as_str(),
                        fs.planned_duration_ms,
                        fs.actual_focused_ms,
                        fs.paused_duration_ms,
                        fs.cycle_position,
                        status,
                        fs.started_at,
                        fs.ended_at,
                        fs.last_state_change_at,
                        now
                    ],
                )?;
            }

            let mut imported_active_entry = false;
            for te in &payload.time_entries {
                let task_id = te
                    .task_id
                    .as_deref()
                    .filter(|tid| valid_task_ids.contains(tid));
                let status = match te.status {
                    crate::models::time_tracking::TimeEntryStatus::Running
                    | crate::models::time_tracking::TimeEntryStatus::Paused => {
                        if imported_active_entry {
                            "completed"
                        } else {
                            imported_active_entry = true;
                            "paused"
                        }
                    }
                    other => other.as_str(),
                };
                tx.execute(
                    "
                    INSERT OR IGNORE INTO time_entries (
                        id, task_id, task_title_snapshot, source, started_at, ended_at,
                        duration_ms, paused_duration_ms, status, notes, last_state_change_at,
                        created_at, updated_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    ",
                    params![
                        te.id,
                        task_id,
                        te.task_title_snapshot,
                        te.source.as_str(),
                        te.started_at,
                        te.ended_at,
                        te.duration_ms.max(0),
                        te.paused_duration_ms.max(0),
                        status,
                        te.notes,
                        te.last_state_change_at,
                        te.created_at,
                        now
                    ],
                )?;
            }

            for ce in &payload.task_completion_events {
                let task_id = ce
                    .task_id
                    .as_deref()
                    .filter(|tid| valid_task_ids.contains(tid));
                let source = if ce.source == "auto" {
                    "auto"
                } else {
                    "manual"
                };
                tx.execute(
                    "
                    INSERT OR IGNORE INTO task_completion_events (
                        id, task_id, task_title_snapshot, list_id, list_name_snapshot,
                        recurrence_series_id, source, completed_at, created_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                    ",
                    params![
                        ce.id,
                        task_id,
                        ce.task_title_snapshot,
                        ce.list_id,
                        ce.list_name_snapshot,
                        ce.recurrence_series_id,
                        source,
                        ce.completed_at,
                        ce.created_at
                    ],
                )?;
            }

            if !payload.desktop_widgets.is_empty() {
                tx.execute("DELETE FROM desktop_widgets", [])?;
                let valid_list_ids: HashSet<&str> =
                    payload.lists.iter().map(|l| l.id.as_str()).collect();
                let fallback_list_id = payload.lists.first().map(|l| l.id.as_str());
                let mut seen_labels = HashSet::new();
                for (idx, w) in payload.desktop_widgets.iter().enumerate() {
                    if !seen_labels.insert(w.window_label.clone()) {
                        continue;
                    }
                    let resolved_list = w
                        .list_id
                        .as_deref()
                        .filter(|lid| valid_list_ids.contains(lid))
                        .or(fallback_list_id);
                    let bg_json = w.background_config.as_ref().and_then(|c| {
                        crate::models::background::serialize_background_config(c).ok()
                    });
                    tx.execute(
                        "
                        INSERT OR IGNORE INTO desktop_widgets (
                            id, window_label, name, list_id, pos_x, pos_y,
                            logical_width, logical_height, always_on_top, window_mode, click_through, visible,
                            restore_on_startup, theme_override, accent_override, opacity_override,
                            background_config_json, show_completed, sort_order, created_at, updated_at
                        )
                        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)
                        ",
                        params![
                            w.id,
                            w.window_label,
                            w.name,
                            resolved_list,
                            w.pos_x,
                            w.pos_y,
                            i64::from(w.logical_width.max(280)),
                            i64::from(w.logical_height.max(340)),
                            if w.window_mode.is_always_on_top() { 1_i64 } else { 0_i64 },
                            w.window_mode.as_str(),
                            0_i64, // Imported backups always start interactive to prevent silent lockouts.
                            if w.visible { 1_i64 } else { 0_i64 },
                            if w.restore_on_startup { 1_i64 } else { 0_i64 },
                            w.theme_override,
                            w.accent_override,
                            w.opacity_override.map(|v| v.clamp(0.45, 1.0)),
                            bg_json,
                            if w.show_completed { 1_i64 } else { 0_i64 },
                            idx as i64,
                            w.created_at,
                            now
                        ],
                    )?;
                }
            }

            if let Some(ref notes) = payload.sticky_notes {
                // Modern backup (including explicit empty []): validate every note before deleting rows.
                let mut seen_ids = HashSet::new();
                let mut seen_note_labels = HashSet::new();
                let mut validated_notes = Vec::with_capacity(notes.len());
                for n in notes {
                    if n.id.trim().is_empty() || !seen_ids.insert(n.id.clone()) {
                        return Err(AppError::Validation(format!(
                            "Backup contains empty or duplicate note ID '{}'.",
                            n.id
                        )));
                    }
                    let valid_label = note_service::validate_window_label(&n.window_label)?;
                    if !seen_note_labels.insert(valid_label.clone()) {
                        return Err(AppError::Validation(format!(
                            "Backup contains duplicate note window label '{}'.",
                            valid_label
                        )));
                    }
                    let color = note_service::validate_color_preset(&n.color_preset)?;
                    let font = note_service::validate_font_size(&n.font_size)?;
                    let content_json = note_service::validate_content_json(&n.content_json)?;
                    let content_text =
                        note_service::extract_plain_text_from_validated_json(&content_json)?;
                    validated_notes.push((n, valid_label, color, font, content_json, content_text));
                }

                tx.execute("DELETE FROM sticky_notes", [])?;
                for (n, valid_label, color, font, content_json, content_text) in validated_notes {
                    let bg_json = n.background_config.as_ref().and_then(|c| {
                        crate::models::background::serialize_background_config(c).ok()
                    });
                    tx.execute(
                        "
                        INSERT INTO sticky_notes (
                            id, window_label, title, content_json, content_text,
                            content_format_version, color_preset, theme_override, font_size, opacity,
                            always_on_top, window_mode, click_through, pos_x, pos_y, logical_width, logical_height,
                            visible, restore_on_startup, archived, deleted_at, revision,
                            created_at, updated_at, background_config_json
                        )
                        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25)
                        ",
                        params![
                            n.id,
                            valid_label,
                            n.title,
                            content_json,
                            content_text,
                            n.content_format_version,
                            color,
                            n.theme_override,
                            font,
                            n.opacity.clamp(0.5, 1.0),
                            if n.window_mode.is_always_on_top() { 1_i64 } else { 0_i64 },
                            n.window_mode.as_str(),
                            0_i64, // Imported backups always start interactive to prevent silent lockouts.
                            n.pos_x,
                            n.pos_y,
                            i64::from(n.logical_width.max(220)),
                            i64::from(n.logical_height.max(200)),
                            if n.visible { 1_i64 } else { 0_i64 },
                            if n.restore_on_startup { 1_i64 } else { 0_i64 },
                            if n.archived { 1_i64 } else { 0_i64 },
                            n.deleted_at,
                            n.revision.max(1),
                            n.created_at,
                            n.updated_at,
                            bg_json
                        ],
                    )?;
                }
            }

            let valid_task_ids: HashSet<&str> =
                payload.tasks.iter().map(|t| t.id.as_str()).collect();
            if let Some(items) = validated_attachments {
                tx.execute("DELETE FROM task_attachments", [])?;
                for (a, title, target) in items {
                    if !valid_task_ids.contains(a.task_id.as_str()) {
                        continue;
                    }
                    tx.execute(
                        "INSERT INTO task_attachments (id, task_id, kind, title, target, position, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                        params![
                            a.id,
                            a.task_id,
                            a.kind.as_str(),
                            title,
                            target,
                            a.position.max(0),
                            a.created_at,
                            a.updated_at
                        ],
                    )?;
                }
            } else {
                for a in legacy_preserved_attachments {
                    if !valid_task_ids.contains(a.task_id.as_str()) {
                        continue;
                    }
                    tx.execute(
                        "INSERT OR IGNORE INTO task_attachments (id, task_id, kind, title, target, position, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                        params![
                            a.id,
                            a.task_id,
                            a.kind.as_str(),
                            a.title,
                            a.target,
                            a.position.max(0),
                            a.created_at,
                            a.updated_at
                        ],
                    )?;
                }
            }

            let accent_str = |a: &crate::models::preferences::AccentColor| match a {
                crate::models::preferences::AccentColor::Sage => "sage",
                crate::models::preferences::AccentColor::Sky => "sky",
                crate::models::preferences::AccentColor::Sand => "sand",
                crate::models::preferences::AccentColor::Slate => "slate",
            };
            let theme_str = |t: &crate::models::preferences::ThemeMode| match t {
                crate::models::preferences::ThemeMode::Light => "light",
                crate::models::preferences::ThemeMode::Dark => "dark",
                crate::models::preferences::ThemeMode::System => "system",
            };

            tx.execute("DELETE FROM appearance_presets", [])?;
            for p in &payload.appearance_presets {
                let bg_json = serde_json::to_string(&p.background_config)?;
                tx.execute(
                    "INSERT INTO appearance_presets (id, name, description, author, source, theme, accent_color, custom_accent_hex, opacity, background_config_json, is_favorite, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![p.id, p.name, p.description, p.author, p.source, theme_str(&p.theme), accent_str(&p.accent_color), p.custom_accent_hex, p.opacity, bg_json, i64::from(p.is_favorite), p.created_at, p.updated_at],
                )?;
            }

            tx.execute("DELETE FROM favorite_appearances", [])?;
            for f in &payload.favorite_appearances {
                let bg_json = serde_json::to_string(&f.background_config)?;
                tx.execute(
                    "INSERT OR IGNORE INTO favorite_appearances (id, label, fingerprint, preset_id, theme, accent_color, custom_accent_hex, opacity, background_config_json, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                    params![f.id, f.label, f.fingerprint, f.preset_id, theme_str(&f.theme), accent_str(&f.accent_color), f.custom_accent_hex, f.opacity, bg_json, f.created_at],
                )?;
            }

            tx.execute("DELETE FROM recent_appearances", [])?;
            for r in &payload.recent_appearances {
                let bg_json = serde_json::to_string(&r.background_config)?;
                tx.execute(
                    "INSERT OR IGNORE INTO recent_appearances (id, label, fingerprint, theme, accent_color, custom_accent_hex, opacity, background_config_json, applied_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![r.id, r.label, r.fingerprint, theme_str(&r.theme), accent_str(&r.accent_color), r.custom_accent_hex, r.opacity, bg_json, r.applied_at],
                )?;
            }

            tx.execute("DELETE FROM workspace_themes WHERE is_starter = 0", [])?;
            for ws in &payload.workspace_themes {
                if ws.is_starter {
                    continue;
                }
                let g_json = serde_json::to_string(&ws.global_snapshot)?;
                let w_json = serde_json::to_string(&ws.widget_snapshots)?;
                let n_json = serde_json::to_string(&ws.note_snapshots)?;
                tx.execute(
                    "INSERT OR REPLACE INTO workspace_themes (id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8)",
                    params![ws.id, ws.name, ws.description, g_json, w_json, n_json, ws.created_at, ws.updated_at],
                )?;
            }

            (payload.lists.len(), payload.tasks.len())
        }
        ImportMode::Merge => {
            let mut inserted_lists = 0usize;
            for list in &payload.lists {
                let exists: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM lists WHERE id = ?1)",
                    [&list.id],
                    |row| row.get(0),
                )?;
                if !exists {
                    let next_pos: i64 = tx.query_row(
                        "SELECT COALESCE(MAX(position), -1) + 1 FROM lists",
                        [],
                        |row| row.get(0),
                    )?;
                    tx.execute(
                        "INSERT INTO lists (id, name, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![list.id, list.name, next_pos, list.created_at, now],
                    )?;
                    inserted_lists += 1;
                }
            }

            let mut inserted_tasks = 0usize;
            for task in &payload.tasks {
                let exists: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
                    [&task.id],
                    |row| row.get(0),
                )?;
                if !exists {
                    let next_pos: i64 = tx.query_row(
                        "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE list_id = ?1",
                        [&task.list_id],
                        |row| row.get(0),
                    )?;
                    let completed_int: i64 = if task.completed { 1 } else { 0 };
                    let reminder_at = if activate_reminders {
                        task.reminder_at
                    } else {
                        None
                    };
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
                        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, ?9, ?10, ?11, ?12)
                        ",
                        params![
                            task.id,
                            task.list_id,
                            task.title,
                            completed_int,
                            task.priority.as_str(),
                            task.due_date,
                            reminder_at,
                            recurrence_json,
                            task.recurrence_series_id,
                            next_pos,
                            task.created_at,
                            now
                        ],
                    )?;
                    inserted_tasks += 1;
                }
            }

            for subtask in &payload.subtasks {
                let parent_exists: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
                    [&subtask.task_id],
                    |row| row.get(0),
                )?;
                if !parent_exists {
                    continue;
                }
                let exists: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM subtasks WHERE id = ?1)",
                    [&subtask.id],
                    |row| row.get(0),
                )?;
                if !exists {
                    let next_pos: i64 = tx.query_row(
                        "SELECT COALESCE(MAX(position), -1) + 1 FROM subtasks WHERE task_id = ?1",
                        [&subtask.task_id],
                        |row| row.get(0),
                    )?;
                    tx.execute(
                        "
                        INSERT INTO subtasks (id, task_id, title, completed, position, created_at, updated_at, completed_at)
                        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                        ",
                        params![
                            subtask.id,
                            subtask.task_id,
                            subtask.title,
                            if subtask.completed { 1_i64 } else { 0_i64 },
                            next_pos,
                            subtask.created_at,
                            now,
                            subtask.completed_at
                        ],
                    )?;
                }
            }

            let mut tag_id_remap: HashMap<String, String> = HashMap::new();
            for tag in &payload.tags {
                let norm = tag.name.to_lowercase();
                let existing_id: Option<String> = tx
                    .query_row(
                        "SELECT id FROM tags WHERE normalized_name = ?1",
                        [&norm],
                        |row| row.get(0),
                    )
                    .ok();
                if let Some(eid) = existing_id {
                    tag_id_remap.insert(tag.id.clone(), eid);
                } else {
                    tx.execute(
                        "INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        params![
                            tag.id,
                            tag.name,
                            norm,
                            tag.color.as_str(),
                            tag.created_at,
                            now
                        ],
                    )?;
                    tag_id_remap.insert(tag.id.clone(), tag.id.clone());
                }
            }

            for link in &payload.task_tags {
                let resolved_tag_id = tag_id_remap
                    .get(&link.tag_id)
                    .cloned()
                    .unwrap_or_else(|| link.tag_id.clone());
                tx.execute(
                    "
                    INSERT OR IGNORE INTO task_tags (task_id, tag_id, created_at)
                    SELECT ?1, ?2, ?3
                    WHERE EXISTS(SELECT 1 FROM tasks WHERE id = ?1)
                      AND EXISTS(SELECT 1 FROM tags WHERE id = ?2)
                    ",
                    params![link.task_id, resolved_tag_id, now],
                )?;
            }

            // Merge sticky notes non-destructively: NEVER delete existing notes.
            for n in payload.sticky_notes.as_deref().unwrap_or(&[]) {
                let valid_label = note_service::validate_window_label(&n.window_label)?;
                let color = note_service::validate_color_preset(&n.color_preset)?;
                let font = note_service::validate_font_size(&n.font_size)?;
                let content_json = note_service::validate_content_json(&n.content_json)?;
                let content_text =
                    note_service::extract_plain_text_from_validated_json(&content_json)?;

                let existing: Option<(String, String, String, i64, Option<i64>)> = tx
                    .query_row(
                        "SELECT title, content_json, color_preset, archived, deleted_at FROM sticky_notes WHERE id = ?1",
                        [&n.id],
                        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                    )
                    .optional()?;

                let archived_i64 = if n.archived { 1_i64 } else { 0_i64 };
                let (insert_id, insert_label, insert_title) = if let Some((
                    ex_title,
                    ex_json,
                    ex_color,
                    ex_archived,
                    ex_deleted,
                )) = existing
                {
                    if ex_title == n.title
                        && ex_json == content_json
                        && ex_color == color
                        && ex_archived == archived_i64
                        && ex_deleted == n.deleted_at
                    {
                        // Identical record: skip to avoid duplicates on repeated imports.
                        continue;
                    }
                    // Also skip only if a previous conflicting import saved the exact same title AND content.
                    let imported_title = if n.title.trim().is_empty() {
                        "Imported note".to_string()
                    } else {
                        format!("{} (Imported)", n.title.trim())
                    };
                    let already_imported: bool = tx.query_row(
                        "SELECT EXISTS(
                            SELECT 1 FROM sticky_notes
                            WHERE (title = ?1 OR title = ?2)
                              AND content_json = ?3
                              AND color_preset = ?4
                              AND archived = ?5
                              AND deleted_at IS ?6
                        )",
                        params![
                            n.title,
                            imported_title,
                            content_json,
                            color,
                            archived_i64,
                            n.deleted_at
                        ],
                        |row| row.get(0),
                    )?;
                    if already_imported {
                        continue;
                    }
                    // Conflicting content for same ID: preserve both with a fresh UUID and window label.
                    let new_id = uuid::Uuid::new_v4().to_string();
                    let new_label = format!("note-{new_id}");
                    (new_id, new_label, imported_title)
                } else {
                    let label_taken: bool = tx.query_row(
                        "SELECT EXISTS(SELECT 1 FROM sticky_notes WHERE window_label = ?1)",
                        [&valid_label],
                        |row| row.get(0),
                    )?;
                    let safe_label = if label_taken {
                        format!("note-{}", uuid::Uuid::new_v4())
                    } else {
                        valid_label
                    };
                    (n.id.clone(), safe_label, n.title.clone())
                };

                let bg_json = n
                    .background_config
                    .as_ref()
                    .and_then(|c| crate::models::background::serialize_background_config(c).ok());
                tx.execute(
                    "
                    INSERT INTO sticky_notes (
                        id, window_label, title, content_json, content_text,
                        content_format_version, color_preset, theme_override, font_size, opacity,
                        always_on_top, window_mode, click_through, pos_x, pos_y, logical_width, logical_height,
                        visible, restore_on_startup, archived, deleted_at, revision,
                        created_at, updated_at, background_config_json
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25)
                    ",
                    params![
                        insert_id,
                        insert_label,
                        insert_title,
                        content_json,
                        content_text,
                        n.content_format_version,
                        color,
                        n.theme_override,
                        font,
                        n.opacity.clamp(0.5, 1.0),
                        if n.window_mode.is_always_on_top() { 1_i64 } else { 0_i64 },
                        n.window_mode.as_str(),
                        0_i64, // Imported backups always start interactive to prevent silent lockouts.
                        n.pos_x,
                        n.pos_y,
                        i64::from(n.logical_width.max(220)),
                        i64::from(n.logical_height.max(200)),
                        if n.visible { 1_i64 } else { 0_i64 },
                        if n.restore_on_startup { 1_i64 } else { 0_i64 },
                        if n.archived { 1_i64 } else { 0_i64 },
                        n.deleted_at,
                        n.revision.max(1),
                        n.created_at,
                        n.updated_at,
                        bg_json
                    ],
                )?;
            }

            let accent_str = |a: &crate::models::preferences::AccentColor| match a {
                crate::models::preferences::AccentColor::Sage => "sage",
                crate::models::preferences::AccentColor::Sky => "sky",
                crate::models::preferences::AccentColor::Sand => "sand",
                crate::models::preferences::AccentColor::Slate => "slate",
            };
            let theme_str = |t: &crate::models::preferences::ThemeMode| match t {
                crate::models::preferences::ThemeMode::Light => "light",
                crate::models::preferences::ThemeMode::Dark => "dark",
                crate::models::preferences::ThemeMode::System => "system",
            };
            for p in &payload.appearance_presets {
                let bg_json = serde_json::to_string(&p.background_config)?;
                tx.execute(
                    "INSERT OR IGNORE INTO appearance_presets (id, name, description, author, source, theme, accent_color, custom_accent_hex, opacity, background_config_json, is_favorite, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![p.id, p.name, p.description, p.author, p.source, theme_str(&p.theme), accent_str(&p.accent_color), p.custom_accent_hex, p.opacity, bg_json, i64::from(p.is_favorite), p.created_at, p.updated_at],
                )?;
            }
            for f in &payload.favorite_appearances {
                let bg_json = serde_json::to_string(&f.background_config)?;
                tx.execute(
                    "INSERT OR IGNORE INTO favorite_appearances (id, label, fingerprint, preset_id, theme, accent_color, custom_accent_hex, opacity, background_config_json, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                    params![f.id, f.label, f.fingerprint, f.preset_id, theme_str(&f.theme), accent_str(&f.accent_color), f.custom_accent_hex, f.opacity, bg_json, f.created_at],
                )?;
            }
            for ws in &payload.workspace_themes {
                if ws.is_starter {
                    continue;
                }
                let g_json = serde_json::to_string(&ws.global_snapshot)?;
                let w_json = serde_json::to_string(&ws.widget_snapshots)?;
                let n_json = serde_json::to_string(&ws.note_snapshots)?;
                tx.execute(
                    "INSERT OR IGNORE INTO workspace_themes (id, name, description, is_starter, global_snapshot_json, widget_snapshots_json, note_snapshots_json, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8)",
                    params![ws.id, ws.name, ws.description, g_json, w_json, n_json, ws.created_at, ws.updated_at],
                )?;
            }

            for a in payload.task_attachments.as_deref().unwrap_or(&[]) {
                let task_exists: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)",
                    [&a.task_id],
                    |row| row.get(0),
                )?;
                if !task_exists {
                    continue;
                }
                let target = attachment_service::validate_target(a.kind, &a.target)?;
                let title = attachment_service::validate_attachment_title(&a.title)?;
                let dup: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM task_attachments WHERE task_id = ?1 AND kind = ?2 AND target = ?3)",
                    params![a.task_id, a.kind.as_str(), target],
                    |row| row.get(0),
                )?;
                if dup {
                    continue;
                }
                let next_pos: i64 = tx.query_row(
                    "SELECT COALESCE(MAX(position), -1) + 1 FROM task_attachments WHERE task_id = ?1",
                    [&a.task_id],
                    |row| row.get(0),
                )?;
                tx.execute(
                    "INSERT INTO task_attachments (id, task_id, kind, title, target, position, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        a.task_id,
                        a.kind.as_str(),
                        title,
                        target,
                        next_pos,
                        a.created_at,
                        a.updated_at
                    ],
                )?;
            }

            (inserted_lists, inserted_tasks)
        }
    };

    crate::services::onboarding_service::ensure_backup_restore_onboarding_state_conn(&tx)?;
    tx.commit()?;
    drop(conn);

    // Apply only non-OS-invasive appearance/task preferences on Replace.
    if mode == ImportMode::Replace {
        if let Some(imported_prefs) = payload.preferences {
            let selected_list_id = payload.lists[0].id.clone();
            let _ = preferences_service::update_preferences(
                db,
                UpdatePreferencesInput {
                    theme: Some(imported_prefs.theme),
                    accent_color: Some(imported_prefs.accent_color),
                    opacity: Some(imported_prefs.opacity),
                    show_completed: Some(imported_prefs.show_completed),
                    move_completed_to_bottom: Some(imported_prefs.move_completed_to_bottom),
                    sort_by_priority: Some(imported_prefs.sort_by_priority),
                    selected_list_id: Some(selected_list_id),
                    ..Default::default()
                },
            )?;
        }
    }

    Ok(ImportSummary {
        mode: match mode {
            ImportMode::Merge => "merge".into(),
            ImportMode::Replace => "replace".into(),
        },
        lists_imported,
        tasks_imported,
        recovery_backup_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::list::CreateListInput;
    use crate::models::task::CreateTaskInput;

    #[test]
    fn exports_json_and_markdown_and_roundtrips_replace_and_merge() {
        let db = Database::open_in_memory().expect("db");
        let work = list_service::create_list(
            &db,
            CreateListInput {
                name: "Work".into(),
            },
        )
        .expect("create work");
        task_service::create_task(
            &db,
            CreateTaskInput {
                list_id: Some(work.id.clone()),
                title: "Ship backup".into(),
                priority: Some(TaskPriority::High),
                due_date: Some("2026-12-25".into()),
                ..Default::default()
            },
        )
        .expect("create task");

        let json = export_json(&db, "0.1.0").expect("export json");
        let md = export_markdown(&db).expect("export md");
        assert!(md.contains("## Work"));
        assert!(md.contains("- [ ] Ship backup [High] (due 2026-12-25)"));

        // Merge into a fresh DB
        let db2 = Database::open_in_memory().expect("db2");
        let summary = import_backup_from_str(&db2, &json, ImportMode::Merge, None, "0.1.0")
            .expect("merge import");
        assert_eq!(summary.lists_imported, 1);
        assert_eq!(summary.tasks_imported, 1);

        // Replace into a temp-backed DB with recovery file
        let temp_dir = std::env::temp_dir().join("dewdrop-backup-test");
        let _ = std::fs::remove_dir_all(&temp_dir);
        let replace_summary =
            import_backup_from_str(&db2, &json, ImportMode::Replace, Some(&temp_dir), "0.1.0")
                .expect("replace import");
        assert!(replace_summary.recovery_backup_path.is_some());
        let recovery_path = replace_summary.recovery_backup_path.expect("path");
        assert!(Path::new(&recovery_path).exists());
        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn rejects_malformed_or_unsupported_backup_and_preserves_existing_data() {
        let db = Database::open_in_memory().expect("db");
        task_service::create_task(
            &db,
            CreateTaskInput {
                list_id: None,
                title: "Existing safe task".into(),
                priority: None,
                due_date: None,
                ..Default::default()
            },
        )
        .expect("existing");

        let bad_json = import_backup_from_str(&db, "{broken", ImportMode::Replace, None, "0.1.0")
            .expect_err("bad json");
        assert!(matches!(bad_json, AppError::Validation(_)));

        let wrong_ver = import_backup_from_str(
            &db,
            r#"{"schemaVersion":99,"exportedAt":1,"appVersion":"0.1.0","lists":[{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],"tasks":[]}"#,
            ImportMode::Replace,
            None,
            "0.1.0",
        )
        .expect_err("wrong version");
        assert!(matches!(wrong_ver, AppError::Validation(_)));

        let tasks = task_service::list_tasks(&db).expect("tasks intact");
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].title, "Existing safe task");
    }

    #[test]
    fn does_not_enable_os_autostart_from_imported_preferences() {
        let db = Database::open_in_memory().expect("db");
        let backup = r#"{
            "schemaVersion": 1,
            "exportedAt": 1,
            "appVersion": "0.1.0",
            "lists": [{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],
            "tasks": [],
            "preferences": {
                "theme": "dark",
                "accentColor": "sky",
                "opacity": 0.75,
                "alwaysOnTop": true,
                "launchAtStartup": true,
                "globalShortcutEnabled": false,
                "globalShortcut": "Ctrl+Alt+Z"
            }
        }"#;

        import_backup_from_str(&db, backup, ImportMode::Replace, None, "0.1.0").expect("import");
        let prefs = preferences_service::get_preferences(&db).expect("prefs");
        assert_eq!(prefs.theme, crate::models::preferences::ThemeMode::Dark);
        assert!(!prefs.launch_at_startup);
        assert!(prefs.global_shortcut_enabled);
        assert_eq!(prefs.global_shortcut, "Ctrl+Shift+Space");
    }

    #[test]
    fn imports_phase5_backup_and_gates_reminders_on_explicit_opt_in() {
        let db = Database::open_in_memory().expect("db");
        let phase5_backup = r#"{
            "schemaVersion": 1,
            "exportedAt": 1,
            "appVersion": "0.1.0",
            "lists": [{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],
            "tasks": [
                {"id":"p5","listId":"default","title":"Legacy Phase 5","completed":false,"priority":"high","dueDate":"2026-12-25","position":0,"createdAt":1,"updatedAt":1},
                {"id":"p6","listId":"default","title":"With reminder","completed":false,"priority":"none","dueDate":null,"reminderAt":9999999,"position":1,"createdAt":1,"updatedAt":1}
            ]
        }"#;

        import_backup_from_str(&db, phase5_backup, ImportMode::Replace, None, "0.1.0")
            .expect("default import");
        let tasks = task_service::list_tasks(&db).expect("tasks");
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].title, "Legacy Phase 5");
        assert_eq!(tasks[1].reminder_at, None);

        import_backup_from_str_with_options(
            &db,
            phase5_backup,
            ImportMode::Replace,
            None,
            "0.1.0",
            true,
        )
        .expect("opt-in reminder import");
        let tasks_opt_in = task_service::list_tasks(&db).expect("tasks opt-in");
        assert_eq!(tasks_opt_in[1].reminder_at, Some(9999999));
    }

    #[test]
    fn roundtrips_large_backup_without_truncating_history_and_checks_integrity() {
        let db = Database::open_in_memory().expect("db");
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Large history task".into(),
                priority: Some(TaskPriority::Medium),
                ..Default::default()
            },
        )
        .expect("task");
        let tag = tag_service::create_tag(
            &db,
            crate::models::tag::CreateTagInput {
                name: "DeepWork".into(),
                color: None,
            },
        )
        .expect("tag");
        tag_service::set_task_tags(
            &db,
            crate::models::tag::SetTaskTagsInput {
                task_id: task.id.clone(),
                tag_ids: vec![tag.id.clone()],
            },
        )
        .expect("link tag");

        let base = 1_735_689_600_000_i64;
        {
            let mut conn = db.lock().expect("lock");
            let tx = conn.transaction().expect("tx");
            // 6,000 focus sessions (> old 5,000 limit)
            for i in 0..6_000_i64 {
                let ts = base + i * 1_000;
                tx.execute(
                    "INSERT INTO focus_sessions VALUES (?1, ?2, 'Large history task', 'focus', 1500000, 1500000, 0, 1, 'completed', ?3, ?4, ?4, ?4)",
                    params![format!("bfs-{i:05}"), task.id, ts, ts + 1_500_000],
                )
                .expect("fs");
            }
            // 12,000 time entries (> old 5,000 limit)
            for i in 0..12_000_i64 {
                let ts = base + i * 1_000;
                tx.execute(
                    "INSERT INTO time_entries VALUES (?1, ?2, 'Large history task', 'stopwatch', ?3, ?4, 60000, 0, 'completed', NULL, ?4, ?3, ?4)",
                    params![format!("bte-{i:05}"), task.id, ts, ts + 60_000],
                )
                .expect("te");
            }
            // 15,000 completion events (> old 10,000 limit)
            for i in 0..15_000_i64 {
                let ts = base + i * 1_000;
                tx.execute(
                    "INSERT INTO task_completion_events VALUES (?1, ?2, 'Large history task', 'default', 'Today', NULL, 'manual', ?3, ?3)",
                    params![format!("bce-{i:05}"), task.id, ts],
                )
                .expect("ce");
            }
            tx.commit().expect("commit");
        }

        let json = export_json(&db, "0.3.0").expect("export");
        let db2 = Database::open_in_memory().expect("db2");
        import_backup_from_str(&db2, &json, ImportMode::Replace, None, "0.3.0").expect("restore");

        let conn2 = db2.lock().expect("lock2");
        let fs_count: i64 = conn2
            .query_row("SELECT COUNT(*) FROM focus_sessions", [], |r| r.get(0))
            .unwrap();
        let fs_sum: i64 = conn2
            .query_row(
                "SELECT COALESCE(SUM(actual_focused_ms), 0) FROM focus_sessions",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let te_count: i64 = conn2
            .query_row("SELECT COUNT(*) FROM time_entries", [], |r| r.get(0))
            .unwrap();
        let te_sum: i64 = conn2
            .query_row(
                "SELECT COALESCE(SUM(duration_ms), 0) FROM time_entries",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let ce_count: i64 = conn2
            .query_row("SELECT COUNT(*) FROM task_completion_events", [], |r| {
                r.get(0)
            })
            .unwrap();
        let integrity: String = conn2
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .unwrap();
        let fk_violations: i64 = conn2
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| {
                r.get(0)
            })
            .unwrap();

        assert_eq!(fs_count, 6_000);
        assert_eq!(fs_sum, 6_000 * 1_500_000);
        assert_eq!(te_count, 12_000);
        assert_eq!(te_sum, 12_000 * 60_000);
        assert_eq!(ce_count, 15_000);
        assert_eq!(integrity, "ok");
        assert_eq!(fk_violations, 0);
    }

    #[test]
    fn merge_preserves_existing_notes_skips_duplicates_and_keeps_both_on_conflict() {
        let db = Database::open_in_memory().unwrap();
        let a = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Note A".into()),
                content_json: Some(r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Alpha"}]}]}"#.into()),
                ..Default::default()
            },
        )
        .unwrap();
        let b = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Note B".into()),
                content_json: Some(r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Beta"}]}]}"#.into()),
                ..Default::default()
            },
        )
        .unwrap();

        let src = Database::open_in_memory().unwrap();
        let mut c = note_service::create_note(
            &src,
            crate::models::note::CreateNoteInput {
                title: Some("Note C".into()),
                content_json: Some(r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Gamma"}]}]}"#.into()),
                ..Default::default()
            },
        )
        .unwrap();
        let json_c = export_json(&src, "0.3.0").unwrap();

        // First merge adds C while preserving A and B.
        import_backup_from_str(&db, &json_c, ImportMode::Merge, None, "0.3.0").unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            3
        );

        // Second identical merge skips duplicate C.
        import_backup_from_str(&db, &json_c, ImportMode::Merge, None, "0.3.0").unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            3
        );

        // Conflicting ID (same id as C, different content) keeps both versions.
        c.content_json = r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Gamma Modified"}]}]}"#.into();
        let mut conflict_payload = build_backup_payload(&src, "0.3.0").unwrap();
        conflict_payload.sticky_notes = Some(vec![c]);
        let conflict_json = serde_json::to_string(&conflict_payload).unwrap();
        import_backup_from_str(&db, &conflict_json, ImportMode::Merge, None, "0.3.0").unwrap();
        let all = note_service::list_all_notes_conn(&db.lock().unwrap()).unwrap();
        assert_eq!(all.len(), 4);
        assert!(all.iter().any(|n| n.id == a.id));
        assert!(all.iter().any(|n| n.id == b.id));
        assert!(all.iter().any(|n| n.title.contains("(Imported)")));

        // Re-importing the same conflicting backup must NOT create unlimited duplicate copies.
        import_backup_from_str(&db, &conflict_json, ImportMode::Merge, None, "0.3.0").unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            4
        );

        // A differently titled note with identical content MUST still be preserved.
        let mut diff_title = build_backup_payload(&src, "0.3.0").unwrap();
        diff_title.sticky_notes.as_mut().unwrap()[0].title = "Distinct Title".into();
        diff_title.sticky_notes.as_mut().unwrap()[0].content_json = r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Gamma Modified"}]}]}"#.into();
        let diff_title_json = serde_json::to_string(&diff_title).unwrap();
        import_backup_from_str(&db, &diff_title_json, ImportMode::Merge, None, "0.3.0").unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            5
        );
    }

    #[test]
    fn replace_distinguishes_legacy_missing_notes_from_modern_empty_and_rejects_reserved_labels() {
        let db = Database::open_in_memory().unwrap();
        note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Existing".into()),
                content_json: Some(r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Keep"}]}]}"#.into()),
                ..Default::default()
            },
        )
        .unwrap();

        // Legacy backup (stickyNotes omitted) preserves existing notes on Replace.
        let mut legacy = serde_json::to_value(build_backup_payload(&db, "0.3.0").unwrap()).unwrap();
        legacy.as_object_mut().unwrap().remove("stickyNotes");
        import_backup_from_str(&db, &legacy.to_string(), ImportMode::Replace, None, "0.3.0")
            .unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            1
        );

        // Reserved window label targeting main is rejected cleanly without losing notes.
        let mut reserved = build_backup_payload(&db, "0.3.0").unwrap();
        reserved.sticky_notes.as_mut().unwrap()[0].window_label = "main".into();
        let reserved_json = serde_json::to_string(&reserved).unwrap();
        assert!(
            import_backup_from_str(&db, &reserved_json, ImportMode::Replace, None, "0.3.0")
                .is_err()
        );
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            1
        );

        // Modern backup explicitly containing stickyNotes: [] restores zero notes.
        let mut empty_modern = build_backup_payload(&db, "0.3.0").unwrap();
        empty_modern.sticky_notes = Some(vec![]);
        let empty_json = serde_json::to_string(&empty_modern).unwrap();
        import_backup_from_str(&db, &empty_json, ImportMode::Replace, None, "0.3.0").unwrap();
        assert_eq!(
            note_service::list_all_notes_conn(&db.lock().unwrap())
                .unwrap()
                .len(),
            0
        );
    }

    #[test]
    fn replace_rejects_corrupt_note_document_and_rolls_back_without_data_loss() {
        let db = Database::open_in_memory().unwrap();
        let existing = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Keep Me".into()),
                content_json: Some(r#"{"version":1,"blocks":[{"id":"1","type":"paragraph","spans":[{"text":"Safe"}]}]}"#.into()),
                ..Default::default()
            },
        )
        .unwrap();

        let mut payload = build_backup_payload(&db, "0.3.0").unwrap();
        payload.sticky_notes.as_mut().unwrap()[0].content_json =
            r#"{"version":99,"blocks":[]}"#.into();
        let bad_json = serde_json::to_string(&payload).unwrap();
        assert!(
            import_backup_from_str(&db, &bad_json, ImportMode::Replace, None, "0.3.0").is_err()
        );

        let after = note_service::get_note(&db, &existing.id).unwrap().unwrap();
        assert_eq!(after.title, "Keep Me");
    }

    #[test]
    fn task_attachments_backup_legacy_replace_merge_and_validation() {
        let db = Database::open_in_memory().unwrap();
        let task = task_service::create_task(
            &db,
            CreateTaskInput {
                title: "Design portfolio".into(),
                ..Default::default()
            },
        )
        .unwrap();
        let created = attachment_service::create_attachment(
            &db,
            crate::models::attachment::CreateAttachmentInput {
                task_id: task.id.clone(),
                kind: crate::models::attachment::AttachmentKind::Url,
                title: Some("Docs".into()),
                target: "https://example.com".into(),
            },
        )
        .unwrap();

        // Legacy backup (taskAttachments omitted) preserves existing attachments on Replace.
        let mut legacy = serde_json::to_value(build_backup_payload(&db, "0.3.0").unwrap()).unwrap();
        legacy.as_object_mut().unwrap().remove("taskAttachments");
        import_backup_from_str(&db, &legacy.to_string(), ImportMode::Replace, None, "0.3.0")
            .unwrap();
        assert_eq!(
            attachment_service::list_attachments(&db, &task.id)
                .unwrap()
                .len(),
            1
        );

        // Merge skips duplicate URL attachments.
        let full_json = export_json(&db, "0.3.0").unwrap();
        import_backup_from_str(&db, &full_json, ImportMode::Merge, None, "0.3.0").unwrap();
        assert_eq!(
            attachment_service::list_attachments(&db, &task.id)
                .unwrap()
                .len(),
            1
        );

        // Invalid URL scheme is rejected without losing existing attachment.
        let mut bad = build_backup_payload(&db, "0.3.0").unwrap();
        bad.task_attachments.as_mut().unwrap()[0].target = "javascript:alert(1)".into();
        let bad_json = serde_json::to_string(&bad).unwrap();
        assert!(
            import_backup_from_str(&db, &bad_json, ImportMode::Replace, None, "0.3.0").is_err()
        );
        let kept = attachment_service::list_attachments(&db, &task.id).unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].target, created.target);

        // Modern backup explicitly containing taskAttachments: [] clears attachments on Replace.
        let mut empty_modern = build_backup_payload(&db, "0.3.0").unwrap();
        empty_modern.task_attachments = Some(vec![]);
        let empty_json = serde_json::to_string(&empty_modern).unwrap();
        import_backup_from_str(&db, &empty_json, ImportMode::Replace, None, "0.3.0").unwrap();
        assert_eq!(
            attachment_service::list_attachments(&db, &task.id)
                .unwrap()
                .len(),
            0
        );

        // UNC network paths in backups are rejected safely.
        let mut unc_bad = build_backup_payload(&db, "0.3.0").unwrap();
        unc_bad.task_attachments = Some(vec![crate::models::attachment::TaskAttachment {
            id: uuid::Uuid::new_v4().to_string(),
            task_id: task.id.clone(),
            kind: crate::models::attachment::AttachmentKind::File,
            title: "Share".into(),
            target: r"\\evil-server\share\payload.pdf".into(),
            position: 0,
            created_at: 1,
            updated_at: 1,
            exists: false,
            unsafe_to_open: false,
        }]);
        let unc_json = serde_json::to_string(&unc_bad).unwrap();
        assert!(
            import_backup_from_str(&db, &unc_json, ImportMode::Replace, None, "0.3.0").is_err()
        );

        // Missing local file paths are preserved on Merge so users can relink them.
        let mut missing_ok = build_backup_payload(&db, "0.3.0").unwrap();
        missing_ok.task_attachments = Some(vec![crate::models::attachment::TaskAttachment {
            id: uuid::Uuid::new_v4().to_string(),
            task_id: task.id.clone(),
            kind: crate::models::attachment::AttachmentKind::File,
            title: "Moved doc".into(),
            target: r"C:\NonExistentDewdropQa\moved-doc.pdf".into(),
            position: 0,
            created_at: 1,
            updated_at: 1,
            exists: false,
            unsafe_to_open: false,
        }]);
        let missing_json = serde_json::to_string(&missing_ok).unwrap();
        import_backup_from_str(&db, &missing_json, ImportMode::Merge, None, "0.3.0").unwrap();
        let after_merge = attachment_service::list_attachments(&db, &task.id).unwrap();
        assert_eq!(after_merge.len(), 1);
        assert!(!after_merge[0].exists);
    }

    #[test]
    fn preserves_window_mode_and_legacy_always_on_top_across_backup_replace_and_merge() {
        let db = Database::open_in_memory().unwrap();
        let desktop_widget = widget_service::create_widget(
            &db,
            crate::models::widget::CreateWidgetInput {
                name: "Desktop Board".into(),
                window_mode: Some(crate::models::window_mode::WindowMode::Desktop),
                ..Default::default()
            },
        )
        .unwrap();
        let desktop_note = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Desktop Note".into()),
                window_mode: Some(crate::models::window_mode::WindowMode::Desktop),
                ..Default::default()
            },
        )
        .unwrap();

        let json = export_json(&db, "0.3.0").unwrap();

        // Replace into fresh DB preserves Desktop Mode for both widget and note.
        let db_replace = Database::open_in_memory().unwrap();
        import_backup_from_str(&db_replace, &json, ImportMode::Replace, None, "0.3.0").unwrap();
        let rw = widget_service::get_widget(&db_replace, &desktop_widget.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            rw.window_mode,
            crate::models::window_mode::WindowMode::Desktop
        );
        assert!(!rw.always_on_top);
        let rn = note_service::get_note(&db_replace, &desktop_note.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            rn.window_mode,
            crate::models::window_mode::WindowMode::Desktop
        );
        assert!(!rn.always_on_top);

        // Merge into fresh DB preserves Desktop Mode for Sticky Note.
        let db_merge = Database::open_in_memory().unwrap();
        import_backup_from_str(&db_merge, &json, ImportMode::Merge, None, "0.3.0").unwrap();
        let mn = note_service::get_note(&db_merge, &desktop_note.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            mn.window_mode,
            crate::models::window_mode::WindowMode::Desktop
        );

        // Legacy backup with alwaysOnTop=true and omitted windowMode derives AlwaysOnTop.
        let mut legacy = serde_json::to_value(build_backup_payload(&db, "0.3.0").unwrap()).unwrap();
        if let Some(arr) = legacy
            .get_mut("desktopWidgets")
            .and_then(|v| v.as_array_mut())
        {
            for w in arr.iter_mut() {
                let obj = w.as_object_mut().unwrap();
                obj.remove("windowMode");
                obj.insert("alwaysOnTop".into(), serde_json::Value::Bool(true));
            }
        }
        if let Some(arr) = legacy.get_mut("stickyNotes").and_then(|v| v.as_array_mut()) {
            for n in arr.iter_mut() {
                let obj = n.as_object_mut().unwrap();
                obj.remove("windowMode");
                obj.insert("alwaysOnTop".into(), serde_json::Value::Bool(true));
            }
        }
        let db_legacy = Database::open_in_memory().unwrap();
        import_backup_from_str(
            &db_legacy,
            &legacy.to_string(),
            ImportMode::Replace,
            None,
            "0.3.0",
        )
        .unwrap();
        let lw = widget_service::get_widget(&db_legacy, &desktop_widget.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            lw.window_mode,
            crate::models::window_mode::WindowMode::AlwaysOnTop
        );
        assert!(lw.always_on_top);
        let ln = note_service::get_note(&db_legacy, &desktop_note.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            ln.window_mode,
            crate::models::window_mode::WindowMode::AlwaysOnTop
        );
        assert!(ln.always_on_top);

        // Explicit windowMode='normal' wins over conflicting alwaysOnTop=true.
        let mut conflict =
            serde_json::to_value(build_backup_payload(&db, "0.3.0").unwrap()).unwrap();
        if let Some(arr) = conflict
            .get_mut("desktopWidgets")
            .and_then(|v| v.as_array_mut())
        {
            for w in arr.iter_mut() {
                let obj = w.as_object_mut().unwrap();
                obj.insert(
                    "windowMode".into(),
                    serde_json::Value::String("normal".into()),
                );
                obj.insert("alwaysOnTop".into(), serde_json::Value::Bool(true));
            }
        }
        if let Some(arr) = conflict
            .get_mut("stickyNotes")
            .and_then(|v| v.as_array_mut())
        {
            for n in arr.iter_mut() {
                let obj = n.as_object_mut().unwrap();
                obj.insert(
                    "windowMode".into(),
                    serde_json::Value::String("normal".into()),
                );
                obj.insert("alwaysOnTop".into(), serde_json::Value::Bool(true));
            }
        }
        let db_conflict = Database::open_in_memory().unwrap();
        import_backup_from_str(
            &db_conflict,
            &conflict.to_string(),
            ImportMode::Replace,
            None,
            "0.3.0",
        )
        .unwrap();
        let cw = widget_service::get_widget(&db_conflict, &desktop_widget.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            cw.window_mode,
            crate::models::window_mode::WindowMode::Normal
        );
        assert!(!cw.always_on_top);
        let cn = note_service::get_note(&db_conflict, &desktop_note.id)
            .unwrap()
            .unwrap();
        assert_eq!(
            cn.window_mode,
            crate::models::window_mode::WindowMode::Normal
        );
        assert!(!cn.always_on_top);

        // Invalid windowMode string is rejected cleanly.
        let mut invalid =
            serde_json::to_value(build_backup_payload(&db, "0.3.0").unwrap()).unwrap();
        if let Some(arr) = invalid
            .get_mut("desktopWidgets")
            .and_then(|v| v.as_array_mut())
        {
            arr[0].as_object_mut().unwrap().insert(
                "windowMode".into(),
                serde_json::Value::String("floating".into()),
            );
        }
        assert!(parse_and_validate_backup(&invalid.to_string()).is_err());
    }

    #[test]
    fn backup_import_resets_click_through_to_interactive_to_prevent_lockout() {
        let db = Database::open_in_memory().unwrap();
        let w = widget_service::create_widget(
            &db,
            crate::models::widget::CreateWidgetInput {
                name: "Locked".into(),
                click_through: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        let n = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Locked Note".into()),
                click_through: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        let json = export_json(&db, "0.3.0").unwrap();

        let db2 = Database::open_in_memory().unwrap();
        import_backup_from_str(&db2, &json, ImportMode::Replace, None, "0.3.0").unwrap();
        let rw = widget_service::get_widget(&db2, &w.id).unwrap().unwrap();
        let rn = note_service::get_note(&db2, &n.id).unwrap().unwrap();
        assert!(!rw.click_through);
        assert!(!rn.click_through);
    }

    #[test]
    fn roundtrips_widget_and_note_background_configs_and_falls_back_on_invalid() {
        let db = Database::open_in_memory().unwrap();
        let bg = crate::models::background::BackgroundConfig {
            version: 1,
            mode: crate::models::background::BackgroundMode::Solid,
            preset_id: Some("warm-sand".into()),
            solid_color: Some("#FBF7F0".into()),
            gradient_kind: None,
            gradient_angle: None,
            gradient_stops: None,
            glass_tint: None,
            glass_blur_px: None,
            opacity: 0.94,
            readability_overlay: 0.0,
            ..Default::default()
        };
        let w = widget_service::create_widget(
            &db,
            crate::models::widget::CreateWidgetInput {
                name: "Styled Widget".into(),
                background_config: Some(bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        let dup_w = widget_service::duplicate_widget(&db, &w.id).unwrap();
        assert_eq!(dup_w.background_config, Some(bg.clone()));

        let n = note_service::create_note(
            &db,
            crate::models::note::CreateNoteInput {
                title: Some("Styled Note".into()),
                background_config: Some(bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        let dup_n = note_service::duplicate_note(&db, &n.id).unwrap();
        assert_eq!(dup_n.background_config, Some(bg.clone()));

        let json = export_json(&db, "0.3.0").unwrap();
        let db2 = Database::open_in_memory().unwrap();
        import_backup_from_str(&db2, &json, ImportMode::Replace, None, "0.3.0").unwrap();
        let rw = widget_service::get_widget(&db2, &w.id).unwrap().unwrap();
        let rn = note_service::get_note(&db2, &n.id).unwrap().unwrap();
        assert_eq!(rw.background_config, Some(bg.clone()));
        assert_eq!(rn.background_config, Some(bg));

        // Corrupt background_config_json in SQLite falls back safely to None on read.
        {
            let conn = db2.lock().unwrap();
            conn.execute(
                "UPDATE desktop_widgets SET background_config_json = '{bad' WHERE id = ?1",
                [&w.id],
            )
            .unwrap();
        }
        let fallback_w = widget_service::get_widget(&db2, &w.id).unwrap().unwrap();
        assert!(fallback_w.background_config.is_none());
    }

    #[test]
    fn portable_image_backup_roundtrip_replace_merge_and_integrity() {
        use crate::services::background_asset_service::{
            list_managed_background_assets, store_normalized_image,
            validate_and_normalize_image_bytes,
        };
        use image::{ImageBuffer, Rgb};
        use std::io::Cursor;

        let mut img = ImageBuffer::<Rgb<u8>, Vec<u8>>::new(32, 32);
        for (_, _, p) in img.enumerate_pixels_mut() {
            *p = Rgb([90, 140, 110]);
        }
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        let png_bytes = buf.into_inner();

        struct TestTempDir(std::path::PathBuf);
        impl TestTempDir {
            fn new() -> Self {
                let p = std::env::temp_dir()
                    .join(format!("dewdrop-backup-test-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&p).unwrap();
                Self(p)
            }
            fn path(&self) -> &std::path::Path {
                &self.0
            }
        }
        impl Drop for TestTempDir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }

        let db1 = Database::open_in_memory().unwrap();
        let dir1 = TestTempDir::new();
        let norm = validate_and_normalize_image_bytes(&png_bytes).unwrap();
        let imported = store_normalized_image(&db1, dir1.path(), norm).unwrap();

        let img_bg = crate::models::background::BackgroundConfig {
            mode: crate::models::background::BackgroundMode::Image,
            image_asset_id: Some(imported.asset.id.clone()),
            ..Default::default()
        };
        let w = widget_service::create_widget(
            &db1,
            crate::models::widget::CreateWidgetInput {
                name: "Photo Widget".into(),
                background_config: Some(img_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();

        // Export with background images included
        let json_with_images =
            export_json_with_options(&db1, Some(dir1.path()), "0.4.0", true).unwrap();

        // Replace import restores asset file & widget config
        let db2 = Database::open_in_memory().unwrap();
        let dir2 = TestTempDir::new();
        import_backup_from_str_with_assets(
            &db2,
            Some(dir2.path()),
            &json_with_images,
            ImportMode::Replace,
            None,
            "0.4.0",
            false,
        )
        .unwrap();
        let assets2 = list_managed_background_assets(&db2, dir2.path()).unwrap();
        assert_eq!(assets2.len(), 1);
        assert!(assets2[0].exists_on_disk);
        let rw = widget_service::get_widget(&db2, &w.id).unwrap().unwrap();
        let rw_bg = rw.background_config.unwrap();
        assert_eq!(rw_bg.mode, crate::models::background::BackgroundMode::Image);
        assert_eq!(
            rw_bg.image_asset_id.as_deref(),
            Some(assets2[0].id.as_str())
        );

        // Merge import deduplicates identical SHA-256 asset without duplicating files
        import_backup_from_str_with_assets(
            &db2,
            Some(dir2.path()),
            &json_with_images,
            ImportMode::Merge,
            None,
            "0.4.0",
            false,
        )
        .unwrap();
        let assets_after_merge = list_managed_background_assets(&db2, dir2.path()).unwrap();
        assert_eq!(assets_after_merge.len(), 1);

        // Export without images -> restores metadata without crashing (missing-asset fallback on UI)
        let json_without_images =
            export_json_with_options(&db1, Some(dir1.path()), "0.4.0", false).unwrap();
        let db3 = Database::open_in_memory().unwrap();
        let dir3 = TestTempDir::new();
        import_backup_from_str_with_assets(
            &db3,
            Some(dir3.path()),
            &json_without_images,
            ImportMode::Replace,
            None,
            "0.4.0",
            false,
        )
        .unwrap();
        assert!(list_managed_background_assets(&db3, dir3.path())
            .unwrap()
            .is_empty());

        // Corrupted SHA-256 in backup asset is rejected cleanly
        let tampered = json_with_images.replace(
            &imported.asset.sha256,
            "0000000000000000000000000000000000000000000000000000000000000000",
        );
        let db4 = Database::open_in_memory().unwrap();
        let dir4 = TestTempDir::new();
        let tampered_res = import_backup_from_str_with_assets(
            &db4,
            Some(dir4.path()),
            &tampered,
            ImportMode::Replace,
            None,
            "0.4.0",
            false,
        );
        assert!(tampered_res.is_err());
    }

    #[test]
    fn comprehensive_1000_task_backup_roundtrip_and_failure_recovery() {
        use crate::models::note::CreateNoteInput;
        use crate::models::preferences::{AccentColor, ThemeMode};
        use crate::models::theme_library::AppearanceSnapshot;
        use crate::models::widget::CreateWidgetInput;
        use crate::models::window_mode::WindowMode;
        use crate::services::{
            attachment_service, background_asset_service, note_service, subtask_service,
            tag_service, task_service, theme_library_service, widget_service,
        };
        use image::{ImageBuffer, Rgb};
        use std::io::Cursor;

        struct TempDir(std::path::PathBuf);
        impl TempDir {
            fn new() -> Self {
                let p = std::env::temp_dir().join(format!("dewdrop-p34a-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&p).unwrap();
                Self(p)
            }
            fn path(&self) -> &std::path::Path {
                &self.0
            }
        }
        impl Drop for TempDir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }

        let db = Database::open_in_memory().unwrap();
        let dir1 = TempDir::new();

        // Seed lists, tags, 1000 tasks, subtasks, attachments, widgets (click-through=true), notes, library
        let work_list = list_service::create_list(
            &db,
            crate::models::list::CreateListInput {
                name: "Work".into(),
            },
        )
        .unwrap();
        let tag = tag_service::create_tag(
            &db,
            crate::models::tag::CreateTagInput {
                name: "Urgent".into(),
                color: None,
            },
        )
        .unwrap();

        let mut img = ImageBuffer::<Rgb<u8>, Vec<u8>>::new(32, 32);
        for (_, _, p) in img.enumerate_pixels_mut() {
            *p = Rgb([70, 122, 107]);
        }
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        let asset = background_asset_service::store_normalized_image(
            &db,
            dir1.path(),
            background_asset_service::validate_and_normalize_image_bytes(&buf.into_inner())
                .unwrap(),
        )
        .unwrap();
        let img_bg = crate::models::background::BackgroundConfig {
            mode: crate::models::background::BackgroundMode::Image,
            image_asset_id: Some(asset.asset.id.clone()),
            ..Default::default()
        };

        for i in 0..1000 {
            let is_t0 = i == 0;
            let t = task_service::create_task(
                &db,
                crate::models::task::CreateTaskInput {
                    id: None,
                    title: format!("Task {i} 任务"),
                    list_id: Some(if i % 2 == 0 { "default" } else { &work_list.id }.into()),
                    priority: if is_t0 {
                        Some(crate::models::task::TaskPriority::High)
                    } else {
                        None
                    },
                    due_date: if is_t0 {
                        Some("2026-12-31".into())
                    } else {
                        None
                    },
                    reminder_at: if is_t0 { Some(1_893_456_000_000) } else { None },
                    recurrence_rule: if is_t0 {
                        Some(crate::models::task::RecurrenceRule {
                            kind: crate::models::task::RecurrenceKind::Daily,
                            interval: 1,
                            weekdays: vec![],
                            end_date: None,
                            max_occurrences: None,
                            completed_count: 0,
                        })
                    } else {
                        None
                    },
                    tag_names: None,
                    tag_ids: if i < 5 {
                        Some(vec![tag.id.clone()])
                    } else {
                        None
                    },
                },
            )
            .unwrap();
            if is_t0 {
                subtask_service::create_subtask(
                    &db,
                    crate::models::subtask::CreateSubtaskInput {
                        task_id: t.id.clone(),
                        title: "Subtask 1".into(),
                    },
                )
                .unwrap();
                attachment_service::create_attachment(
                    &db,
                    crate::models::attachment::CreateAttachmentInput {
                        task_id: t.id.clone(),
                        kind: crate::models::attachment::AttachmentKind::Url,
                        title: Some("Docs".into()),
                        target: "https://example.com".into(),
                    },
                )
                .unwrap();
                let focus_engine = crate::services::focus_service::FocusEngine::new();
                focus_engine
                    .start_session(
                        &db,
                        crate::models::focus::StartFocusInput {
                            task_id: Some(t.id.clone()),
                            task_title: Some(t.title.clone()),
                            session_type: Some(crate::models::focus::FocusSessionType::Focus),
                        },
                    )
                    .unwrap();
                focus_engine.end_session(&db).unwrap();
                crate::services::time_tracking_service::add_manual_time_entry(
                    &db,
                    crate::models::time_tracking::AddManualTimeInput {
                        task_id: t.id.clone(),
                        duration_ms: 1_800_000,
                        started_at: Some(1_700_000_000_000),
                        notes: Some("QA time entry".into()),
                    },
                )
                .unwrap();
            }
            if i == 1 {
                task_service::update_task(
                    &db,
                    crate::models::task::UpdateTaskInput {
                        id: t.id.clone(),
                        completed: Some(true),
                        ..Default::default()
                    },
                )
                .unwrap();
            }
        }

        let _w = widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Desktop Photo".into(),
                window_mode: Some(WindowMode::Desktop),
                click_through: Some(true),
                background_config: Some(img_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        let note_doc = r#"{"version":1,"blocks":[{"id":"b1","type":"paragraph","spans":[{"text":"Formatted ","bold":true},{"text":"note","italic":true,"color":"sage"}]}]}"#;
        let _n = note_service::create_note(
            &db,
            CreateNoteInput {
                title: Some("QA Note".into()),
                content_json: Some(note_doc.into()),
                content_text: Some("Formatted note".into()),
                window_mode: Some(WindowMode::AlwaysOnTop),
                click_through: Some(true),
                background_config: Some(img_bg.clone()),
                ..Default::default()
            },
        )
        .unwrap();

        let snap = AppearanceSnapshot {
            theme: ThemeMode::Dark,
            accent_color: AccentColor::Sage,
            custom_accent_hex: None,
            opacity: 0.94,
            background_config: img_bg.clone(),
        };
        theme_library_service::save_preset(&db, "QA Preset", None, None, &snap, true).unwrap();
        theme_library_service::add_favorite_appearance(&db, "QA Fav", None, &snap).unwrap();
        theme_library_service::record_recent_appearance(&db, "QA Recent", &snap).unwrap();
        theme_library_service::save_workspace_theme(&db, "QA Workspace", None).unwrap();

        let exported_embedded =
            export_json_with_options(&db, Some(dir1.path()), "0.4.0", true).unwrap();
        let exported_no_img =
            export_json_with_options(&db, Some(dir1.path()), "0.4.0", false).unwrap();

        let check_integrity = |target_db: &Database| {
            let conn = target_db.lock().unwrap();
            let integrity: String = conn
                .query_row("PRAGMA integrity_check", [], |r| r.get(0))
                .unwrap();
            assert_eq!(integrity, "ok");
            let mut fk = conn.prepare("PRAGMA foreign_key_check").unwrap();
            let violations: Vec<String> = fk
                .query_map([], |r| r.get::<_, String>(0))
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap();
            assert!(violations.is_empty(), "FK violations: {violations:?}");
        };

        let verify_source_payload = |target_db: &Database,
                                     target_dir: Option<&std::path::Path>,
                                     expect_images: bool,
                                     is_replace: bool,
                                     min_tasks: usize| {
            check_integrity(target_db);
            let tasks = task_service::list_tasks(target_db).unwrap();
            assert!(tasks.len() >= min_tasks);
            let t0 = tasks
                .iter()
                .find(|t| t.title == "Task 0 任务")
                .expect("Task 0 missing");
            assert_eq!(t0.priority, crate::models::task::TaskPriority::High);
            assert_eq!(t0.due_date.as_deref(), Some("2026-12-31"));
            assert_eq!(t0.reminder_at, Some(1_893_456_000_000));
            assert_eq!(
                t0.recurrence_rule.as_ref().map(|r| r.kind),
                Some(crate::models::task::RecurrenceKind::Daily)
            );

            let subs = subtask_service::list_subtasks(target_db, Some(&t0.id)).unwrap();
            assert_eq!(subs.len(), 1);
            assert_eq!(subs[0].title, "Subtask 1");

            let atts = attachment_service::list_attachments(target_db, &t0.id).unwrap();
            assert_eq!(atts.len(), 1);
            assert_eq!(atts[0].target, "https://example.com");

            if is_replace {
                let history = crate::services::time_tracking_service::get_task_time_history(
                    target_db, &t0.id,
                )
                .unwrap();
                assert_eq!(history.manual_ms, 1_800_000);
                assert!(
                    !crate::services::focus_service::list_focus_sessions(target_db, None)
                        .unwrap()
                        .is_empty()
                );
            }

            let conn = target_db.lock().unwrap();
            if is_replace {
                let ce_count: i64 = conn
                    .query_row("SELECT COUNT(*) FROM task_completion_events", [], |r| {
                        r.get(0)
                    })
                    .unwrap();
                assert!(ce_count >= 1);
            }
            let asset_count: i64 = conn
                .query_row("SELECT COUNT(*) FROM background_assets", [], |r| r.get(0))
                .unwrap();
            if expect_images {
                assert!(asset_count >= 1);
                if let Some(d) = target_dir {
                    assert!(std::fs::read_dir(d).unwrap().count() >= 1);
                }
            }
            drop(conn);

            if is_replace {
                let rw = widget_service::list_widgets(target_db)
                    .unwrap()
                    .into_iter()
                    .find(|item| item.name == "Desktop Photo")
                    .expect("Desktop Photo widget missing");
                assert!(
                    !rw.click_through,
                    "Click-through must reset to interactive on import"
                );
                assert_eq!(rw.window_mode, WindowMode::Desktop);
            } else {
                // Merge preserves existing target widgets
                assert!(widget_service::list_widgets(target_db)
                    .unwrap()
                    .iter()
                    .any(|item| item.name == "Existing Widget"));
            }

            let notes =
                note_service::list_notes(target_db, crate::models::note::ListNotesQuery::default())
                    .unwrap();
            let rn_summary = notes
                .iter()
                .find(|n| n.title == "QA Note")
                .expect("QA Note missing");
            let rn = note_service::get_note(target_db, &rn_summary.id)
                .unwrap()
                .expect("QA Note full record missing");
            assert!(!rn.click_through);
            assert_eq!(rn.window_mode, WindowMode::AlwaysOnTop);
            assert_eq!(rn.content_json, note_doc);

            let lib = theme_library_service::get_library_state(target_db).unwrap();
            assert!(!lib.presets.is_empty());
            assert!(!lib.favorites.is_empty());
            if is_replace {
                assert!(!lib.recents.is_empty());
            }
            assert!(lib.workspaces.iter().any(|ws| ws.name == "QA Workspace"));
        };

        // 1. Replace with embedded images
        let db_replace_img = Database::open_in_memory().unwrap();
        let dir_replace_img = TempDir::new();
        let s1 = import_backup_from_str_with_assets(
            &db_replace_img,
            Some(dir_replace_img.path()),
            &exported_embedded,
            ImportMode::Replace,
            None,
            "0.4.0",
            true,
        )
        .unwrap();
        assert_eq!(s1.tasks_imported, 1000);
        verify_source_payload(
            &db_replace_img,
            Some(dir_replace_img.path()),
            true,
            true,
            1000,
        );

        // 2. Replace without embedded images
        let db_replace_noimg = Database::open_in_memory().unwrap();
        let dir_replace_noimg = TempDir::new();
        let s2 = import_backup_from_str_with_assets(
            &db_replace_noimg,
            Some(dir_replace_noimg.path()),
            &exported_no_img,
            ImportMode::Replace,
            None,
            "0.4.0",
            true,
        )
        .unwrap();
        assert_eq!(s2.tasks_imported, 1000);
        verify_source_payload(
            &db_replace_noimg,
            Some(dir_replace_noimg.path()),
            false,
            true,
            1000,
        );

        // Helper to seed existing unrelated + colliding data for Merge scenarios
        let seed_merge_target = |target_db: &Database, target_dir: &std::path::Path| {
            let personal = list_service::create_list(
                target_db,
                crate::models::list::CreateListInput {
                    name: "Personal".into(),
                },
            )
            .unwrap();
            let _home_tag = tag_service::create_tag(
                target_db,
                crate::models::tag::CreateTagInput {
                    name: "Home".into(),
                    color: None,
                },
            )
            .unwrap();
            task_service::create_task(
                target_db,
                crate::models::task::CreateTaskInput {
                    id: Some("existing-unrelated".into()),
                    title: "Existing Unrelated Task".into(),
                    list_id: Some(personal.id),
                    ..Default::default()
                },
            )
            .unwrap();
            note_service::create_note(
                target_db,
                CreateNoteInput {
                    title: Some("Existing Note".into()),
                    ..Default::default()
                },
            )
            .unwrap();
            widget_service::create_widget(
                target_db,
                CreateWidgetInput {
                    name: "Existing Widget".into(),
                    ..Default::default()
                },
            )
            .unwrap();
            use base64::Engine;
            // Seed identical image asset to verify shared deduplication during Merge
            let _ = background_asset_service::store_normalized_image(
                target_db,
                target_dir,
                background_asset_service::validate_and_normalize_image_bytes(
                    &base64::engine::general_purpose::STANDARD
                        .decode(
                            serde_json::from_str::<BackupPayload>(&exported_embedded)
                                .unwrap()
                                .background_assets
                                .unwrap()[0]
                                .data_base64
                                .as_str(),
                        )
                        .unwrap(),
                )
                .unwrap(),
            )
            .unwrap();
        };

        // 3. Merge with embedded images
        let db_merge_img = Database::open_in_memory().unwrap();
        let dir_merge_img = TempDir::new();
        seed_merge_target(&db_merge_img, dir_merge_img.path());
        let s3 = import_backup_from_str_with_assets(
            &db_merge_img,
            Some(dir_merge_img.path()),
            &exported_embedded,
            ImportMode::Merge,
            None,
            "0.4.0",
            true,
        )
        .unwrap();
        assert_eq!(s3.tasks_imported, 1000);
        verify_source_payload(&db_merge_img, Some(dir_merge_img.path()), true, false, 1001);
        assert!(task_service::list_tasks(&db_merge_img)
            .unwrap()
            .iter()
            .any(|t| t.id == "existing-unrelated"));
        assert!(note_service::list_notes(
            &db_merge_img,
            crate::models::note::ListNotesQuery::default(),
        )
        .unwrap()
        .iter()
        .any(|n| n.title == "Existing Note"));

        // 4. Merge without embedded images
        let db_merge_noimg = Database::open_in_memory().unwrap();
        let dir_merge_noimg = TempDir::new();
        seed_merge_target(&db_merge_noimg, dir_merge_noimg.path());
        let s4 = import_backup_from_str_with_assets(
            &db_merge_noimg,
            Some(dir_merge_noimg.path()),
            &exported_no_img,
            ImportMode::Merge,
            None,
            "0.4.0",
            true,
        )
        .unwrap();
        assert_eq!(s4.tasks_imported, 1000);
        verify_source_payload(
            &db_merge_noimg,
            Some(dir_merge_noimg.path()),
            false,
            false,
            1001,
        );
        assert!(task_service::list_tasks(&db_merge_noimg)
            .unwrap()
            .iter()
            .any(|t| t.id == "existing-unrelated"));
    }

    #[test]
    fn failure_recovery_matrix_preserves_db_and_assets_on_all_errors() {
        use base64::Engine;
        use sha2::{Digest, Sha256};

        struct TempDir(std::path::PathBuf);
        impl TempDir {
            fn new() -> Self {
                let p =
                    std::env::temp_dir().join(format!("dewdrop-fail-qa-{}", uuid::Uuid::new_v4()));
                std::fs::create_dir_all(&p).unwrap();
                Self(p)
            }
            fn path(&self) -> &std::path::Path {
                &self.0
            }
        }
        impl Drop for TempDir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }

        let db = Database::open_in_memory().unwrap();
        let dir = TempDir::new();
        let baseline_task = task_service::create_task(
            &db,
            crate::models::task::CreateTaskInput {
                title: "Sentinel Task".into(),
                ..Default::default()
            },
        )
        .unwrap();
        let valid_template =
            export_json_with_options(&db, Some(dir.path()), "0.4.0", false).unwrap();

        // 1. Oversized image payload (> 15 MiB decoded)
        let oversized_bytes = vec![0u8; (15 * 1024 * 1024) + 1];
        let oversized_b64 = base64::engine::general_purpose::STANDARD.encode(&oversized_bytes);
        let oversized_json = format!(
            r#"{{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[],"tasks":[],"backgroundAssets":[{{"id":"a1","mimeType":"image/png","sha256":"00","width":1,"height":1,"dataBase64":"{oversized_b64}"}}]}}"#
        );

        // 2. Incorrect image SHA-256 checksum
        let bad_sha_json = r#"{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[],"tasks":[],"backgroundAssets":[{"id":"a1","mimeType":"image/png","sha256":"deadbeef","width":1,"height":1,"dataBase64":"iVBORw0KGgo="}]}"#;

        // 3. Invalid image payload (matching SHA-256, non-image bytes)
        let garbage = b"not a valid png image payload";
        let mut h = Sha256::new();
        h.update(garbage);
        let garbage_sha = format!("{:x}", h.finalize());
        let garbage_b64 = base64::engine::general_purpose::STANDARD.encode(garbage);
        let invalid_img_json = format!(
            r#"{{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[],"tasks":[],"backgroundAssets":[{{"id":"a1","mimeType":"image/png","sha256":"{garbage_sha}","width":1,"height":1,"dataBase64":"{garbage_b64}"}}]}}"#
        );

        // 4. Duplicate task IDs, invalid relationship (missing listId), missing required fields
        let dup_task_json = r#"{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],"tasks":[{"id":"dup-1","listId":"default","title":"A","completed":false,"priority":"none","position":0,"createdAt":1,"updatedAt":1},{"id":"dup-1","listId":"default","title":"B","completed":false,"priority":"none","position":1,"createdAt":1,"updatedAt":1}]}"#;
        let bad_fk_json = r#"{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[],"tasks":[{"id":"t1","listId":"missing-list","title":"Orphan","completed":false,"priority":"none","position":0,"createdAt":1,"updatedAt":1}]}"#;
        let missing_field_json =
            r#"{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[]}"#;

        for bad in [
            "{not json",
            &valid_template[..valid_template.len() / 2],
            r#"{"schemaVersion":99,"exportedAt":1,"appVersion":"9.0.0","lists":[],"tasks":[]}"#,
            &oversized_json,
            bad_sha_json,
            &invalid_img_json,
            dup_task_json,
            bad_fk_json,
            missing_field_json,
        ] {
            assert!(
                import_backup_from_str_with_assets(
                    &db,
                    Some(dir.path()),
                    bad,
                    ImportMode::Replace,
                    None,
                    "0.4.0",
                    false
                )
                .is_err(),
                "Expected failure for invalid payload"
            );
        }

        // 5. Controlled SQLite transaction failure rolls back cleanly
        {
            let conn = db.lock().unwrap();
            conn.execute_batch("CREATE TRIGGER fail_task_insert BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, 'injected tx failure'); END;").unwrap();
        }
        let tx_payload = r#"{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}],"tasks":[{"id":"new-t","listId":"default","title":"Should Rollback","completed":false,"priority":"none","position":0,"createdAt":1,"updatedAt":1}]}"#;
        assert!(import_backup_from_str_with_assets(
            &db,
            Some(dir.path()),
            tx_payload,
            ImportMode::Replace,
            None,
            "0.4.0",
            false
        )
        .is_err());
        {
            let conn = db.lock().unwrap();
            conn.execute_batch("DROP TRIGGER fail_task_insert;")
                .unwrap();
        }

        // Sentinel data must remain completely intact after all failures
        let tasks = task_service::list_tasks(&db).unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].id, baseline_task.id);
        assert_eq!(tasks[0].title, "Sentinel Task");

        // 6. Controlled asset write failure (bg_dir is a regular file, not a directory)
        let bad_bg_dir = dir.path().join("not-a-directory");
        std::fs::write(&bad_bg_dir, "file-not-dir").unwrap();
        let mut valid_img = image::ImageBuffer::<image::Rgb<u8>, Vec<u8>>::new(8, 8);
        for (_, _, p) in valid_img.enumerate_pixels_mut() {
            *p = image::Rgb([70, 122, 107]);
        }
        let mut img_buf = std::io::Cursor::new(Vec::new());
        valid_img
            .write_to(&mut img_buf, image::ImageFormat::Png)
            .unwrap();
        let img_raw = img_buf.into_inner();
        let mut img_h = Sha256::new();
        img_h.update(&img_raw);
        let img_sha = format!("{:x}", img_h.finalize());
        let img_b64 = base64::engine::general_purpose::STANDARD.encode(&img_raw);
        let asset_fail_json = format!(
            r#"{{"schemaVersion":2,"exportedAt":1,"appVersion":"0.4.0","lists":[{{"id":"default","name":"Today","position":0,"createdAt":1,"updatedAt":1}}],"tasks":[{{"id":"t-asset-fail","listId":"default","title":"Should not commit","completed":false,"priority":"none","position":0,"createdAt":1,"updatedAt":1}}],"backgroundAssets":[{{"id":"a1","mimeType":"image/png","sha256":"{img_sha}","width":8,"height":8,"dataBase64":"{img_b64}"}}]}}"#
        );
        assert!(import_backup_from_str_with_assets(
            &db,
            Some(&bad_bg_dir),
            &asset_fail_json,
            ImportMode::Replace,
            None,
            "0.4.0",
            false
        )
        .is_err());
        let tasks_after_asset_fail = task_service::list_tasks(&db).unwrap();
        assert_eq!(tasks_after_asset_fail.len(), 1);
        assert_eq!(tasks_after_asset_fail[0].id, baseline_task.id);

        // 7. Interrupted export and locked destination preserve existing file and clean up temp files
        let dest = dir.path().join("existing-backup.json");
        std::fs::write(&dest, "original-backup-contents").unwrap();

        let interrupted_res = crate::commands::insights::write_file_atomically(&dest, |w| {
            use std::io::Write;
            w.write_all(b"{\"partial\":")?;
            Err(AppError::Io(std::io::Error::new(
                std::io::ErrorKind::Interrupted,
                "simulated interrupted export",
            )))
        });
        assert!(interrupted_res.is_err());
        assert_eq!(
            std::fs::read_to_string(&dest).unwrap(),
            "original-backup-contents"
        );

        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            let _locked = std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .share_mode(0)
                .open(&dest)
                .unwrap();
            let locked_res = crate::commands::insights::write_file_atomically(&dest, |w| {
                use std::io::Write;
                w.write_all(valid_template.as_bytes())?;
                Ok(())
            });
            assert!(locked_res.is_err());
        }
        assert_eq!(
            std::fs::read_to_string(&dest).unwrap(),
            "original-backup-contents"
        );

        let entries: Vec<_> = std::fs::read_dir(dir.path()).unwrap().collect();
        assert_eq!(
            entries.len(),
            2,
            "Only existing-backup.json and not-a-directory should remain"
        );
    }

    struct TestTempDir(std::path::PathBuf);
    impl TestTempDir {
        fn new(prefix: &str) -> Self {
            let p = std::env::temp_dir().join(format!("dewdrop-{prefix}-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&p).unwrap();
            Self(p)
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TestTempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn pending_backup_selection_enforces_token_ttl_cancel_and_content_hash() {
        let dir = TestTempDir::new("pending-sel");
        let db = Database::open_in_memory().unwrap();
        let json = export_json(&db, "0.4.0").unwrap();
        let backup_path = dir.path().join("valid.json");
        std::fs::write(&backup_path, &json).unwrap();

        let (mut preview, sha) = preview_backup_file_with_hash(&backup_path).unwrap();
        let state = PendingBackupSelectionState::default();
        let tok = state
            .register_at(backup_path.clone(), sha.clone(), 1_000)
            .unwrap();
        preview.import_token = tok.clone();

        // Wrong token is rejected and clears/does not allow stale reuse
        let wrong = state.consume_matching("wrong-token", 2_000);
        assert!(wrong.is_err());

        // Re-register and test cancellation
        let tok2 = state
            .register_at(backup_path.clone(), sha.clone(), 1_000)
            .unwrap();
        state.clear();
        assert!(state.consume_matching(&tok2, 2_000).is_err());

        // Re-register and test TTL expiration
        let tok3 = state
            .register_at(backup_path.clone(), sha.clone(), 1_000)
            .unwrap();
        assert!(state
            .consume_matching(&tok3, 1_000 + PENDING_BACKUP_TTL_MS + 1)
            .is_err());

        // Re-register and test normal consumption + single-use enforcement
        let tok4 = state.register_at(backup_path.clone(), sha, 1_000).unwrap();
        let (path, expected_sha) = state.consume_matching(&tok4, 2_000).unwrap();
        assert_eq!(path, backup_path);
        let verified_raw = read_and_verify_pending_backup(&path, &expected_sha).unwrap();
        assert_eq!(verified_raw, json);
        assert!(state.consume_matching(&tok4, 2_100).is_err());

        // Tampering with file after preview fails SHA-256 verification
        std::fs::write(&backup_path, "{\"tampered\":true}").unwrap();
        assert!(read_and_verify_pending_backup(&backup_path, &expected_sha).is_err());
    }

    #[test]
    fn recovery_snapshot_is_atomic_bounded_collision_free_and_preserves_user_exports() {
        let dir = TestTempDir::new("recovery-retention");
        let rec_dir = dir.path().join("backups");
        let bg_dir = dir.path().join("backgrounds");
        std::fs::create_dir_all(&rec_dir).unwrap();
        std::fs::create_dir_all(&bg_dir).unwrap();

        let db = Database::open_in_memory().unwrap();
        // Keep a user-created export in the same directory; retention must never delete it.
        let user_export = rec_dir.join("my-manual-export.json");
        std::fs::write(&user_export, "{}").unwrap();

        let mut created_paths = Vec::new();
        for i in 0..(MAX_RECOVERY_SNAPSHOTS + 3) {
            let p = create_recovery_snapshot(
                &db,
                Some(&bg_dir),
                &rec_dir,
                "0.4.0",
                1_700_000_000_000 + i as i64,
            )
            .unwrap();
            created_paths.push(p);
            std::thread::sleep(std::time::Duration::from_millis(15));
        }

        // All filenames are unique (collision-free even at same ms)
        let unique: HashSet<_> = created_paths.iter().collect();
        assert_eq!(unique.len(), created_paths.len());

        // Last created recovery snapshot must exist and be valid Dewdrop JSON
        let latest = Path::new(created_paths.last().unwrap());
        assert!(latest.exists());
        let latest_raw = std::fs::read_to_string(latest).unwrap();
        assert!(parse_and_validate_backup(&latest_raw).is_ok());

        // User export is untouched and total recovery snapshots <= MAX_RECOVERY_SNAPSHOTS
        assert!(user_export.exists());
        let rec_count = std::fs::read_dir(&rec_dir)
            .unwrap()
            .flatten()
            .filter(|e| {
                e.file_name()
                    .to_str()
                    .is_some_and(|n| n.starts_with("dewdrop-recovery-") && n.ends_with(".json"))
            })
            .count();
        assert_eq!(rec_count, MAX_RECOVERY_SNAPSHOTS);
    }
}
