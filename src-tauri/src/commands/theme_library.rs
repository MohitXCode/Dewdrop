use std::path::PathBuf;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::commands::backgrounds::backgrounds_dir;
use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::{AppError, AppResult};
use crate::models::theme_library::{
    AppearancePreset, AppearanceSnapshot, DewthemeImportPreview, FavoriteAppearance,
    RecentAppearance, ThemeConflictResolution, WorkspaceTheme,
};
use crate::services::theme_library_service::{
    self, PersonalizationLibraryState, WorkspaceApplyResult, WorkspaceSnapshotPayload,
};

#[tauri::command]
pub fn get_personalization_library_state(
    db: State<'_, Database>,
) -> AppResult<PersonalizationLibraryState> {
    theme_library_service::get_library_state(&db)
}

#[tauri::command]
pub fn save_appearance_preset(
    app: AppHandle,
    db: State<'_, Database>,
    name: String,
    description: Option<String>,
    author: Option<String>,
    snapshot: AppearanceSnapshot,
    is_favorite: Option<bool>,
) -> AppResult<AppearancePreset> {
    let preset = theme_library_service::save_preset(
        &db,
        &name,
        description.as_deref(),
        author.as_deref(),
        &snapshot,
        is_favorite.unwrap_or(false),
    )?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(preset)
}

#[tauri::command]
pub fn update_appearance_preset(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    name: Option<String>,
    description: Option<String>,
    snapshot: Option<AppearanceSnapshot>,
) -> AppResult<AppearancePreset> {
    let preset = theme_library_service::update_preset(
        &db,
        &id,
        name.as_deref(),
        description.as_deref(),
        snapshot.as_ref(),
    )?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(preset)
}

