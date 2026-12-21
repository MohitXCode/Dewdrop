use tauri::{AppHandle, State};

use crate::database::Database;
use crate::emit_data_changed;
use crate::models::error::AppResult;
use crate::models::tag::{CreateTagInput, SetTaskTagsInput, Tag, TaskTagLink, UpdateTagInput};
use crate::services::tag_service;

#[tauri::command]
pub fn list_tags(db: State<'_, Database>) -> AppResult<Vec<Tag>> {
    tag_service::list_tags(&db)
}

#[tauri::command]
pub fn list_task_tags(db: State<'_, Database>) -> AppResult<Vec<TaskTagLink>> {
    tag_service::list_task_tags(&db)
}

#[tauri::command]
pub fn create_tag(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateTagInput,
) -> AppResult<Tag> {
    let created = tag_service::create_tag(&db, input)?;
    emit_data_changed(&app, "tags");
    Ok(created)
}

#[tauri::command]
pub fn update_tag(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateTagInput,
) -> AppResult<Tag> {
    let updated = tag_service::update_tag(&db, input)?;
    emit_data_changed(&app, "tags");
    Ok(updated)
}

#[tauri::command]
pub fn delete_tag(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<()> {
    tag_service::delete_tag(&db, &id)?;
    emit_data_changed(&app, "tags");
    Ok(())
}

#[tauri::command]
pub fn set_task_tags(
    app: AppHandle,
    db: State<'_, Database>,
    input: SetTaskTagsInput,
) -> AppResult<Vec<TaskTagLink>> {
    let links = tag_service::set_task_tags(&db, input)?;
    emit_data_changed(&app, "tags");
    Ok(links)
}
