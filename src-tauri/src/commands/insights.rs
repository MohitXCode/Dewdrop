use std::fs::File;
use std::io::BufWriter;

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

    // Stream directly to disk so large exports never buffer the entire CSV in RAM.
    let tmp_path = target.with_extension("csv.tmp");
    let result = (|| -> AppResult<()> {
        let file = File::create(&tmp_path)?;
        let mut writer = BufWriter::new(file);
        insights_service::write_insights_csv(&db, &kind, query, &mut writer)?;
        use std::io::Write;
        writer.flush()?;
        Ok(())
    })();
    if let Err(err) = result {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(err);
    }
    if target.exists() {
        let _ = std::fs::remove_file(&target);
    }
    std::fs::rename(&tmp_path, &target)?;
    Ok(Some(target.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn open_insights_window(app: tauri::AppHandle) -> AppResult<()> {
    crate::open_insights_window(&app).map_err(|err| AppError::Window(err.to_string()))
}