#[tauri::command]
pub fn duplicate_appearance_preset(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<AppearancePreset> {
    let preset = theme_library_service::duplicate_preset(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(preset)
}

#[tauri::command]
pub fn delete_appearance_preset(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<()> {
    theme_library_service::delete_preset(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn toggle_favorite_appearance_preset(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<bool> {
    let next = theme_library_service::toggle_favorite_preset(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(next)
}

#[tauri::command]
pub fn add_favorite_appearance(
    app: AppHandle,
    db: State<'_, Database>,
    label: String,
    preset_id: Option<String>,
    snapshot: AppearanceSnapshot,
) -> AppResult<FavoriteAppearance> {
    let fav = theme_library_service::add_favorite_appearance(
        &db,
        &label,
        preset_id.as_deref(),
        &snapshot,
    )?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(fav)
}

#[tauri::command]
pub fn remove_favorite_appearance(
    app: AppHandle,
    db: State<'_, Database>,
    id_or_fingerprint: String,
) -> AppResult<()> {
    theme_library_service::remove_favorite_appearance(&db, &id_or_fingerprint)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn record_recent_appearance(
    app: AppHandle,
    db: State<'_, Database>,
    label: String,
    snapshot: AppearanceSnapshot,
) -> AppResult<RecentAppearance> {
    let rec = theme_library_service::record_recent_appearance(&db, &label, &snapshot)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(rec)
}

#[tauri::command]
pub fn remove_recent_appearance(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<()> {
    theme_library_service::remove_recent_appearance(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn clear_recent_appearances(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    theme_library_service::clear_recent_appearances(&db)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn promote_recent_to_preset(
    app: AppHandle,
    db: State<'_, Database>,
    recent_id: String,
    name: String,
) -> AppResult<AppearancePreset> {
    let preset = theme_library_service::promote_recent_to_preset(&db, &recent_id, &name)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(preset)
}

#[tauri::command]
pub fn apply_appearance_to_targets(
    app: AppHandle,
    db: State<'_, Database>,
    snapshot: AppearanceSnapshot,
    scope: String,
    widget_ids: Option<Vec<String>>,
    note_ids: Option<Vec<String>>,
) -> AppResult<()> {
    theme_library_service::apply_appearance_to_targets(
        &db,
        &snapshot,
        &scope,
        &widget_ids.unwrap_or_default(),
        &note_ids.unwrap_or_default(),
    )?;
    emit_data_changed(&app, "preferences");
    let _ = app.emit("dewdrop://widgets-changed", ());
    let _ = app.emit("dewdrop://notes-changed", ());
    Ok(())
}

#[tauri::command]
pub fn save_workspace_theme(
    app: AppHandle,
    db: State<'_, Database>,
    name: String,
    description: Option<String>,
) -> AppResult<WorkspaceTheme> {
    let ws = theme_library_service::save_workspace_theme(&db, &name, description.as_deref())?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(ws)
}

#[tauri::command]
pub fn rename_workspace_theme(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    name: String,
) -> AppResult<()> {
    theme_library_service::rename_workspace_theme(&db, &id, &name)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn duplicate_workspace_theme(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<WorkspaceTheme> {
    let ws = theme_library_service::duplicate_workspace_theme(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(ws)
}

#[tauri::command]
pub fn delete_workspace_theme(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<()> {
    theme_library_service::delete_workspace_theme(&db, &id)?;
    let _ = app.emit("dewdrop://library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn apply_workspace_theme(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<WorkspaceApplyResult> {
    let res = theme_library_service::apply_workspace_theme(&db, &id)?;
    emit_data_changed(&app, "preferences");
    let _ = app.emit("dewdrop://widgets-changed", ());
    let _ = app.emit("dewdrop://notes-changed", ());
    Ok(res)
}

#[tauri::command]
pub fn restore_workspace_snapshot(
    app: AppHandle,
    db: State<'_, Database>,
    snapshot: WorkspaceSnapshotPayload,
) -> AppResult<()> {
    theme_library_service::restore_workspace_snapshot(&db, &snapshot)?;
    emit_data_changed(&app, "preferences");
    let _ = app.emit("dewdrop://widgets-changed", ());
    let _ = app.emit("dewdrop://notes-changed", ());
    Ok(())
}

#[tauri::command]
pub async fn export_theme_file(
    app: AppHandle,
    preset_id: String,
    suggested_name: Option<String>,
) -> AppResult<Option<String>> {
    let file_name = format!(
        "{}.dewtheme",
        suggested_name
            .as_deref()
            .unwrap_or("dewdrop-theme")
            .trim()
            .replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "-")
    );
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .set_file_name(&file_name)
            .add_filter("Dewdrop Theme", &["dewtheme"])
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
    let bg_dir = backgrounds_dir(&app)?;
    let write_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = write_app.state::<Database>();
        let json =
            theme_library_service::export_preset_to_dewtheme_str(&db, Some(&bg_dir), &preset_id)?;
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
pub async fn pick_and_preview_theme_file(
    app: AppHandle,
) -> AppResult<Option<(String, DewthemeImportPreview)>> {
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .add_filter("Dewdrop Theme", &["dewtheme"])
            .blocking_pick_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;

    let Some(file_path) = path else {
        return Ok(None);
    };
    let resolved = file_path
        .into_path()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let read_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = read_app.state::<Database>();
        let raw = std::fs::read_to_string(&resolved)?;
        let preview = theme_library_service::preview_dewtheme_str(&db, &raw)?;
        Ok::<_, AppError>(Some((resolved.to_string_lossy().to_string(), preview)))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub fn import_theme_file(
    app: AppHandle,
    db: State<'_, Database>,
    file_path: String,
    resolution: ThemeConflictResolution,
) -> AppResult<Option<AppearancePreset>> {
    let bg_dir = backgrounds_dir(&app)?;
    let raw = std::fs::read_to_string(PathBuf::from(&file_path))?;
    let imported =
        theme_library_service::import_dewtheme_str(&db, Some(&bg_dir), &raw, resolution)?;
    if imported.is_some() {
        let _ = app.emit("dewdrop://library-changed", ());
        let _ = app.emit("dewdrop://background-assets-changed", ());
    }
    Ok(imported)
}
