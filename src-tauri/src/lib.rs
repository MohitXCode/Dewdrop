mod commands;
mod database;
mod models;
mod services;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{Effect, EffectState, EffectsBuilder};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow,
    WindowEvent,
};
#[cfg(target_os = "macos")]
use tauri_plugin_autostart::MacosLauncher;
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{
    AppPreferences, UpdatePreferencesInput, DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH,
};
use crate::services::preferences_service;

const DB_FILENAME: &str = "dewdrop.db";
const TRAY_MENU_TOGGLE: &str = "toggle_window";
const TRAY_MENU_QUIT: &str = "quit_app";
const MIN_VALID_WINDOW_COORD: i32 = -10_000;
const MIN_VISIBLE_WINDOW_PX: i32 = 48;
const WINDOW_SAVE_DEBOUNCE_MS: u64 = 400;

#[derive(Debug, Default)]
struct PendingBounds {
    x: Option<i32>,
    y: Option<i32>,
    width: Option<u32>,
    height: Option<u32>,
}

struct WindowBoundsDebouncer {
    pending: Mutex<PendingBounds>,
    generation: AtomicU64,
    worker_running: AtomicBool,
}

impl WindowBoundsDebouncer {
    fn new() -> Self {
        Self {
            pending: Mutex::new(PendingBounds::default()),
            generation: AtomicU64::new(0),
            worker_running: AtomicBool::new(false),
        }
    }

    fn record_move(&self, app: &AppHandle, x: i32, y: i32) {
        if let Ok(mut pending) = self.pending.lock() {
            pending.x = Some(x);
            pending.y = Some(y);
        }
        self.schedule_flush(app);
    }

    fn record_resize(&self, app: &AppHandle, width: u32, height: u32) {
        if let Ok(mut pending) = self.pending.lock() {
            pending.width = Some(width);
            pending.height = Some(height);
        }
        self.schedule_flush(app);
    }

    fn schedule_flush(&self, app: &AppHandle) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        if self
            .worker_running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }

        let app_handle = app.clone();
        std::thread::spawn(move || loop {
            let state = app_handle.state::<Arc<WindowBoundsDebouncer>>();
            let seen_gen = state.generation.load(Ordering::SeqCst);
            std::thread::sleep(Duration::from_millis(WINDOW_SAVE_DEBOUNCE_MS));

            if state.generation.load(Ordering::SeqCst) != seen_gen {
                continue;
            }

            let snapshot = match state.pending.lock() {
                Ok(mut guard) => std::mem::take(&mut *guard),
                Err(_) => PendingBounds::default(),
            };

            state.worker_running.store(false, Ordering::SeqCst);

            // Re-check in case an event arrived right as we cleared worker_running.
            if state.generation.load(Ordering::SeqCst) != seen_gen
                && state
                    .worker_running
                    .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                    .is_ok()
            {
                continue;
            }

            if snapshot.x.is_some()
                || snapshot.y.is_some()
                || snapshot.width.is_some()
                || snapshot.height.is_some()
            {
                let db = app_handle.state::<Database>();
                if let Ok(prefs) = preferences_service::get_preferences(&db) {
                    let input = UpdatePreferencesInput {
                        window_x: if prefs.remember_position {
                            snapshot.x
                        } else {
                            None
                        },
                        window_y: if prefs.remember_position {
                            snapshot.y
                        } else {
                            None
                        },
                        window_width: if prefs.remember_size {
                            snapshot.width
                        } else {
                            None
                        },
                        window_height: if prefs.remember_size {
                            snapshot.height
                        } else {
                            None
                        },
                        ..Default::default()
                    };
                    if input.window_x.is_some()
                        || input.window_y.is_some()
                        || input.window_width.is_some()
                        || input.window_height.is_some()
                    {
                        let _ = preferences_service::update_preferences(&db, input);
                    }
                }
            }
            break;
        });
    }
}

