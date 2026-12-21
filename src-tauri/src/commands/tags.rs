use tauri::State;

use crate::database::Database;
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
pub fn create_tag(db: State<'_, Database>, input: CreateTagInput) -> AppResult<Tag> {
    tag_service::create_tag(&db, input)
}

#[tauri::command]
pub fn update_tag(db: State<'_, Database>, input: UpdateTagInput) -> AppResult<Tag> {
    tag_service::update_tag(&db, input)
}

#[tauri::command]
pub fn delete_tag(db: State<'_, Database>, id: String) -> AppResult<()> {
    tag_service::delete_tag(&db, &id)
}

#[tauri::command]
pub fn set_task_tags(
    db: State<'_, Database>,
    input: SetTaskTagsInput,
) -> AppResult<Vec<TaskTagLink>> {
    tag_service::set_task_tags(&db, input)
}
