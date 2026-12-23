use std::path::PathBuf;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::{AppError, AppResult};
use crate::services::backup_service::{self, BackupPreview, ImportMode, ImportSummary};
use crate::services::reminder_scheduler::ReminderScheduler;

#[tauri::command]
pub fn export_backup_json(
    app: AppHandle,
    db: State<'_, Database>,
    include_background_images: Option<bool>,
) -> AppResult<Option<String>> {
    let path = app
        .dialog()
        .file()
        .set_file_name("dewdrop-backup.json")
        .add_filter("Dewdrop Backup (JSON)", &["json"])
        .blocking_save_file();

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let bg_dir = crate::commands::backgrounds::backgrounds_dir(&app)?;
    let json = backup_service::export_json_with_options(
        &db,
        Some(&bg_dir),
        &app.package_info().version.to_string(),
        include_background_images.unwrap_or(false),
    )?;
    crate::commands::insights::write_file_atomically(&resolved, |writer| {
        use std::io::Write;
        writer.write_all(json.as_bytes())?;
        Ok(())
    })?;
    Ok(Some(resolved.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn export_backup_markdown(
    app: AppHandle,
    db: State<'_, Database>,
) -> AppResult<Option<String>> {
    let markdown = backup_service::export_markdown(&db)?;
    let path = app
        .dialog()
        .file()
        .set_file_name("dewdrop-tasks.md")
        .add_filter("Markdown", &["md"])
        .blocking_save_file();

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    std::fs::write(&resolved, markdown)?;
    Ok(Some(resolved.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn pick_and_preview_backup(app: AppHandle) -> AppResult<Option<BackupPreview>> {
    let path = app
        .dialog()
        .file()
        .add_filter("Dewdrop Backup (JSON)", &["json"])
        .blocking_pick_file();

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    backup_service::preview_backup_file(&resolved).map(Some)
}

#[tauri::command]
pub fn import_backup_file(
    app: AppHandle,
    db: State<'_, Database>,
    scheduler: State<'_, ReminderScheduler>,
    file_path: String,
    mode: ImportMode,
    activate_reminders: Option<bool>,
) -> AppResult<ImportSummary> {
    let raw = std::fs::read_to_string(PathBuf::from(&file_path))?;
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
