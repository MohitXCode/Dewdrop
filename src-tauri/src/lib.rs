mod commands;
mod database;
mod models;
mod services;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow, WindowEvent,
};

use crate::database::Database;
use crate::models::preferences::UpdatePreferencesInput;
use crate::services::preferences_service;

const DB_FILENAME: &str = "dewdrop.db";
const TRAY_MENU_TOGGLE: &str = "toggle_window";
const TRAY_MENU_QUIT: &str = "quit_app";
const MIN_VALID_WINDOW_COORD: i32 = -10_000;

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        if is_visible {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle_item = MenuItem::with_id(
        app,
        TRAY_MENU_TOGGLE,
        "Show / Hide Dewdrop",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, TRAY_MENU_QUIT, "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Dewdrop")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            TRAY_MENU_TOGGLE => toggle_main_window(app),
            TRAY_MENU_QUIT => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

fn restore_window_state(window: &WebviewWindow, db: &Database) {
    let Ok(prefs) = preferences_service::get_preferences(db) else {
        return;
    };

    let _ = window.set_always_on_top(prefs.always_on_top);
    let _ = window.set_size(Size::Physical(PhysicalSize::new(
        prefs.window_width,
        prefs.window_height,
    )));

    if let (Some(x), Some(y)) = (prefs.window_x, prefs.window_y) {
        if x > MIN_VALID_WINDOW_COORD && y > MIN_VALID_WINDOW_COORD {
            let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
        }
    }
}

fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }

    let db = window.state::<Database>();
    match event {
        WindowEvent::Moved(pos)
            if pos.x > MIN_VALID_WINDOW_COORD && pos.y > MIN_VALID_WINDOW_COORD =>
        {
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    window_x: Some(pos.x),
                    window_y: Some(pos.y),
                    ..Default::default()
                },
            );
        }
        WindowEvent::Resized(size) if size.width > 0 && size.height > 0 => {
            let _ = preferences_service::update_preferences(
                &db,
                UpdatePreferencesInput {
                    window_width: Some(size.width),
                    window_height: Some(size.height),
                    ..Default::default()
                },
            );
        }
        WindowEvent::Destroyed => {
            window.app_handle().exit(0);
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join(DB_FILENAME);
            let db =
                Database::open(&db_path).map_err(|err| std::io::Error::other(err.to_string()))?;

            if let Some(window) = app.get_webview_window("main") {
                restore_window_state(&window, &db);
            }

            app.manage(db);
            setup_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(handle_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::tasks::list_tasks,
            commands::tasks::create_task,
            commands::tasks::update_task,
            commands::tasks::delete_task,
            commands::tasks::reorder_tasks,
            commands::preferences::get_preferences,
            commands::preferences::update_preferences,
            commands::window::hide_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Dewdrop");
}
