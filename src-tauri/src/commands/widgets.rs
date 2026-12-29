use tauri::{AppHandle, Emitter, Manager, State};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::widget::{CreateWidgetInput, DesktopWidget, UpdateWidgetInput};
use crate::services::widget_service;

pub(super) fn notify_widgets_changed(app: &AppHandle) {
    crate::rebuild_tray_widgets_menu(app);
    let _ = app.emit("dewdrop://widgets-changed", ());
}

#[tauri::command]
pub fn list_widgets(db: State<'_, Database>) -> AppResult<Vec<DesktopWidget>> {
    widget_service::list_widgets(&db)
}

#[tauri::command]
pub fn get_widget(
    db: State<'_, Database>,
    id_or_label: String,
) -> AppResult<Option<DesktopWidget>> {
    widget_service::get_widget(&db, &id_or_label)
}

#[tauri::command]
pub async fn create_widget(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateWidgetInput,
) -> AppResult<DesktopWidget> {
    let open_now = input.visible.unwrap_or(true);
    let widget = widget_service::create_widget(&db, input)?;
    if open_now {
        if let Err(err) = crate::open_widget_window(&app, &widget) {
            let _ = widget_service::delete_widget(&db, &widget.id);
            return Err(err);
        }
    }
    notify_widgets_changed(&app);
    Ok(widget)
}

#[tauri::command]
pub fn sync_window_title(
    app: AppHandle,
    window: tauri::WebviewWindow,
    subject: String,
) -> AppResult<()> {
    let title = crate::platform::window_title::format_window_title(&app, Some(&subject));
    window
        .set_title(&title)
        .map_err(|err| AppError::Window(format!("Failed to set window title: {err}")))
}

