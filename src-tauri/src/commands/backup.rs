use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::{AppError, AppResult};
use crate::services::backup_service::{
    self, BackupPreview, ImportMode, ImportSummary, PendingBackupSelectionState,
};
use crate::services::reminder_scheduler::ReminderScheduler;

#[tauri::command]
pub async fn export_backup_json(
    app: AppHandle,
    include_background_images: Option<bool>,
) -> AppResult<Option<String>> {
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .set_file_name("dewdrop-backup.json")
            .add_filter("Dewdrop Backup (JSON)", &["json"])
            .blocking_save_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let bg_dir = crate::commands::backgrounds::backgrounds_dir(&app)?;
    let write_app = app.clone();
    let include_images = include_background_images.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let db = write_app.state::<Database>();
        let json = backup_service::export_json_with_options(
            &db,
            Some(&bg_dir),
            &write_app.package_info().version.to_string(),
            include_images,
        )?;
        crate::commands::insights::write_file_atomically(&resolved, |writer| {
            use std::io::Write;
            writer.write_all(json.as_bytes())?;
            Ok(())
        })?;
        Ok::<_, AppError>(Some(resolved.to_string_lossy().to_string()))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn export_backup_markdown(app: AppHandle) -> AppResult<Option<String>> {
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .set_file_name("dewdrop-tasks.md")
            .add_filter("Markdown", &["md"])
            .blocking_save_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let write_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = write_app.state::<Database>();
        let markdown = backup_service::export_markdown(&db)?;
        crate::commands::insights::write_file_atomically(&resolved, |writer| {
            use std::io::Write;
            writer.write_all(markdown.as_bytes())?;
            Ok(())
        })?;
        Ok::<_, AppError>(Some(resolved.to_string_lossy().to_string()))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn pick_and_preview_backup(app: AppHandle) -> AppResult<Option<BackupPreview>> {
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .add_filter("Dewdrop Backup (JSON)", &["json"])
            .blocking_pick_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;

    let Some(file_path) = path else {
        app.state::<PendingBackupSelectionState>().clear();
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let state_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (mut preview, sha256) = backup_service::preview_backup_file_with_hash(&resolved)?;
        let token = state_app
            .state::<PendingBackupSelectionState>()
            .register(resolved, sha256)?;
        preview.import_token = token;
        Ok(Some(preview))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub fn clear_pending_backup_selection(pending: State<'_, PendingBackupSelectionState>) {
    pending.clear();
}

#[tauri::command]
pub fn import_backup_file(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    pending: State<'_, PendingBackupSelectionState>,
    import_token: String,
    mode: ImportMode,
    activate_reminders: Option<bool>,
) -> AppResult<ImportSummary> {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?
        .as_millis() as i64;
    let (resolved_path, expected_sha256) = pending.consume_matching(&import_token, now_ms)?;
    let raw = backup_service::read_and_verify_pending_backup(&resolved_path, &expected_sha256)?;
    let recovery_dir = app
        .path()
        .app_data_dir()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
        .join("backups");
    let bg_dir = crate::commands::backgrounds::backgrounds_dir(&app)?;
    let summary = backup_service::import_backup_from_str_with_assets(
        &db,
        Some(&bg_dir),
        &raw,
        mode,
        Some(&recovery_dir),
        &app.package_info().version.to_string(),
        activate_reminders.unwrap_or(false),
    )?;
    scheduler.notify();
    crate::rebuild_tray_widgets_menu(&app);
    emit_data_changed(&app, "backup");
    let _ = app.emit("dewdrop://widgets-changed", ());
    let _ = app.emit("dewdrop://background-assets-changed", ());
    Ok(summary)
}
