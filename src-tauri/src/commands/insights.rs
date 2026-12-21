use tauri::State;
use tauri_plugin_dialog::DialogExt;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::insights::{InsightsQuery, InsightsReport};
use crate::services::insights_service;

#[tauri::command]
pub fn get_insights_report(
    db: State<'_, Database>,
    query: InsightsQuery,
) -> AppResult<InsightsReport> {
    insights_service::get_insights_report(&db, query)
}

#[tauri::command]
pub fn export_insights_csv(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    kind: String,
    query: InsightsQuery,
) -> AppResult<Option<String>> {
    let csv = insights_service::export_insights_csv(&db, &kind, query)?;
    let default_name = match kind.as_str() {
        "task_completions" => "dewdrop-task-completions.csv",
        "time_entries" => "dewdrop-time-entries.csv",
        "focus_sessions" => "dewdrop-focus-sessions.csv",
        _ => "dewdrop-daily-summary.csv",
    };
    let path = app
        .dialog()
        .file()
        .add_filter("CSV", &["csv"])
        .set_file_name(default_name)
        .blocking_save_file();
    let Some(file_path) = path else {
        return Ok(None);
    };
    let target = file_path
        .into_path()
        .map_err(|err| AppError::Validation(format!("Invalid export path: {err}")))?;
    std::fs::write(&target, csv.as_bytes())?;
    Ok(Some(target.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn open_insights_window(app: tauri::AppHandle) -> AppResult<()> {
    crate::open_insights_window(&app).map_err(|err| AppError::Window(err.to_string()))
}
