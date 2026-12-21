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
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Size, WebviewWindow,
    WindowEvent,
};
#[cfg(target_os = "macos")]
use tauri_plugin_autostart::MacosLauncher;
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::database::Database;
use crate::models::error::{AppError, AppResult};
use crate::models::preferences::{
    AppPreferences, GlobalShortcutStatus, UpdatePreferencesInput, DEFAULT_WINDOW_HEIGHT,
    DEFAULT_WINDOW_WIDTH, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH, WINDOW_BOUNDS_FORMAT_LOGICAL,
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
                        window_x: if prefs.remember_position && !prefs.lock_position {
                            snapshot.x
                        } else {
                            None
                        },
                        window_y: if prefs.remember_position && !prefs.lock_position {
                            snapshot.y
                        } else {
                            None
                        },
                        window_width: if prefs.remember_size && !prefs.lock_size {
                            snapshot.width
                        } else {
                            None
                        },
                        window_height: if prefs.remember_size && !prefs.lock_size {
                            snapshot.height
                        } else {
                            None
                        },
                        window_bounds_version: if prefs.remember_size
                            && !prefs.lock_size
                            && (snapshot.width.is_some() || snapshot.height.is_some())
                        {
                            Some(WINDOW_BOUNDS_FORMAT_LOGICAL)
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
    scale_factor: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct RestoreWindowPlan {
    logical_width: u32,
    logical_height: u32,
    position: Option<(i32, i32)>,
    center: bool,
    migrated_legacy_bounds: bool,
}

pub fn physical_to_logical(physical: u32, scale_factor: f64, min_logical: u32) -> u32 {
    let safe_scale = if scale_factor.is_finite() && scale_factor > 0.25 {
        scale_factor
    } else {
        1.0
    };
    let converted = (f64::from(physical) / safe_scale).round();
    (converted.max(1.0) as u32).max(min_logical)
}

pub fn logical_to_physical(logical: u32, scale_factor: f64) -> u32 {
    let safe_scale = if scale_factor.is_finite() && scale_factor > 0.25 {
        scale_factor
    } else {
        1.0
    };
    (f64::from(logical) * safe_scale).round().max(1.0) as u32
}

fn find_monitor_for_point(x: i32, y: i32, monitors: &[MonitorRect]) -> Option<MonitorRect> {
    monitors
        .iter()
        .find(|m| {
            let right = m.x.saturating_add(m.width);
            let bottom = m.y.saturating_add(m.height);
            x >= m.x && x < right && y >= m.y && y < bottom
        })
        .copied()
}

fn resolve_restore_bounds(
    prefs: &AppPreferences,
    monitors: &[MonitorRect],
    fallback_scale: f64,
) -> RestoreWindowPlan {
    // Only use saved coordinates to pick a monitor scale when position restoration is enabled.
    let target_scale = if prefs.remember_position {
        match (prefs.window_x, prefs.window_y) {
            (Some(x), Some(y)) => find_monitor_for_point(x, y, monitors)
                .map(|m| m.scale_factor)
                .unwrap_or(fallback_scale),
            _ => fallback_scale,
        }
    } else {
        fallback_scale
    };

    let (logical_width, logical_height, migrated_legacy_bounds) = if prefs.remember_size {
        if prefs.window_bounds_version == 0 {
            (
                physical_to_logical(prefs.window_width, target_scale, MIN_WINDOW_WIDTH),
                physical_to_logical(prefs.window_height, target_scale, MIN_WINDOW_HEIGHT),
                true,
            )
        } else {
            (
                prefs.window_width.max(MIN_WINDOW_WIDTH),
                prefs.window_height.max(MIN_WINDOW_HEIGHT),
                false,
            )
        }
    } else {
        (DEFAULT_WINDOW_WIDTH, DEFAULT_WINDOW_HEIGHT, false)
    };

    if !prefs.remember_position {
        return RestoreWindowPlan {
            logical_width,
            logical_height,
            position: None,
            center: false,
            migrated_legacy_bounds,
        };
    }

    let Some((x, y)) = prefs.window_x.zip(prefs.window_y) else {
        return RestoreWindowPlan {
            logical_width,
            logical_height,
            position: None,
            center: false,
            migrated_legacy_bounds,
        };
    };

    let phys_w = logical_to_physical(logical_width, target_scale);
    let phys_h = logical_to_physical(logical_height, target_scale);

    if is_rect_visible_on_monitors(x, y, phys_w, phys_h, monitors) {
        RestoreWindowPlan {
            logical_width,
            logical_height,
            position: Some((x, y)),
            center: false,
            migrated_legacy_bounds,
        }
    } else {
        RestoreWindowPlan {
            logical_width,
            logical_height,
            position: None,
            center: true,
            migrated_legacy_bounds,
        }
    }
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

pub fn classify_shortcut_error(raw_err: &str) -> (bool, String) {
    let lower = raw_err.to_ascii_lowercase();
    if lower.contains("already")
        || lower.contains("in use")
        || lower.contains("hotkey")
        || lower.contains("register")
    {
        (
            true,
            "This shortcut is already in use. Choose another shortcut in Settings.".to_string(),
        )
    } else {
        (
            false,
            format!("Could not register global shortcut: {raw_err}"),
        )
    }
}

pub fn set_shortcut_status(app: &AppHandle, status: GlobalShortcutStatus) {
    if let Some(state) = app.try_state::<Mutex<GlobalShortcutStatus>>() {
        if let Ok(mut guard) = state.lock() {
            *guard = status.clone();
        }
    }
    let _ = app.emit("dewdrop://shortcut-status", status);
}

pub fn sync_global_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    {
        let manager = app.global_shortcut();
        let _ = manager.unregister_all();

        if !prefs.global_shortcut_enabled {
            set_shortcut_status(
                app,
                GlobalShortcutStatus {
                    enabled: false,
                    shortcut: prefs.global_shortcut.clone(),
                    registered: false,
                    conflict: false,
                    error: None,
                },
            );
            return Ok(());
        }

        if let Err(err) = validate_shortcut_syntax(&prefs.global_shortcut) {
            set_shortcut_status(
                app,
                GlobalShortcutStatus {
                    enabled: true,
                    shortcut: prefs.global_shortcut.clone(),
                    registered: false,
                    conflict: false,
                    error: Some(err.to_string()),
                },
            );
            return Err(err);
        }

        let shortcut: Shortcut = match prefs.global_shortcut.parse() {
            Ok(s) => s,
            Err(err) => {
                let msg = format!("Invalid shortcut \"{}\": {err}", prefs.global_shortcut);
                set_shortcut_status(
                    app,
                    GlobalShortcutStatus {
                        enabled: true,
                        shortcut: prefs.global_shortcut.clone(),
                        registered: false,
                        conflict: false,
                        error: Some(msg.clone()),
                    },
                );
                return Err(AppError::Validation(msg));
            }
        };

        if let Err(err) = manager.on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                handle_global_shortcut_trigger(app_handle);
            }
        }) {
            let (conflict, message) = classify_shortcut_error(&err.to_string());
            set_shortcut_status(
                app,
                GlobalShortcutStatus {
                    enabled: true,
                    shortcut: prefs.global_shortcut.clone(),
                    registered: false,
                    conflict,
                    error: Some(message.clone()),
                },
            );
            return Err(AppError::Validation(message));
        }

        set_shortcut_status(
            app,
            GlobalShortcutStatus {
                enabled: true,
                shortcut: prefs.global_shortcut.clone(),
                registered: true,
                conflict: false,
                error: None,
            },
        );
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

    let monitors: Vec<MonitorRect> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| MonitorRect {
            x: m.position().x,
            y: m.position().y,
            width: i32::try_from(m.size().width).unwrap_or(i32::MAX),
            height: i32::try_from(m.size().height).unwrap_or(i32::MAX),
            scale_factor: m.scale_factor(),
        })
        .collect();
    let fallback_scale = window.scale_factor().unwrap_or(1.0);
    let plan = resolve_restore_bounds(&prefs, &monitors, fallback_scale);

    let _ = window.set_size(Size::Logical(LogicalSize::new(
        f64::from(plan.logical_width),
        f64::from(plan.logical_height),
    )));

    if let Some((x, y)) = plan.position {
        let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    } else if plan.center {
        let _ = window.center();
    }

    if plan.migrated_legacy_bounds {
        let _ = preferences_service::update_preferences(
            db,
            UpdatePreferencesInput {
                window_width: Some(plan.logical_width),
                window_height: Some(plan.logical_height),
                window_bounds_version: Some(WINDOW_BOUNDS_FORMAT_LOGICAL),
                ..Default::default()
            },
        );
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
            let scale = window.scale_factor().unwrap_or(1.0);
            let logical_w = physical_to_logical(size.width, scale, MIN_WINDOW_WIDTH);
            let logical_h = physical_to_logical(size.height, scale, MIN_WINDOW_HEIGHT);
            debouncer.record_resize(window.app_handle(), logical_w, logical_h);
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
            app.manage(Mutex::new(GlobalShortcutStatus {
                enabled: false,
                shortcut: String::new(),
                registered: false,
                conflict: false,
                error: None,
            }));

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
            commands::subtasks::list_subtasks,
            commands::subtasks::create_subtask,
            commands::subtasks::update_subtask,
            commands::subtasks::toggle_subtask,
            commands::subtasks::delete_subtask,
            commands::subtasks::restore_subtask,
            commands::subtasks::reorder_subtasks,
            commands::tags::list_tags,
            commands::tags::list_task_tags,
            commands::tags::create_tag,
            commands::tags::update_tag,
            commands::tags::delete_tag,
            commands::tags::set_task_tags,
            commands::preferences::get_preferences,
            commands::preferences::update_preferences,
            commands::preferences::get_global_shortcut_status,
            commands::preferences::retry_global_shortcut,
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
            scale_factor: 1.0,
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
                scale_factor: 1.5,
            },
        ];
        assert!(is_rect_visible_on_monitors(2200, 300, 320, 420, &dual));
    }

    #[test]
    fn converts_logical_and_physical_sizes_across_all_windows_scales_without_drift() {
        for scale in [1.0, 1.25, 1.5, 1.75, 2.0] {
            let mut logical_w = 340;
            let mut logical_h = 460;
            for _ in 0..10 {
                let phys_w = logical_to_physical(logical_w, scale);
                let phys_h = logical_to_physical(logical_h, scale);
                logical_w = physical_to_logical(phys_w, scale, MIN_WINDOW_WIDTH);
                logical_h = physical_to_logical(phys_h, scale, MIN_WINDOW_HEIGHT);
            }
            assert_eq!(logical_w, 340, "width drifted at scale {scale}");
            assert_eq!(logical_h, 460, "height drifted at scale {scale}");
        }
    }

    #[test]
    fn restores_legacy_v010_physical_bounds_and_mixed_dpi_monitors() {
        let mixed = [
            MonitorRect {
                x: 0,
                y: 0,
                width: 2880,
                height: 1800,
                scale_factor: 1.5,
            },
            MonitorRect {
                x: 2880,
                y: 0,
                width: 1920,
                height: 1080,
                scale_factor: 1.0,
            },
        ];

        // Legacy v0.1.0 prefs saved 480x630 physical on 150% primary monitor -> 320x420 logical
        let legacy_prefs = AppPreferences {
            window_x: Some(200),
            window_y: Some(200),
            window_width: 480,
            window_height: 630,
            window_bounds_version: 0,
            ..Default::default()
        };
        let plan = resolve_restore_bounds(&legacy_prefs, &mixed, 1.5);
        assert_eq!(plan.logical_width, 320);
        assert_eq!(plan.logical_height, 420);
        assert_eq!(plan.position, Some((200, 200)));
        assert!(!plan.center);
        assert!(plan.migrated_legacy_bounds);

        // Logical v0.1.1 prefs on 100% secondary monitor stay exact logical 360x500
        let modern_prefs = AppPreferences {
            window_x: Some(3100),
            window_y: Some(150),
            window_width: 360,
            window_height: 500,
            window_bounds_version: WINDOW_BOUNDS_FORMAT_LOGICAL,
            ..Default::default()
        };
        let modern_plan = resolve_restore_bounds(&modern_prefs, &mixed, 1.5);
        assert_eq!(modern_plan.logical_width, 360);
        assert_eq!(modern_plan.logical_height, 500);
        assert_eq!(modern_plan.position, Some((3100, 150)));
        assert!(!modern_plan.migrated_legacy_bounds);

        // Disconnected secondary monitor falls back to centered primary while preserving logical size
        let disconnected_plan = resolve_restore_bounds(&modern_prefs, &mixed[..1], 1.5);
        assert_eq!(disconnected_plan.logical_width, 360);
        assert_eq!(disconnected_plan.logical_height, 500);
        assert!(disconnected_plan.center);
        assert_eq!(disconnected_plan.position, None);

        // rememberPosition=false with stale coordinates on a 100% secondary monitor uses launch monitor's 1.5x scale
        let no_pos_legacy = AppPreferences {
            remember_position: false,
            remember_size: true,
            lock_size: true,
            window_x: Some(3100),
            window_y: Some(150),
            window_width: 480,
            window_height: 630,
            window_bounds_version: 0,
            ..Default::default()
        };
        let no_pos_plan = resolve_restore_bounds(&no_pos_legacy, &mixed, 1.5);
        assert_eq!(no_pos_plan.logical_width, 320);
        assert_eq!(no_pos_plan.logical_height, 420);
        assert_eq!(no_pos_plan.position, None);
        assert!(!no_pos_plan.center);
        assert!(no_pos_plan.migrated_legacy_bounds);
    }

    #[test]
    fn validates_shortcut_syntax_and_classifies_conflicts() {
        assert!(validate_shortcut_syntax("Ctrl+Shift+Space").is_ok());
        assert!(validate_shortcut_syntax("").is_err());
        assert!(validate_shortcut_syntax("Space").is_err());
        assert!(validate_shortcut_syntax("NotAKey+Ctrl").is_err());

        let (is_conflict, msg) = classify_shortcut_error("HotKey already registered");
        assert!(is_conflict);
        assert_eq!(
            msg,
            "This shortcut is already in use. Choose another shortcut in Settings."
        );

        let (other_conflict, other_msg) = classify_shortcut_error("permission denied");
        assert!(!other_conflict);
        assert!(other_msg.contains("permission denied"));
    }
}
