use std::fs::{File, OpenOptions};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::insights::{InsightsQuery, InsightsReport};
use crate::services::insights_service;

fn unique_sibling_path(target: &Path, suffix: &str) -> AppResult<PathBuf> {
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let stem = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("dewdrop-export");
    Ok(parent.join(format!(".{stem}.{}.{suffix}", Uuid::new_v4())))
}

/// Streams output to a unique sibling temporary file, flushes and fsyncs it, then safely
/// replaces `target` so an interrupted write or failed replacement preserves any existing file.
pub fn write_file_atomically<F>(target: &Path, write_fn: F) -> AppResult<()>
where
    F: FnOnce(&mut BufWriter<File>) -> AppResult<()>,
{
    let tmp_path = unique_sibling_path(target, "tmp")?;
    let write_res = (|| -> AppResult<()> {
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)?;
        let mut writer = BufWriter::new(file);
        write_fn(&mut writer)?;
        writer.flush()?;
        writer.get_ref().sync_all()?;
        Ok(())
    })();
    if let Err(err) = write_res {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(err);
    }

    if !target.exists() {
        if let Err(err) = std::fs::rename(&tmp_path, target) {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(err.into());
        }
        return Ok(());
    }

    // Move existing destination to a unique backup first; if installing the new file fails,
    // restore the original destination before returning the error.
    let backup_path = unique_sibling_path(target, "bak")?;
    if let Err(err) = std::fs::rename(target, &backup_path) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(err.into());
    }
    match std::fs::rename(&tmp_path, target) {
        Ok(()) => {
            let _ = std::fs::remove_file(&backup_path);
            Ok(())
        }
        Err(err) => {
            let _ = std::fs::rename(&backup_path, target);
            let _ = std::fs::remove_file(&tmp_path);
            Err(err.into())
        }
    }
}

#[tauri::command]
pub fn get_insights_report(
    db: State<'_, Database>,
    query: InsightsQuery,
) -> AppResult<InsightsReport> {
    insights_service::get_insights_report(&db, query)
}

#[tauri::command]
pub async fn export_insights_csv(
    app: tauri::AppHandle,
    kind: String,
    query: InsightsQuery,
) -> AppResult<Option<String>> {
    let default_name = match kind.as_str() {
        "task_completions" => "dewdrop-task-completions.csv",
        "time_entries" => "dewdrop-time-entries.csv",
        "focus_sessions" => "dewdrop-focus-sessions.csv",
        _ => "dewdrop-daily-summary.csv",
    };
    let picker_app = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        picker_app
            .dialog()
            .file()
            .add_filter("CSV", &["csv"])
            .set_file_name(default_name)
            .blocking_save_file()
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
    let Some(file_path) = path else {
        return Ok(None);
    };
    let target = file_path
        .into_path()
        .map_err(|err| AppError::Validation(format!("Invalid export path: {err}")))?;

    let write_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = write_app.state::<Database>();
        write_file_atomically(&target, |writer| {
            insights_service::write_insights_csv(&db, &kind, query, writer)
        })?;
        Ok::<_, AppError>(Some(target.to_string_lossy().to_string()))
    })
    .await
    .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?
}

#[tauri::command]
pub async fn open_insights_window(app: tauri::AppHandle) -> AppResult<()> {
    crate::open_insights_window(&app).map_err(|err| AppError::Window(err.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("dewdrop-{name}-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn atomic_replace_overwrites_existing_file_without_leaving_temp_files() {
        let dir = temp_dir("csv-atomic-ok");
        let target = dir.join("report.csv");
        std::fs::write(&target, "old,data\n").expect("seed");

        write_file_atomically(&target, |w| {
            writeln!(w, "new,data")?;
            Ok(())
        })
        .expect("replace");

        assert_eq!(std::fs::read_to_string(&target).unwrap(), "new,data\n");
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name() != "report.csv")
            .collect();
        assert!(
            leftovers.is_empty(),
            "temp/backup files leaked: {leftovers:?}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn failed_write_preserves_existing_destination_and_cleans_up_temp() {
        let dir = temp_dir("csv-atomic-fail");
        let target = dir.join("report.csv");
        std::fs::write(&target, "original,content\n").expect("seed");

        let err = write_file_atomically(&target, |w| {
            writeln!(w, "partial,write")?;
            Err(AppError::Validation("simulated failure".into()))
        });
        assert!(err.is_err());
        assert_eq!(
            std::fs::read_to_string(&target).unwrap(),
            "original,content\n"
        );
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name() != "report.csv")
            .collect();
        assert!(leftovers.is_empty(), "temp files leaked: {leftovers:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn locked_destination_preserves_existing_content() {
        use std::os::windows::fs::OpenOptionsExt;

        let dir = temp_dir("csv-atomic-locked");
        let target = dir.join("locked.csv");
        std::fs::write(&target, "keep,me\n").expect("seed");

        // Share mode 0 denies rename/delete while open (simulates Excel holding the CSV open).
        let _lock = OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(0)
            .open(&target)
            .expect("lock file");

        let res = write_file_atomically(&target, |w| {
            writeln!(w, "replacement")?;
            Ok(())
        });
        assert!(res.is_err(), "expected failure while destination is locked");
        drop(_lock);
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "keep,me\n");
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name() != "locked.csv")
            .collect();
        assert!(leftovers.is_empty(), "temp files leaked: {leftovers:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
