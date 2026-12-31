use std::sync::Mutex;
use std::time::Duration;

use crate::database::Database;
use crate::models::{
    error::{AppError, AppResult},
    note::UpdateNoteInput,
    widget::UpdateWidgetInput,
    window_mode::WindowMode,
};
use crate::platform::window_mode::{apply_click_through_checked, apply_window_mode_checked};
use crate::services::{note_service, widget_service};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Modes(pub WindowMode, pub bool);

#[derive(Debug, PartialEq)]
struct Change {
    mode: Option<WindowMode>,
    interactive: bool,
}

impl Change {
    fn activation(before: Modes, after: Modes) -> Option<Self> {
        let mode = (after.0 == WindowMode::Desktop && before.0 != after.0).then_some(before.0);
        let interactive = !before.1 && after.1;
        (mode.is_some() || interactive).then_some(Self { mode, interactive })
    }
}

struct Pending {
    popup: String,
    target: String,
    change: Change,
}

// Only the current, independently clickable recovery window may consume its action.
static PENDING: Mutex<Option<Pending>> = Mutex::new(None);

fn take(label: &str) -> Option<Pending> {
    let mut slot = PENDING.lock().ok()?;
    if slot.as_ref()?.popup == label {
        slot.take()
    } else {
        None
    }
}

pub fn changed(app: &AppHandle, label: &str, before: Modes, after: Modes) {
    if before == after {
        return;
    }
    let change = Change::activation(before, after);
    let old = {
        let mut slot = PENDING.lock().unwrap_or_else(|e| e.into_inner());
        if change.is_some() || slot.as_ref().is_some_and(|p| p.target == label) {
            slot.take()
        } else {
            None
        }
    };
    if let Some(win) = old.and_then(|p| app.get_webview_window(&p.popup)) {
        let _ = win.destroy();
    }
    let Some(change) = change else { return };
    let Some(target) = app.get_webview_window(label) else {
        return;
    };
    if !target.is_visible().unwrap_or(false) {
        return;
    }
    let popup = format!("mode-undo-{}", uuid::Uuid::new_v4());
    let kind = if change.interactive {
        "click"
    } else {
        "desktop"
    };
    let result = tauri::WebviewWindowBuilder::new(
        app,
        &popup,
        tauri::WebviewUrl::App(format!("index.html?view=mode-undo&kind={kind}").into()),
    )
    .title("Dewdrop — Undo window mode")
    .inner_size(336., 72.)
    .center()
    .decorations(false)
    .resizable(false)
    .shadow(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .visible(false)
    .build();
    let win = match result {
        Ok(win) => win,
        Err(err) => {
            eprintln!("Could not create window mode undo: {err}");
            return;
        }
    };
    if let Ok(Some(monitor)) = target.current_monitor() {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let x =
            area.position.x + ((area.size.width as i32 - (336. * scale).round() as i32) / 2).max(0);
        let y = area.position.y + (area.size.height as i32 - (96. * scale).round() as i32).max(0);
        let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
    }
    let previous = PENDING
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .replace(Pending {
            popup: popup.clone(),
            target: label.to_owned(),
            change,
        });
    if let Some(old) = previous.and_then(|p| app.get_webview_window(&p.popup)) {
        let _ = old.destroy();
    }
    let _ = win.show();
    // Also clean up if the renderer never starts or is suspended.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(6));
        if take(&popup).is_some() {
            let _ = win.destroy();
        }
    });
}

#[tauri::command]
pub async fn finish_mode_undo(window: WebviewWindow, undo: bool) -> AppResult<()> {
    let Some(pending) = take(window.label()) else {
        return Ok(());
    };
    let app = window.app_handle();
    let result = if undo {
        restore(app, &pending.target, pending.change)
    } else {
        Ok(())
    };
    if let Err(ref err) = result {
        let _ = app.emit("dewdrop://click-through-recovery-error", err.to_string());
    }
    let _ = window.destroy();
    result
}

