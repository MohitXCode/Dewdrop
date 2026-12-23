use std::path::PathBuf;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::services::background_asset_service::{
    self, BackgroundDraftRegistry, ImportBackgroundImageResult, ManagedBackgroundAssetInfo,
};

pub fn backgrounds_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
        .join("backgrounds");
    Ok(dir)
}

#[tauri::command]
pub async fn pick_and_import_background_image(
    app: AppHandle,
    window: tauri::WebviewWindow,
) -> AppResult<Option<ImportBackgroundImageResult>> {
    let picker_app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .add_filter("Images", &["png", "jpg", "jpeg", "webp"])
            .blocking_pick_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path
        .into_path()
        .map_err(|err| AppError::Validation(format!("Invalid file path: {err}")))?;

    let bg_dir = backgrounds_dir(&app)?;
    let import_app = app.clone();
    let window_label = window.label().to_string();
    // Run validation, EXIF orientation, downscaling, and re-encoding off the UI thread.
    let result = tauri::async_runtime::spawn_blocking(move || {
        let db = import_app.state::<Database>();
        let res = background_asset_service::import_background_image_from_path(&db, &bg_dir, &path)?;
        if let Some(registry) = import_app.try_state::<BackgroundDraftRegistry>() {
            registry.mark_imported(&window_label, &res.asset.id, res.deduplicated);
        }
        Ok::<_, AppError>(res)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))??;

    let _ = app.emit("dewdrop://background-assets-changed", ());
    Ok(Some(result))
}

#[tauri::command]
pub async fn set_window_background_draft_assets(
    app: AppHandle,
    window: tauri::WebviewWindow,
    asset_ids: Vec<String>,
) -> AppResult<usize> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    let window_label = window.label().to_string();
    let removed = tauri::async_runtime::spawn_blocking(move || {
        let Some(registry) = app_clone.try_state::<BackgroundDraftRegistry>() else {
            return Ok::<_, AppError>(0);
        };
        let abandoned = registry.set_window_drafts(&window_label, &asset_ids);
        if abandoned.is_empty() {
            return Ok(0);
        }
        let db = app_clone.state::<Database>();
        registry.cleanup_abandoned_drafts(&db, &bg_dir, &abandoned)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))??;

    if removed > 0 {
        let _ = app.emit("dewdrop://background-assets-changed", ());
    }
    Ok(removed)
}

#[tauri::command]
pub async fn commit_window_background_draft(
    app: AppHandle,
    window: tauri::WebviewWindow,
    committed_asset_id: Option<String>,
) -> AppResult<usize> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    let window_label = window.label().to_string();
    let removed = tauri::async_runtime::spawn_blocking(move || {
        let Some(registry) = app_clone.try_state::<BackgroundDraftRegistry>() else {
            return Ok::<_, AppError>(0);
        };
        let abandoned = registry.commit_window_drafts(&window_label, committed_asset_id.as_deref());
        if abandoned.is_empty() {
            return Ok(0);
        }
        let db = app_clone.state::<Database>();
        registry.cleanup_abandoned_drafts(&db, &bg_dir, &abandoned)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))??;

    if removed > 0 {
        let _ = app.emit("dewdrop://background-assets-changed", ());
    }
    Ok(removed)
}

#[tauri::command]
pub async fn get_background_asset_data_url(app: AppHandle, asset_id: String) -> AppResult<String> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = app_clone.state::<Database>();
        background_asset_service::get_background_asset_data_url(&db, &bg_dir, &asset_id)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn list_managed_background_assets(
    app: AppHandle,
) -> AppResult<Vec<ManagedBackgroundAssetInfo>> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = app_clone.state::<Database>();
        background_asset_service::list_managed_background_assets(&db, &bg_dir)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn delete_background_asset(
    app: AppHandle,
    asset_id: String,
    active_draft_asset_ids: Option<Vec<String>>,
) -> AppResult<()> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    let mut drafts = active_draft_asset_ids.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(registry) = app_clone.try_state::<BackgroundDraftRegistry>() {
            drafts.extend(registry.all_active_draft_ids());
        }
        let db = app_clone.state::<Database>();
        background_asset_service::delete_background_asset(&db, &bg_dir, &asset_id, &drafts)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))??;
    let _ = app.emit("dewdrop://background-assets-changed", ());
    Ok(())
}

#[tauri::command]
pub async fn cleanup_unused_background_assets(
    app: AppHandle,
    active_draft_asset_ids: Option<Vec<String>>,
) -> AppResult<usize> {
    let bg_dir = backgrounds_dir(&app)?;
    let app_clone = app.clone();
    let mut drafts = active_draft_asset_ids.unwrap_or_default();
    let removed = tauri::async_runtime::spawn_blocking(move || {
        if let Some(registry) = app_clone.try_state::<BackgroundDraftRegistry>() {
            drafts.extend(registry.all_active_draft_ids());
        }
        let db = app_clone.state::<Database>();
        background_asset_service::cleanup_unused_background_assets(&db, &bg_dir, &drafts)
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))??;
    let _ = app.emit("dewdrop://background-assets-changed", ());
    Ok(removed)
}