#[tauri::command]
pub fn set_widget_dirty_state(
    window: tauri::WebviewWindow,
    dirty_registry: State<'_, crate::WidgetDirtyRegistry>,
    dirty: bool,
) {
    dirty_registry.set_dirty(window.label(), dirty);
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct NavigateToTaskPayload {
    task_id: String,
    list_id: String,
    widget_id: String,
}

#[tauri::command]
pub async fn focus_task_in_widget(
    app: AppHandle,
    db: State<'_, Database>,
    task_id: String,
    list_id: String,
) -> AppResult<DesktopWidget> {
    let widgets = widget_service::list_widgets(&db)?;
    let target = widgets
        .iter()
        .find(|w| w.visible && w.list_id.as_deref() == Some(list_id.as_str()))
        .or_else(|| {
            widgets
                .iter()
                .find(|w| w.list_id.as_deref() == Some(list_id.as_str()))
        })
        .or_else(|| widgets.iter().find(|w| w.id == "main"))
        .or_else(|| widgets.first())
        .cloned()
        .ok_or_else(|| AppError::NotFound("No desktop widget available".into()))?;

    let target = if !target.visible {
        let updated = widget_service::update_widget(
            &db,
            UpdateWidgetInput {
                id: target.id,
                visible: Some(true),
                ..Default::default()
            },
        )?;
        notify_widgets_changed(&app);
        updated
    } else {
        target
    };

    crate::open_widget_window(&app, &target)?;
    let _ = app.emit_to(
        target.window_label.as_str(),
        "dewdrop://navigate-to-task",
        NavigateToTaskPayload {
            task_id,
            list_id,
            widget_id: target.id.clone(),
        },
    );
    Ok(target)
}

pub fn hide_or_destroy_widget_window(app: &AppHandle, window_label: &str) {
    let lifecycle_state = app.try_state::<crate::WidgetLifecycleLock>();
    let _lifecycle_guard = lifecycle_state.as_ref().and_then(|l| l.guard.lock().ok());
    if let Some(window) = app.get_webview_window(window_label) {
        let is_dirty = app
            .try_state::<crate::WidgetDirtyRegistry>()
            .map(|r| r.is_dirty(window_label))
            .unwrap_or(false);
        if window_label == "main" {
            crate::hide_main_window(app);
        } else if is_dirty {
            let _ = window.hide();
        } else {
            let _ = window.destroy();
        }
    }
}

pub fn hide_all_widgets_shared(app: &AppHandle, db: &Database) -> AppResult<()> {
    for w in widget_service::list_widgets(db)? {
        widget_service::update_widget(
            db,
            UpdateWidgetInput {
                id: w.id,
                visible: Some(false),
                ..Default::default()
            },
        )?;
        hide_or_destroy_widget_window(app, &w.window_label);
    }
    notify_widgets_changed(app);
    Ok(())
}

#[tauri::command]
pub async fn update_widget(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateWidgetInput,
) -> AppResult<DesktopWidget> {
    let previous = widget_service::get_widget(&db, &input.id)?;
    let prev_mode = previous.as_ref().map(|p| p.window_mode);
    let prev_ct = previous.as_ref().map(|p| p.click_through);
    let updated = widget_service::update_widget(&db, input)?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        let title = crate::platform::window_title::resolve_widget_title(&app, Some(&db), &updated);
        let _ = window.set_title(&title);
        if updated.visible {
            if updated.window_label == "main" {
                crate::reveal_main_window(&app, false);
            } else {
                let _ = window.show();
            }
        } else {
            hide_or_destroy_widget_window(&app, &updated.window_label);
        }
        if prev_mode != Some(updated.window_mode) {
            if let Err(err) = crate::platform::window_mode::apply_window_mode_checked(
                &app,
                &updated.window_label,
                updated.window_mode,
            ) {
                // Native fallback forces Normal; persist Normal so native, DB, and UI agree.
                let _ = widget_service::update_widget(
                    &db,
                    UpdateWidgetInput {
                        id: updated.id.clone(),
                        window_mode: Some(crate::models::window_mode::WindowMode::Normal),
                        always_on_top: Some(false),
                        ..Default::default()
                    },
                );
                notify_widgets_changed(&app);
                return Err(err);
            }
        }
        if prev_ct != Some(updated.click_through) {
            if let Err(err) = crate::platform::window_mode::apply_click_through_checked(
                &app,
                &updated.window_label,
                updated.click_through,
            ) {
                // Roll back DB in BOTH directions so DB, native window, and frontend always agree.
                let _ = widget_service::update_widget(
                    &db,
                    UpdateWidgetInput {
                        id: updated.id.clone(),
                        click_through: Some(prev_ct.unwrap_or(false)),
                        ..Default::default()
                    },
                );
                notify_widgets_changed(&app);
                return Err(err);
            }
        }
    } else if updated.visible {
        let _ = crate::open_widget_window(&app, &updated);
    }
    if let Some(previous) = previous {
        super::recovery::changed(
            &app,
            &updated.window_label,
            super::recovery::Modes(previous.window_mode, previous.click_through),
            super::recovery::Modes(updated.window_mode, updated.click_through),
        );
    }
    notify_widgets_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn duplicate_widget(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<DesktopWidget> {
    let widget = widget_service::duplicate_widget(&db, &id)?;
    if let Err(err) = crate::open_widget_window(&app, &widget) {
        let _ = widget_service::delete_widget(&db, &widget.id);
        return Err(err);
    }
    notify_widgets_changed(&app);
    Ok(widget)
}

#[tauri::command]
pub async fn delete_widget(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<()> {
    let target = widget_service::get_widget(&db, &id)?
        .ok_or_else(|| AppError::NotFound(format!("Widget '{id}' not found.")))?;
    if let Some(debouncer) = app.try_state::<std::sync::Arc<crate::WindowBoundsDebouncer>>() {
        debouncer.cancel_widget(&target.window_label);
    }
    widget_service::delete_widget(&db, &id)?;
    if let Some(window) = app.get_webview_window(&target.window_label) {
        let _ = window.destroy();
    }
    notify_widgets_changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn show_widget(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<DesktopWidget> {
    let updated = widget_service::update_widget(
        &db,
        UpdateWidgetInput {
            id,
            visible: Some(true),
            ..Default::default()
        },
    )?;
    crate::open_widget_window(&app, &updated)?;
    notify_widgets_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn hide_widget(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<DesktopWidget> {
    let updated = widget_service::update_widget(
        &db,
        UpdateWidgetInput {
            id,
            visible: Some(false),
            ..Default::default()
        },
    )?;
    hide_or_destroy_widget_window(&app, &updated.window_label);
    notify_widgets_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn show_all_widgets(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    for w in widget_service::list_widgets(&db)? {
        let updated = widget_service::update_widget(
            &db,
            UpdateWidgetInput {
                id: w.id,
                visible: Some(true),
                ..Default::default()
            },
        )?;
        let _ = crate::open_widget_window(&app, &updated);
    }
    notify_widgets_changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn hide_all_widgets(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    hide_all_widgets_shared(&app, &db)
}

#[tauri::command]
pub async fn reset_widget_position(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<DesktopWidget> {
    let updated = widget_service::update_widget(
        &db,
        UpdateWidgetInput {
            id,
            clear_position: Some(true),
            visible: Some(true),
            ..Default::default()
        },
    )?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        let _ = window.center();
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let _ = crate::open_widget_window(&app, &updated);
    }
    notify_widgets_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn bring_all_widgets_into_view(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    for w in widget_service::list_widgets(&db)? {
        let updated = widget_service::update_widget(
            &db,
            UpdateWidgetInput {
                id: w.id,
                clear_position: Some(true),
                visible: Some(true),
                ..Default::default()
            },
        )?;
        if let Some(window) = app.get_webview_window(&updated.window_label) {
            let _ = window.center();
            let _ = window.show();
            crate::platform::window_mode::apply_window_mode_on_main_thread(
                &app,
                &updated.window_label,
                updated.window_mode,
            );
        } else {
            let _ = crate::open_widget_window(&app, &updated);
        }
    }
    notify_widgets_changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn bring_widget_to_front(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<DesktopWidget> {
    let updated = widget_service::update_widget(
        &db,
        UpdateWidgetInput {
            id,
            window_mode: Some(crate::models::window_mode::WindowMode::Normal),
            always_on_top: Some(false),
            visible: Some(true),
            ..Default::default()
        },
    )?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        let _ = window.show();
        let _ = window.unminimize();
        crate::platform::window_mode::apply_window_mode_on_main_thread(
            &app,
            &updated.window_label,
            crate::models::window_mode::WindowMode::Normal,
        );
        let _ = window.set_focus();
    } else {
        let _ = crate::open_widget_window(&app, &updated);
    }
    notify_widgets_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn reset_all_window_modes(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    // Preserve intentionally hidden widget/note visibility while resetting modes to Normal.
    for w in widget_service::list_widgets(&db)? {
        let updated = widget_service::update_widget(
            &db,
            UpdateWidgetInput {
                id: w.id,
                window_mode: Some(crate::models::window_mode::WindowMode::Normal),
                always_on_top: Some(false),
                ..Default::default()
            },
        )?;
        if app.get_webview_window(&updated.window_label).is_some() {
            crate::platform::window_mode::apply_window_mode_on_main_thread(
                &app,
                &updated.window_label,
                crate::models::window_mode::WindowMode::Normal,
            );
        }
    }
    let eligible_note_ids: Vec<String> = {
        let conn = db.lock()?;
        crate::services::note_service::list_all_notes_conn(&conn)?
            .into_iter()
            .filter(|n| n.deleted_at.is_none() && !n.archived)
            .map(|n| n.id)
            .collect()
    };
    for note_id in eligible_note_ids {
        if let Ok(updated_n) = crate::services::note_service::update_note(
            &db,
            crate::models::note::UpdateNoteInput {
                id: note_id,
                window_mode: Some(crate::models::window_mode::WindowMode::Normal),
                always_on_top: Some(false),
                ..Default::default()
            },
        ) {
            if app.get_webview_window(&updated_n.window_label).is_some() {
                crate::platform::window_mode::apply_window_mode_on_main_thread(
                    &app,
                    &updated_n.window_label,
                    crate::models::window_mode::WindowMode::Normal,
                );
            }
        }
    }
    notify_widgets_changed(&app);
    let _ = app.emit("dewdrop://notes-changed", ());
    Ok(())
}

/// Click-through-only recovery for Settings and the system tray.
pub fn disable_all_click_through_impl(app: &AppHandle, db: &Database) -> AppResult<()> {
    // Preserve intentionally hidden widget/note visibility while restoring interaction everywhere.
    let mut first_err: Option<AppError> = None;
    for w in widget_service::list_widgets(db)? {
        if app.get_webview_window(&w.window_label).is_some() {
            if let Err(err) = crate::platform::window_mode::apply_click_through_checked(
                app,
                &w.window_label,
                false,
            ) {
                if first_err.is_none() {
                    first_err = Some(err);
                }
                continue;
            }
        }
        let _ = widget_service::update_widget(
            db,
            UpdateWidgetInput {
                id: w.id,
                click_through: Some(false),
                ..Default::default()
            },
        );
    }
    let eligible_notes: Vec<(String, String)> = {
        let conn = db.lock()?;
        crate::services::note_service::list_all_notes_conn(&conn)?
            .into_iter()
            .filter(|n| n.deleted_at.is_none() && !n.archived)
            .map(|n| (n.id, n.window_label))
            .collect()
    };
    for (note_id, label) in eligible_notes {
        if app.get_webview_window(&label).is_some() {
            if let Err(err) =
                crate::platform::window_mode::apply_click_through_checked(app, &label, false)
            {
                if first_err.is_none() {
                    first_err = Some(err);
                }
                continue;
            }
        }
        let _ = crate::services::note_service::update_note(
            db,
            crate::models::note::UpdateNoteInput {
                id: note_id,
                click_through: Some(false),
                ..Default::default()
            },
        );
    }
    notify_widgets_changed(app);
    let _ = app.emit("dewdrop://notes-changed", ());
    if let Some(err) = first_err {
        return Err(err);
    }
    Ok(())
}

#[tauri::command]
pub async fn disable_all_click_through(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    disable_all_click_through_impl(&app, &db)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyBackgroundAllResult {
    pub preferences: crate::models::preferences::AppPreferences,
    pub widgets: Vec<DesktopWidget>,
}

#[tauri::command]
pub fn apply_background_to_all_widgets(
    app: AppHandle,
    db: State<'_, Database>,
    config: Option<crate::models::background::BackgroundConfig>,
) -> AppResult<ApplyBackgroundAllResult> {
    let (preferences, widgets) =
        widget_service::apply_background_to_all_widgets(&db, config.as_ref())?;
    let _ = app.emit("dewdrop://preferences-changed", ());
    notify_widgets_changed(&app);
    Ok(ApplyBackgroundAllResult {
        preferences,
        widgets,
    })
}
