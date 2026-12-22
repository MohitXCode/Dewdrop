use tauri::{AppHandle, Emitter, Manager, State};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::widget::{CreateWidgetInput, DesktopWidget, UpdateWidgetInput};
use crate::services::widget_service;

fn notify_widgets_changed(app: &AppHandle) {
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
pub async fn update_widget(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateWidgetInput,
) -> AppResult<DesktopWidget> {
    let updated = widget_service::update_widget(&db, input)?;
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        let _ = window.set_always_on_top(updated.always_on_top);
        let _ = window.set_title(&updated.name);
        if updated.visible {
            let _ = window.show();
        } else {
            let _ = window.hide();
        }
    } else if updated.visible {
        let _ = crate::open_widget_window(&app, &updated);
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
    if let Some(window) = app.get_webview_window(&updated.window_label) {
        let _ = window.hide();
    }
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
    for w in widget_service::list_widgets(&db)? {
        let _ = widget_service::update_widget(
            &db,
            UpdateWidgetInput {
                id: w.id,
                visible: Some(false),
                ..Default::default()
            },
        );
        if let Some(window) = app.get_webview_window(&w.window_label) {
            let _ = window.hide();
        }
    }
    notify_widgets_changed(&app);
    Ok(())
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
        } else {
            let _ = crate::open_widget_window(&app, &updated);
        }
    }
    notify_widgets_changed(&app);
    Ok(())
}