fn restore(app: &AppHandle, label: &str, change: Change) -> AppResult<()> {
    let db = app.state::<Database>();
    let note = label.starts_with("note-");
    let (id, current, visible) = if note {
        let Some(n) = note_service::get_note(&db, label)? else {
            return Ok(());
        };
        if n.archived || n.deleted_at.is_some() {
            return Ok(());
        }
        (n.id, Modes(n.window_mode, n.click_through), n.visible)
    } else {
        let Some(w) = widget_service::get_widget(&db, label)? else {
            return Ok(());
        };
        (w.id, Modes(w.window_mode, w.click_through), w.visible)
    };
    let mode = change.mode.filter(|_| current.0 == WindowMode::Desktop);
    let click_through = (current.1 && change.interactive).then_some(false);
    let win = app.get_webview_window(label);
    if win.is_some() {
        if click_through.is_some() {
            apply_click_through_checked(app, label, false)?;
        }
        if let Some(m) = mode {
            apply_window_mode_checked(app, label, m)?;
        }
    }
    if mode.is_some() || click_through.is_some() {
        if note {
            note_service::update_note(
                &db,
                UpdateNoteInput {
                    id,
                    window_mode: mode,
                    click_through,
                    ..Default::default()
                },
            )?;
            super::notes::notify_notes_changed(app);
        } else {
            widget_service::update_widget(
                &db,
                UpdateWidgetInput {
                    id,
                    window_mode: mode,
                    click_through,
                    ..Default::default()
                },
            )?;
            super::widgets::notify_widgets_changed(app);
        }
    }
    if let Some(win) =
        win.filter(|w| visible && change.mode.is_some() && w.is_visible().unwrap_or(false))
    {
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
    Ok(())
}

pub fn restore_all(app: &AppHandle) {
    let app = app.clone();
    // Checked window operations wait for the UI thread, so never run them in a hotkey callback.
    tauri::async_runtime::spawn_blocking(move || {
        let pending = PENDING.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(win) = pending.and_then(|p| app.get_webview_window(&p.popup)) {
            let _ = win.destroy();
        }
        if let Err(err) = restore_windows(&app) {
            let _ = app.emit(
                "dewdrop://click-through-recovery-error",
                format!("Could not restore all windows: {err}"),
            );
        }
    });
}

fn restore_windows(app: &AppHandle) -> AppResult<()> {
    let db = app.state::<Database>();
    let mut labels: Vec<_> = widget_service::list_widgets(&db)?
        .into_iter()
        .map(|w| w.window_label)
        .collect();
    {
        let conn = db.lock()?;
        labels.extend(
            note_service::list_all_notes_conn(&conn)?
                .into_iter()
                .filter(|n| !n.archived && n.deleted_at.is_none())
                .map(|n| n.window_label),
        );
    }
    let mut first: Option<AppError> = None;
    for label in labels {
        if let Err(err) = restore(
            app,
            &label,
            Change {
                mode: Some(WindowMode::Normal),
                interactive: true,
            },
        ) {
            first.get_or_insert(err);
        }
    }
    first.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use WindowMode::*;
    #[test]
    fn undo_only_reverts_the_newly_enabled_mode() {
        assert_eq!(
            Change::activation(Modes(AlwaysOnTop, true), Modes(Desktop, true)),
            Some(Change {
                mode: Some(AlwaysOnTop),
                interactive: false
            })
        );
        assert_eq!(
            Change::activation(Modes(Desktop, false), Modes(Desktop, true)),
            Some(Change {
                mode: None,
                interactive: true
            })
        );
        assert_eq!(
            Change::activation(Modes(Desktop, true), Modes(Normal, false)),
            None
        );
        assert_eq!(
            Change::activation(Modes(Normal, false), Modes(AlwaysOnTop, false)),
            None
        );
    }
}
