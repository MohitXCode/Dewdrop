use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::attachment::{
    AttachmentKind, CreateAttachmentInput, ReorderAttachmentsInput, TaskAttachment,
    TaskAttachmentCount, UpdateAttachmentInput,
};
use crate::models::error::{AppError, AppResult};
use crate::services::attachment_service;

#[tauri::command]
pub fn list_attachments(
    db: State<'_, Database>,
    task_id: String,
) -> AppResult<Vec<TaskAttachment>> {
    attachment_service::list_attachments(&db, &task_id)
}

#[tauri::command]
pub fn list_attachment_counts(db: State<'_, Database>) -> AppResult<Vec<TaskAttachmentCount>> {
    attachment_service::list_attachment_counts(&db)
}

#[tauri::command]
pub fn create_attachment(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateAttachmentInput,
) -> AppResult<TaskAttachment> {
    let created = attachment_service::create_attachment(&db, input)?;
    emit_data_changed(&app, "tasks,attachments");
    Ok(created)
}

#[tauri::command]
pub fn update_attachment(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateAttachmentInput,
) -> AppResult<TaskAttachment> {
    let updated = attachment_service::update_attachment(&db, input)?;
    emit_data_changed(&app, "tasks,attachments");
    Ok(updated)
}

#[tauri::command]
pub fn delete_attachment(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<()> {
    attachment_service::delete_attachment(&db, &id)?;
    emit_data_changed(&app, "tasks,attachments");
    Ok(())
}

#[tauri::command]
pub fn reorder_attachments(
    app: AppHandle,
    db: State<'_, Database>,
    input: ReorderAttachmentsInput,
) -> AppResult<Vec<TaskAttachment>> {
    let reordered = attachment_service::reorder_attachments(&db, input)?;
    emit_data_changed(&app, "tasks,attachments");
    Ok(reordered)
}

#[tauri::command]
pub async fn pick_attachment_file(app: AppHandle) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.dialog().file().blocking_pick_file();
        let Some(file) = picked else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
        let text = path.to_string_lossy().to_string();
        let validated = attachment_service::validate_local_path(&text)?;
        attachment_service::validate_existing_resource_type(AttachmentKind::File, &validated)?;
        Ok(Some(validated))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn pick_attachment_folder(app: AppHandle) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.dialog().file().blocking_pick_folder();
        let Some(folder) = picked else {
            return Ok(None);
        };
        let path = folder
            .into_path()
            .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
        let text = path.to_string_lossy().to_string();
        let validated = attachment_service::validate_local_path(&text)?;
        attachment_service::validate_existing_resource_type(AttachmentKind::Folder, &validated)?;
        Ok(Some(validated))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub fn open_attachment(db: State<'_, Database>, id: String) -> AppResult<()> {
    let item = attachment_service::get_attachment(&db, &id)?
        .ok_or_else(|| AppError::NotFound("Attachment not found.".into()))?;

    match item.kind {
        AttachmentKind::Url => {
            let valid_url = attachment_service::validate_web_url(&item.target)?;
            open_with_os(&valid_url)
        }
        AttachmentKind::File => {
            let valid_path = attachment_service::validate_local_path(&item.target)?;
            attachment_service::validate_existing_resource_type(AttachmentKind::File, &valid_path)?;
            if !item.exists {
                return Err(AppError::Validation(
                    "File not found at the saved location. Use Relink to update it.".into(),
                ));
            }
            if item.unsafe_to_open {
                // Never execute scripts, executables, or shortcuts directly; reveal in Explorer instead.
                reveal_in_explorer(&valid_path)
            } else {
                open_with_os(&valid_path)
            }
        }
        AttachmentKind::Folder => {
            let valid_path = attachment_service::validate_local_path(&item.target)?;
            attachment_service::validate_existing_resource_type(
                AttachmentKind::Folder,
                &valid_path,
            )?;
            if !item.exists {
                return Err(AppError::Validation(
                    "Folder not found at the saved location. Use Relink to update it.".into(),
                ));
            }
            open_with_os(&valid_path)
        }
    }
}

#[tauri::command]
pub fn reveal_attachment(db: State<'_, Database>, id: String) -> AppResult<()> {
    let item = attachment_service::get_attachment(&db, &id)?
        .ok_or_else(|| AppError::NotFound("Attachment not found.".into()))?;
    if item.kind == AttachmentKind::Url {
        return open_with_os(&attachment_service::validate_web_url(&item.target)?);
    }
    let valid_path = attachment_service::validate_local_path(&item.target)?;
    if !item.exists {
        return Err(AppError::Validation(
            "Resource not found at the saved location.".into(),
        ));
    }
    reveal_in_explorer(&valid_path)
}

#[cfg(windows)]
fn open_with_os(target: &str) -> AppResult<()> {
    // Use explorer.exe for safe shell delegation without invoking cmd.exe.
    std::process::Command::new("explorer.exe")
        .arg(target)
        .spawn()
        .map_err(AppError::Io)?;
    Ok(())
}

#[cfg(not(windows))]
fn open_with_os(target: &str) -> AppResult<()> {
    let cmd = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(cmd)
        .arg(target)
        .spawn()
        .map_err(AppError::Io)?;
    Ok(())
}

#[cfg(windows)]
fn reveal_in_explorer(target: &str) -> AppResult<()> {
    std::process::Command::new("explorer.exe")
        .arg(format!("/select,{target}"))
        .spawn()
        .map_err(AppError::Io)?;
    Ok(())
}

#[cfg(not(windows))]
fn reveal_in_explorer(target: &str) -> AppResult<()> {
    let parent = std::path::Path::new(target)
        .parent()
        .and_then(|p| p.to_str())
        .unwrap_or(target);
    open_with_os(parent)
}