#[derive(Debug, Clone, Copy)]
struct MonitorRect {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

fn is_rect_visible_on_monitors(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    monitors: &[MonitorRect],
) -> bool {
    if monitors.is_empty() {
        return x > MIN_VALID_WINDOW_COORD && y > MIN_VALID_WINDOW_COORD;
    }

    let win_w = i32::try_from(width).unwrap_or(i32::MAX);
    let win_h = i32::try_from(height).unwrap_or(i32::MAX);
    let win_right = x.saturating_add(win_w);
    let win_bottom = y.saturating_add(win_h);

    monitors.iter().any(|m| {
        let mon_right = m.x.saturating_add(m.width);
        let mon_bottom = m.y.saturating_add(m.height);
        let overlap_x = win_right.min(mon_right) - x.max(m.x);
        let overlap_y = win_bottom.min(mon_bottom) - y.max(m.y);
        overlap_x >= MIN_VISIBLE_WINDOW_PX && overlap_y >= MIN_VISIBLE_WINDOW_PX
    })
}

fn reveal_main_window(app: &AppHandle, focus_composer: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        if focus_composer {
            let _ = app.emit("dewdrop://focus-composer", ());
        }
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        if is_visible {
            let _ = window.hide();
        } else {
            reveal_main_window(app, true);
        }
    }
}

fn handle_global_shortcut_trigger(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        let is_focused = window.is_focused().unwrap_or(false);
        if is_visible && is_focused {
            let _ = window.hide();
        } else {
            reveal_main_window(app, true);
        }
    }
}

pub fn validate_shortcut_syntax(raw: &str) -> AppResult<()> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Global shortcut cannot be empty".into(),
        ));
    }
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    {
        let parsed: Shortcut = trimmed.parse().map_err(|err| {
            AppError::Validation(format!("Invalid shortcut \"{trimmed}\": {err}"))
        })?;
        if parsed.mods.is_empty() {
            return Err(AppError::Validation(
                "Global shortcut must include a modifier key (Ctrl, Alt, or Shift)".into(),
            ));
        }
    }
    Ok(())
}

pub fn sync_global_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    {
        let manager = app.global_shortcut();
        let _ = manager.unregister_all();

        if !prefs.global_shortcut_enabled {
            return Ok(());
        }

        validate_shortcut_syntax(&prefs.global_shortcut)?;
        let shortcut: Shortcut = prefs.global_shortcut.parse().map_err(|err| {
            AppError::Validation(format!(
                "Invalid shortcut \"{}\": {err}",
                prefs.global_shortcut
            ))
        })?;

        manager
            .on_shortcut(shortcut, |app_handle, _shortcut, event| {
                if event.state() == ShortcutState::Pressed {
                    handle_global_shortcut_trigger(app_handle);
                }
            })
            .map_err(|err| {
                AppError::Validation(format!(
                    "Could not register shortcut \"{}\" (it may be in use by another app): {err}",
                    prefs.global_shortcut
                ))
            })?;
    }
    #[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
    let _ = (app, prefs);
    Ok(())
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

pub fn apply_native_backdrop(
    window: &WebviewWindow,
    material: models::preferences::BackgroundMaterial,
) {
    let effects = match material {
        models::preferences::BackgroundMaterial::Frosted => EffectsBuilder::new()
            .effects(vec![Effect::Acrylic, Effect::Blur])
            .state(EffectState::Active)
            .build(),
        models::preferences::BackgroundMaterial::Solid
        | models::preferences::BackgroundMaterial::Translucent => {
            EffectsBuilder::new().effects(Vec::new()).build()
        }
    };
    let _ = window.set_effects(effects);
}

fn restore_window_state(window: &WebviewWindow, db: &Database) {
    let Ok(prefs) = preferences_service::get_preferences(db) else {
        return;
    };

    let _ = window.set_always_on_top(prefs.always_on_top);
    let _ = window.set_resizable(!prefs.lock_size);
    apply_native_backdrop(window, prefs.background_material);

    let (width, height) = if prefs.remember_size {
        (prefs.window_width, prefs.window_height)
    } else {
        (DEFAULT_WINDOW_WIDTH, DEFAULT_WINDOW_HEIGHT)
    };
    let _ = window.set_size(Size::Physical(PhysicalSize::new(width, height)));

    if prefs.remember_position {
        if let (Some(x), Some(y)) = (prefs.window_x, prefs.window_y) {
            let monitors: Vec<MonitorRect> = window
                .available_monitors()
                .unwrap_or_default()
                .into_iter()
                .map(|m| MonitorRect {
                    x: m.position().x,
                    y: m.position().y,
                    width: i32::try_from(m.size().width).unwrap_or(i32::MAX),
                    height: i32::try_from(m.size().height).unwrap_or(i32::MAX),
                })
                .collect();

            if is_rect_visible_on_monitors(x, y, width, height, &monitors) {
                let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
            } else {
                let _ = window.center();
            }
        }
    }
}

fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }

    let debouncer = window.state::<Arc<WindowBoundsDebouncer>>();
    match event {
        WindowEvent::Moved(pos)
            if pos.x > MIN_VALID_WINDOW_COORD && pos.y > MIN_VALID_WINDOW_COORD =>
        {
            debouncer.record_move(window.app_handle(), pos.x, pos.y);
        }
        WindowEvent::Resized(size) if size.width > 0 && size.height > 0 => {
            debouncer.record_resize(window.app_handle(), size.width, size.height);
        }
        WindowEvent::Destroyed => {
            window.app_handle().exit(0);
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());

    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            reveal_main_window(app, true);
        }));
        builder = builder.plugin(tauri_plugin_global_shortcut::Builder::new().build());
    }

    #[cfg(target_os = "macos")]
    {
        builder = builder.plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ));
    }

    #[cfg(any(windows, target_os = "linux"))]
    {
        builder = builder.plugin(tauri_plugin_autostart::Builder::new().build());
    }

    builder
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join(DB_FILENAME);
            let db =
                Database::open(&db_path).map_err(|err| std::io::Error::other(err.to_string()))?;

            app.manage(Arc::new(WindowBoundsDebouncer::new()));

            if let Some(window) = app.get_webview_window("main") {
                restore_window_state(&window, &db);
            }

            if let Ok(prefs) = preferences_service::get_preferences(&db) {
                let _ = sync_global_shortcut(app.handle(), &prefs);
            }

            let scheduler = services::reminder_scheduler::ReminderScheduler::new();
            if let Err(err) = scheduler.start(app.handle().clone(), db_path) {
                eprintln!("{err}");
            }
            app.manage(scheduler);

            app.manage(db);
            setup_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(handle_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::backup::export_backup_json,
            commands::backup::export_backup_markdown,
            commands::backup::pick_and_preview_backup,
            commands::backup::import_backup_file,
            commands::lists::list_lists,
            commands::lists::create_list,
            commands::lists::rename_list,
            commands::lists::delete_list,
            commands::tasks::list_tasks,
            commands::tasks::create_task,
            commands::tasks::update_task,
            commands::tasks::delete_task,
            commands::tasks::delete_future_occurrences,
            commands::tasks::restore_task,
            commands::tasks::clear_completed_tasks,
            commands::tasks::reorder_tasks,
            commands::tasks::move_task_to_list,
            commands::preferences::get_preferences,
            commands::preferences::update_preferences,
            commands::preferences::get_notification_permission_state,
            commands::preferences::send_test_notification,
            commands::window::hide_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Dewdrop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_visible_vs_disconnected_monitor_positions() {
        let primary = [MonitorRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        }];

        assert!(is_rect_visible_on_monitors(800, 300, 320, 420, &primary));
        assert!(!is_rect_visible_on_monitors(2200, 300, 320, 420, &primary));
        assert!(!is_rect_visible_on_monitors(-500, 300, 320, 420, &primary));

        let dual = [
            primary[0],
            MonitorRect {
                x: 1920,
                y: 0,
                width: 1920,
                height: 1080,
            },
        ];
        assert!(is_rect_visible_on_monitors(2200, 300, 320, 420, &dual));
    }

    #[test]
    fn validates_shortcut_syntax_and_requires_modifier() {
        assert!(validate_shortcut_syntax("Ctrl+Shift+Space").is_ok());
        assert!(validate_shortcut_syntax("").is_err());
        assert!(validate_shortcut_syntax("Space").is_err());
        assert!(validate_shortcut_syntax("NotAKey+Ctrl").is_err());
    }
}
