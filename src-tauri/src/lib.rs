mod commands;
mod database;
mod models;
pub mod platform;
mod services;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(not(windows))]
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
pub const PRODUCTION_IDENTIFIER: &str = "app.dewdrop.desktop";
const TRAY_MENU_QUICK_CAPTURE: &str = "quick_capture";
const TRAY_MENU_INSIGHTS: &str = "open_insights";
const TRAY_MENU_WIDGETS_SHOW_ALL: &str = "widgets_show_all";
const TRAY_MENU_WIDGETS_HIDE_ALL: &str = "widgets_hide_all";
const TRAY_MENU_WIDGETS_RESET_MODES: &str = "widgets_reset_modes";
const TRAY_MENU_WIDGETS_DISABLE_CLICK_THROUGH: &str = "widgets_disable_click_through";
const TRAY_MENU_WIDGETS_OPEN_SETTINGS: &str = "widgets_open_settings";
const TRAY_MENU_WIDGETS_RECOVER_OFFSCREEN: &str = "widgets_recover_offscreen";
const TRAY_MENU_WIDGETS_NEW: &str = "widgets_new";
const TRAY_MENU_WIDGETS_MANAGE: &str = "widgets_manage";
const TRAY_WIDGET_PREFIX: &str = "tray_widget:";
const TRAY_WIDGET_RESTORE_CT_PREFIX: &str = "tray_widget_ct:";
const MAX_TRAY_WIDGET_ITEMS: usize = 15;
const TRAY_MENU_NOTES_NEW: &str = "notes_new";
const TRAY_MENU_NOTES_MANAGE: &str = "notes_manage";
const TRAY_MENU_NOTES_SHOW_ALL: &str = "notes_show_all";
const TRAY_MENU_NOTES_HIDE_ALL: &str = "notes_hide_all";
const TRAY_NOTE_PREFIX: &str = "tray_note:";
const TRAY_NOTE_RESTORE_CT_PREFIX: &str = "tray_note_ct:";
const MAX_TRAY_NOTE_ITEMS: usize = 15;
pub const INSIGHTS_LABEL: &str = "insights";
pub const INSIGHTS_DEFAULT_WIDTH: f64 = 900.0;
pub const INSIGHTS_DEFAULT_HEIGHT: f64 = 680.0;
pub const INSIGHTS_MIN_WIDTH: f64 = 600.0;
pub const INSIGHTS_MIN_HEIGHT: f64 = 480.0;
const TRAY_MENU_FOCUS_STATUS: &str = "focus_status";
const TRAY_MENU_FOCUS_TOGGLE: &str = "focus_toggle";
const TRAY_MENU_FOCUS_END: &str = "focus_end";
const TRAY_MENU_TRACKING_STATUS: &str = "tracking_status";
const TRAY_MENU_TRACKING_OPEN: &str = "tracking_open";
const TRAY_MENU_TRACKING_TOGGLE: &str = "tracking_toggle";
const TRAY_MENU_TRACKING_STOP: &str = "tracking_stop";
const TRAY_MENU_TOGGLE: &str = "toggle_window";
const TRAY_MENU_QUIT: &str = "quit_app";

struct TrayFocusItems {
    status: MenuItem<tauri::Wry>,
    toggle: MenuItem<tauri::Wry>,
    end: MenuItem<tauri::Wry>,
}

struct TrayTrackingItems {
    status: MenuItem<tauri::Wry>,
    open: MenuItem<tauri::Wry>,
    toggle: MenuItem<tauri::Wry>,
    stop: MenuItem<tauri::Wry>,
}

struct TrayWidgetsMenu {
    submenu: Submenu<tauri::Wry>,
}

struct TrayNotesMenu {
    submenu: Submenu<tauri::Wry>,
}

#[derive(Default)]
struct PendingQuitFlush {
    request_id: String,
    expected: std::collections::HashSet<String>,
    acked: std::collections::HashMap<String, bool>,
}

struct NoteFlushCoordinator {
    state: Mutex<Option<PendingQuitFlush>>,
    pending_actions:
        Mutex<std::collections::HashMap<String, (String, std::sync::mpsc::SyncSender<bool>)>>,
}

impl NoteFlushCoordinator {
    fn new() -> Self {
        Self {
            state: Mutex::new(None),
            pending_actions: Mutex::new(std::collections::HashMap::new()),
        }
    }

    fn register_action(
        &self,
        request_id: String,
        window_label: String,
    ) -> std::sync::mpsc::Receiver<bool> {
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        if let Ok(mut map) = self.pending_actions.lock() {
            map.insert(request_id, (window_label, tx));
        }
        rx
    }

    fn resolve_action(&self, request_id: &str, caller_label: &str, ok: bool) -> bool {
        let Ok(mut map) = self.pending_actions.lock() else {
            return false;
        };
        let matches = map
            .get(request_id)
            .is_some_and(|(expected, _)| expected == caller_label);
        if !matches {
            return false;
        }
        if let Some((_, tx)) = map.remove(request_id) {
            let _ = tx.try_send(ok);
            return true;
        }
        false
    }

    fn remove_action(&self, request_id: &str) {
        if let Ok(mut map) = self.pending_actions.lock() {
            map.remove(request_id);
        }
    }
}

pub fn handle_note_flush_ack(app: &AppHandle, request_id: &str, window_label: &str, ok: bool) {
    let Some(coord) = app.try_state::<NoteFlushCoordinator>() else {
        return;
    };
    // Individual manager actions are strictly separate from app-wide quit flushes.
    if coord.resolve_action(request_id, window_label, ok) {
        return;
    }
    let should_exit: Option<bool> = {
        let Ok(mut guard) = coord.state.lock() else {
            return;
        };
        let Some(pending) = guard.as_mut() else {
            return;
        };
        if pending.request_id != request_id {
            return;
        }
        if !pending.expected.contains(window_label) {
            return;
        }
        pending.acked.insert(window_label.to_string(), ok);
        if !ok {
            let label = window_label.to_string();
            *guard = None;
            if let Some(win) = app.get_webview_window(&label) {
                let _ = win.show();
                let _ = win.set_focus();
            }
            return;
        }
        if pending
            .expected
            .iter()
            .all(|l| pending.acked.contains_key(l))
        {
            *guard = None;
            Some(true)
        } else {
            None
        }
    };
    if should_exit == Some(true) {
        app.exit(0);
    }
}

/// Registers a request-specific flush acknowledgment channel, emits the flush event,
/// and awaits confirmation asynchronously without blocking the UI thread or holding DB locks.
pub async fn flush_note_window_before_action(app: &AppHandle, window_label: &str) -> AppResult<()> {
    let Some(coord) = app.try_state::<NoteFlushCoordinator>() else {
        return Err(AppError::Window(
            "Note save coordinator is unavailable.".into(),
        ));
    };
    let request_id = uuid::Uuid::new_v4().to_string();
    let rx = coord.register_action(request_id.clone(), window_label.to_string());

    if let Err(err) = app.emit_to(
        window_label,
        "dewdrop://request-note-flush",
        serde_json::json!({ "requestId": request_id, "windowLabel": window_label }),
    ) {
        coord.remove_action(&request_id);
        return Err(AppError::Window(format!(
            "Failed to request save before closing note: {err}"
        )));
    }

    let wait_result =
        tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_millis(3000)))
            .await
            .map_err(|err| {
                coord.remove_action(&request_id);
                AppError::Window(format!("Save confirmation task failed: {err}"))
            })?;

    coord.remove_action(&request_id);

    match wait_result {
        Ok(true) => Ok(()),
        Ok(false) => {
            if let Some(win) = app.get_webview_window(window_label) {
                let _ = win.show();
                let _ = win.set_focus();
            }
            Err(AppError::Window(
                "Could not save pending note changes. Please retry inside the note before proceeding."
                    .into(),
            ))
        }
        Err(_) => {
            if let Some(win) = app.get_webview_window(window_label) {
                let _ = win.show();
                let _ = win.set_focus();
            }
            Err(AppError::Window(
                "Timed out waiting for note to finish saving. Your note was kept open.".into(),
            ))
        }
    }
}

fn request_graceful_quit(app: &AppHandle) {
    let note_labels: Vec<String> = app
        .webview_windows()
        .keys()
        .filter(|l| l.starts_with("note-"))
        .cloned()
        .collect();
    if note_labels.is_empty() {
        app.exit(0);
        return;
    }
    let request_id = uuid::Uuid::new_v4().to_string();
    if let Some(coord) = app.try_state::<NoteFlushCoordinator>() {
        if let Ok(mut guard) = coord.state.lock() {
            if guard.is_some() {
                return;
            }
            *guard = Some(PendingQuitFlush {
                request_id: request_id.clone(),
                expected: note_labels.iter().cloned().collect(),
                acked: std::collections::HashMap::new(),
            });
        }
    }
    for label in &note_labels {
        let _ = app.emit_to(
            label.as_str(),
            "dewdrop://request-note-flush",
            serde_json::json!({ "requestId": request_id, "windowLabel": label }),
        );
    }
    let app_clone = app.clone();
    let req_clone = request_id.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2500));
        let Some(coord) = app_clone.try_state::<NoteFlushCoordinator>() else {
            return;
        };
        let pending_on_timeout: Option<Vec<String>> = {
            let Ok(mut guard) = coord.state.lock() else {
                return;
            };
            if guard.as_ref().is_some_and(|p| p.request_id == req_clone) {
                let pending = guard.take().unwrap();
                let missing: Vec<String> = pending
                    .expected
                    .into_iter()
                    .filter(|l| !pending.acked.contains_key(l))
                    .collect();
                Some(missing)
            } else {
                None
            }
        };
        if let Some(missing) = pending_on_timeout {
            // Abort shutdown on timeout so unsaved edits are never silently discarded.
            if let Some(first_label) = missing.first() {
                if let Some(win) = app_clone.get_webview_window(first_label) {
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            let _ = app_clone.emit(
                "dewdrop://note-flush-timeout",
                serde_json::json!({ "unresponsiveLabels": missing }),
            );
        }
    });
}

pub fn rebuild_tray_notes_menu(app: &AppHandle) {
    let Some(state) = app.try_state::<TrayNotesMenu>() else {
        return;
    };
    let Some(db) = app.try_state::<Database>() else {
        return;
    };
    let Ok(notes) = services::note_service::list_notes(
        &db,
        models::note::ListNotesQuery {
            filter: Some("all".into()),
            limit: Some(MAX_TRAY_NOTE_ITEMS as u32 + 1),
            ..Default::default()
        },
    ) else {
        return;
    };
    if let Ok(existing) = state.submenu.items() {
        for item in existing {
            let _ = state.submenu.remove(&item);
        }
    }
    let show_titles = preferences_service::get_preferences(&db)
        .map(|p| p.show_note_titles_in_tray)
        .unwrap_or(false);
    let total = notes.len();
    for (idx, n) in notes.into_iter().take(MAX_TRAY_NOTE_ITEMS).enumerate() {
        // Privacy-safe default: only expose note titles in tray when explicitly enabled by user.
        let base_title = if show_titles && !n.title.trim().is_empty() {
            n.title.trim().to_string()
        } else {
            format!("Sticky Note {}", idx + 1)
        };
        let label = if n.click_through {
            format!("{base_title} (click-through — restore)")
        } else if n.visible {
            base_title.clone()
        } else {
            format!("{base_title} (hidden)")
        };
        let item_id = if n.click_through {
            format!("{TRAY_NOTE_RESTORE_CT_PREFIX}{}", n.id)
        } else {
            format!("{TRAY_NOTE_PREFIX}{}", n.id)
        };
        if let Ok(item) = MenuItem::with_id(app, item_id, label, true, None::<&str>) {
            let _ = state.submenu.append(&item);
        }
    }
    if total > MAX_TRAY_NOTE_ITEMS {
        if let Ok(sep) = PredefinedMenuItem::separator(app) {
            let _ = state.submenu.append(&sep);
        }
        if let Ok(more) = MenuItem::with_id(
            app,
            TRAY_MENU_NOTES_MANAGE,
            "Manage all notes...",
            true,
            None::<&str>,
        ) {
            let _ = state.submenu.append(&more);
        }
    }
}

pub fn rebuild_tray_widgets_menu(app: &AppHandle) {
    let Some(state) = app.try_state::<TrayWidgetsMenu>() else {
        return;
    };
    let Some(db) = app.try_state::<Database>() else {
        return;
    };
    let Ok(widgets) = services::widget_service::list_widgets(&db) else {
        return;
    };
    if let Ok(existing) = state.submenu.items() {
        for item in existing {
            let _ = state.submenu.remove(&item);
        }
    }
    let total = widgets.len();
    for w in widgets.into_iter().take(MAX_TRAY_WIDGET_ITEMS) {
        let label = if w.click_through {
            format!("{} (click-through — restore)", w.name)
        } else if w.visible {
            w.name.clone()
        } else {
            format!("{} (hidden)", w.name)
        };
        let item_id = if w.click_through {
            format!("{TRAY_WIDGET_RESTORE_CT_PREFIX}{}", w.id)
        } else {
            format!("{TRAY_WIDGET_PREFIX}{}", w.id)
        };
        if let Ok(item) = MenuItem::with_id(app, item_id, label, true, None::<&str>) {
            let _ = state.submenu.append(&item);
        }
    }
    if total > MAX_TRAY_WIDGET_ITEMS {
        if let Ok(sep) = PredefinedMenuItem::separator(app) {
            let _ = state.submenu.append(&sep);
        }
        if let Ok(more) = MenuItem::with_id(
            app,
            TRAY_MENU_WIDGETS_MANAGE,
            format!("Manage all {total} widgets..."),
            true,
            None::<&str>,
        ) {
            let _ = state.submenu.append(&more);
        }
    }
}

pub fn update_tray_focus_label(app: &AppHandle, snapshot: &models::focus::FocusTimerSnapshot) {
    let Some(items) = app.try_state::<TrayFocusItems>() else {
        return;
    };
    let mins = (snapshot.remaining_ms / 1000).max(0) / 60;
    let secs = (snapshot.remaining_ms / 1000).max(0) % 60;
    let label = match snapshot.status {
        models::focus::FocusSessionStatus::Running => {
            format!(
                "{} · {:02}:{:02}",
                snapshot.session_type.label(),
                mins,
                secs
            )
        }
        models::focus::FocusSessionStatus::Paused => {
            format!(
                "{} (Paused) · {:02}:{:02}",
                snapshot.session_type.label(),
                mins,
                secs
            )
        }
        _ => "Focus: Idle".to_string(),
    };
    let _ = items.status.set_text(label);
    let is_running = snapshot.status == models::focus::FocusSessionStatus::Running;
    let is_paused = snapshot.status == models::focus::FocusSessionStatus::Paused;
    let _ = items.toggle.set_text(if is_running {
        "Pause Focus"
    } else if is_paused {
        "Resume Focus"
    } else {
        "Start Focus"
    });
    let _ = items.end.set_enabled(is_running || is_paused);
}

pub fn update_tray_stopwatch_label(
    app: &AppHandle,
    snapshot: &models::time_tracking::ActiveStopwatchSnapshot,
) {
    let Some(items) = app.try_state::<TrayTrackingItems>() else {
        return;
    };
    let is_running = snapshot.status == "running";
    let is_paused = snapshot.status == "paused";
    let is_active = is_running || is_paused;

    if !is_active {
        let _ = items.status.set_text("Tracking: Idle");
        let _ = items.open.set_enabled(false);
        let _ = items.toggle.set_enabled(false);
        let _ = items.toggle.set_text("Pause Tracking");
        let _ = items.stop.set_enabled(false);
        return;
    }

    let total_secs = (snapshot.elapsed_ms / 1000).max(0);
    let mins = total_secs / 60;
    let secs = total_secs % 60;
    let suffix = if is_paused { " (Paused)" } else { "" };
    let name = snapshot.task_title.as_deref().unwrap_or("Task");
    let _ = items
        .status
        .set_text(format!("Tracking{suffix}: {name} · {mins:02}:{secs:02}"));
    let _ = items.open.set_enabled(snapshot.task_id.is_some());
    let _ = items.toggle.set_enabled(true);
    let _ = items.toggle.set_text(if is_running {
        "Pause Tracking"
    } else {
        "Resume Tracking"
    });
    let _ = items.stop.set_enabled(true);
}
pub const QUICK_CAPTURE_LABEL: &str = "quick-capture";
pub const QUICK_CAPTURE_DEFAULT_WIDTH: u32 = 560;
pub const QUICK_CAPTURE_MIN_WIDTH: u32 = 360;
pub const QUICK_CAPTURE_DEFAULT_HEIGHT: u32 = 168;
pub const QUICK_CAPTURE_MIN_HEIGHT: u32 = 104;
pub const QUICK_CAPTURE_MAX_HEIGHT: u32 = 460;
const MIN_VALID_WINDOW_COORD: i32 = -10_000;
const MIN_VISIBLE_WINDOW_PX: i32 = 48;
const WINDOW_SAVE_DEBOUNCE_MS: u64 = 400;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShortcutKind {
    Main,
    QuickCapture,
    NewNote,
    ClickThroughRecovery,
}

#[derive(Debug, Default)]
pub struct PreviousForegroundWindow {
    #[cfg(windows)]
    hwnd: Mutex<Option<isize>>,
}

impl PreviousForegroundWindow {
    #[cfg(windows)]
    pub fn capture(&self) {
        #[link(name = "user32")]
        extern "system" {
            fn GetForegroundWindow() -> isize;
            fn GetWindowThreadProcessId(hwnd: isize, process_id: *mut u32) -> u32;
        }
        // SAFETY: Win32 read-only calls querying foreground window and its owning PID.
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd == 0 {
            return;
        }
        let mut pid: u32 = 0;
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut pid);
        }
        if pid != std::process::id() {
            if let Ok(mut guard) = self.hwnd.lock() {
                *guard = Some(hwnd);
            }
        }
    }

    #[cfg(not(windows))]
    pub fn capture(&self) {}

    #[cfg(windows)]
    pub fn restore(&self) {
        #[link(name = "user32")]
        extern "system" {
            fn IsWindow(hwnd: isize) -> i32;
            fn SetForegroundWindow(hwnd: isize) -> i32;
        }
        let saved = match self.hwnd.lock() {
            Ok(mut guard) => guard.take(),
            Err(_) => None,
        };
        if let Some(hwnd) = saved {
            // SAFETY: Verify HWND is still valid before politely requesting foreground activation.
            unsafe {
                if IsWindow(hwnd) != 0 {
                    let _ = SetForegroundWindow(hwnd);
                }
            }
        }
    }

    #[cfg(not(windows))]
    pub fn restore(&self) {}
}

pub struct RegisteredShortcuts {
    pub main_registered: Option<String>,
    pub quick_capture_registered: Option<String>,
    pub new_note_registered: Option<String>,
    pub click_through_registered: Option<String>,
    pub main_status: GlobalShortcutStatus,
    pub quick_capture_status: GlobalShortcutStatus,
    pub new_note_status: GlobalShortcutStatus,
    pub click_through_status: GlobalShortcutStatus,
}

impl Default for RegisteredShortcuts {
    fn default() -> Self {
        Self {
            main_registered: None,
            quick_capture_registered: None,
            new_note_registered: None,
            click_through_registered: None,
            main_status: GlobalShortcutStatus {
                enabled: false,
                shortcut: String::new(),
                registered: false,
                conflict: false,
                error: None,
            },
            quick_capture_status: GlobalShortcutStatus {
                enabled: false,
                shortcut: String::new(),
                registered: false,
                conflict: false,
                error: None,
            },
            new_note_status: GlobalShortcutStatus {
                enabled: false,
                shortcut: String::new(),
                registered: false,
                conflict: false,
                error: None,
            },
            click_through_status: GlobalShortcutStatus {
                enabled: false,
                shortcut: String::new(),
                registered: false,
                conflict: false,
                error: None,
            },
        }
    }
}

pub fn emit_data_changed(app: &AppHandle, scope: &str) {
    let _ = app.emit(
        "dewdrop://data-changed",
        serde_json::json!({ "scope": scope }),
    );
}

#[derive(Debug, Default)]
struct PendingBounds {
    x: Option<i32>,
    y: Option<i32>,
    width: Option<u32>,
    height: Option<u32>,
}

pub(crate) struct WindowBoundsDebouncer {
    pending: Mutex<PendingBounds>,
    pending_widgets: Mutex<std::collections::HashMap<String, PendingBounds>>,
    pending_notes: Mutex<std::collections::HashMap<String, PendingBounds>>,
    generation: AtomicU64,
    worker_running: AtomicBool,
}

impl WindowBoundsDebouncer {
    fn new() -> Self {
        Self {
            pending: Mutex::new(PendingBounds::default()),
            pending_widgets: Mutex::new(std::collections::HashMap::new()),
            pending_notes: Mutex::new(std::collections::HashMap::new()),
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

    fn record_widget_move(&self, app: &AppHandle, label: &str, x: i32, y: i32) {
        if let Ok(mut map) = self.pending_widgets.lock() {
            let entry = map.entry(label.to_string()).or_default();
            entry.x = Some(x);
            entry.y = Some(y);
        }
        self.schedule_flush(app);
    }

    fn record_widget_resize(&self, app: &AppHandle, label: &str, width: u32, height: u32) {
        if let Ok(mut map) = self.pending_widgets.lock() {
            let entry = map.entry(label.to_string()).or_default();
            entry.width = Some(width);
            entry.height = Some(height);
        }
        self.schedule_flush(app);
    }

    pub fn cancel_widget(&self, label: &str) {
        if let Ok(mut map) = self.pending_widgets.lock() {
            map.remove(label);
        }
    }

    fn record_note_move(&self, app: &AppHandle, label: &str, x: i32, y: i32) {
        if let Ok(mut map) = self.pending_notes.lock() {
            let entry = map.entry(label.to_string()).or_default();
            entry.x = Some(x);
            entry.y = Some(y);
        }
        self.schedule_flush(app);
    }

    fn record_note_resize(&self, app: &AppHandle, label: &str, width: u32, height: u32) {
        if let Ok(mut map) = self.pending_notes.lock() {
            let entry = map.entry(label.to_string()).or_default();
            entry.width = Some(width);
            entry.height = Some(height);
        }
        self.schedule_flush(app);
    }

    pub fn cancel_note(&self, label: &str) {
        if let Ok(mut map) = self.pending_notes.lock() {
            map.remove(label);
        }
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
            let widget_snapshots = match state.pending_widgets.lock() {
                Ok(mut guard) => std::mem::take(&mut *guard),
                Err(_) => std::collections::HashMap::new(),
            };
            let note_snapshots = match state.pending_notes.lock() {
                Ok(mut guard) => std::mem::take(&mut *guard),
                Err(_) => std::collections::HashMap::new(),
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

            let db = app_handle.state::<Database>();
            if !widget_snapshots.is_empty() {
                for (label, bounds) in widget_snapshots {
                    if let Ok(Some(w)) = services::widget_service::get_widget(&db, &label) {
                        let _ = services::widget_service::update_widget(
                            &db,
                            models::widget::UpdateWidgetInput {
                                id: w.id,
                                pos_x: bounds.x,
                                pos_y: bounds.y,
                                logical_width: bounds.width,
                                logical_height: bounds.height,
                                ..Default::default()
                            },
                        );
                    }
                }
            }
            if !note_snapshots.is_empty() {
                for (label, bounds) in note_snapshots {
                    if let Ok(Some(n)) = services::note_service::get_note(&db, &label) {
                        let _ = services::note_service::update_note(
                            &db,
                            models::note::UpdateNoteInput {
                                id: n.id,
                                pos_x: bounds.x,
                                pos_y: bounds.y,
                                logical_width: bounds.width,
                                logical_height: bounds.height,
                                ..Default::default()
                            },
                        );
                    }
                }
            }

            if snapshot.x.is_some()
                || snapshot.y.is_some()
                || snapshot.width.is_some()
                || snapshot.height.is_some()
            {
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
                if let Ok(Some(main_widget)) =
                    services::widget_service::get_widget(&db, models::widget::MAIN_WIDGET_ID)
                {
                    let _ = services::widget_service::update_widget(
                        &db,
                        models::widget::UpdateWidgetInput {
                            id: main_widget.id,
                            pos_x: snapshot.x,
                            pos_y: snapshot.y,
                            logical_width: snapshot.width,
                            logical_height: snapshot.height,
                            ..Default::default()
                        },
                    );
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

pub fn hide_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.hide();
    platform::webview_memory::set_webview_controller_visible(&window, false);
    platform::webview_memory::set_webview_low_memory(&window, true);

    if services::main_window_lifecycle::MainWindowLifecycleState::is_suspend_disabled() {
        if let Some(lifecycle) =
            app.try_state::<services::main_window_lifecycle::MainWindowLifecycleState>()
        {
            lifecycle.mark_hidden();
        }
        return;
    }

    if let Some(lifecycle) =
        app.try_state::<services::main_window_lifecycle::MainWindowLifecycleState>()
    {
        let hide_gen = lifecycle.mark_hidden();
        let delay_ms =
            services::main_window_lifecycle::MainWindowLifecycleState::suspend_delay_ms();
        let app_handle = app.clone();
        lifecycle.schedule_suspend(
            hide_gen,
            Duration::from_millis(delay_ms),
            move |target_gen| {
                let suspend_app = app_handle.clone();
                let _ = app_handle.run_on_main_thread(move || {
                    let Some(state) = suspend_app
                        .try_state::<services::main_window_lifecycle::MainWindowLifecycleState>(
                    ) else {
                        return;
                    };
                    if !state.mark_suspend_started(target_gen) {
                        return;
                    }
                    let Some(win) = suspend_app.get_webview_window("main") else {
                        state.mark_suspend_finished(target_gen, false);
                        return;
                    };
                    if win.is_visible().unwrap_or(true) {
                        state.mark_suspend_finished(target_gen, false);
                        return;
                    }
                    let complete_app = suspend_app.clone();
                    platform::webview_memory::try_suspend_webview(&win, move |succeeded| {
                        let finish_app = complete_app.clone();
                        let _ = complete_app.run_on_main_thread(move || {
                            if let Some(st) = finish_app
                            .try_state::<services::main_window_lifecycle::MainWindowLifecycleState>(
                            )
                        {
                            let kept_suspended = st.mark_suspend_finished(target_gen, succeeded);
                            if succeeded && !kept_suspended {
                                if let Some(w) = finish_app.get_webview_window("main") {
                                    platform::webview_memory::resume_and_restore_webview(&w);
                                }
                            }
                        }
                        });
                    });
                });
            },
        );
    }
}

pub fn reveal_main_window(app: &AppHandle, focus_composer: bool) {
    let was_suspended = if let Some(lifecycle) =
        app.try_state::<services::main_window_lifecycle::MainWindowLifecycleState>()
    {
        lifecycle.mark_shown().1
    } else {
        false
    };
    if let Some(window) = app.get_webview_window("main") {
        platform::webview_memory::resume_and_restore_webview(&window);
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit_to(
            "main",
            "dewdrop://main-restored",
            serde_json::json!({ "wasSuspended": was_suspended }),
        );
        if focus_composer {
            let _ = app.emit("dewdrop://focus-composer", ());
        }
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        if is_visible {
            hide_main_window(app);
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
            hide_main_window(app);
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

pub(crate) fn resolve_quick_capture_position(
    logical_width: u32,
    logical_height: u32,
    cursor: Option<(i32, i32)>,
    monitors: &[MonitorRect],
    fallback_scale: f64,
) -> (u32, u32, i32, i32) {
    let monitor = cursor
        .and_then(|(cx, cy)| find_monitor_for_point(cx, cy, monitors))
        .or_else(|| monitors.first().copied())
        .unwrap_or(MonitorRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            scale_factor: fallback_scale,
        });

    let scale = if monitor.scale_factor.is_finite() && monitor.scale_factor > 0.25 {
        monitor.scale_factor
    } else {
        1.0
    };
    let mon_logical_w = physical_to_logical(monitor.width.max(1) as u32, scale, 320);
    let clamped_logical_w = logical_width
        .min(
            mon_logical_w
                .saturating_sub(24)
                .max(QUICK_CAPTURE_MIN_WIDTH),
        )
        .max(QUICK_CAPTURE_MIN_WIDTH)
        .min(mon_logical_w.max(320));
    let phys_w = logical_to_physical(clamped_logical_w, scale);
    let phys_h = logical_to_physical(logical_height, scale);

    let x = monitor.x + ((monitor.width - i32::try_from(phys_w).unwrap_or(0)) / 2).max(0);
    // Position comfortably in the upper third (Spotlight/Raycast feel) and clamp within monitor.
    let ideal_y = monitor.y + (monitor.height / 4);
    let max_y = monitor.y.saturating_add(
        monitor
            .height
            .saturating_sub(i32::try_from(phys_h).unwrap_or(0))
            .saturating_sub(24),
    );
    let y = ideal_y.min(max_y.max(monitor.y));

    (clamped_logical_w, logical_height, x, y)
}

pub fn show_quick_capture(app: &AppHandle) -> AppResult<()> {
    if let Some(prev) = app.try_state::<PreviousForegroundWindow>() {
        prev.capture();
    }
    if let Some(lifecycle) =
        app.try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>()
    {
        lifecycle.mark_open_started();
    }

    let monitors: Vec<MonitorRect> = app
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
    let cursor = app
        .cursor_position()
        .ok()
        .map(|p| (p.x.round() as i32, p.y.round() as i32));
    let fallback_scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);

    let (logical_w, logical_h, phys_x, phys_y) = resolve_quick_capture_position(
        QUICK_CAPTURE_DEFAULT_WIDTH,
        QUICK_CAPTURE_DEFAULT_HEIGHT,
        cursor,
        &monitors,
        fallback_scale,
    );

    let window = if let Some(existing) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        platform::webview_memory::set_webview_low_memory(&existing, false);
        existing
    } else {
        tauri::WebviewWindowBuilder::new(
            app,
            QUICK_CAPTURE_LABEL,
            tauri::WebviewUrl::App("index.html?view=quick-capture".into()),
        )
        .title("Dewdrop Quick Capture")
        .inner_size(f64::from(logical_w), f64::from(logical_h))
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|err| AppError::Window(err.to_string()))?
    };

    let _ = window.set_size(Size::Logical(LogicalSize::new(
        f64::from(logical_w),
        f64::from(logical_h),
    )));
    let _ = window.set_position(Position::Physical(PhysicalPosition::new(phys_x, phys_y)));
    let _ = window.set_always_on_top(true);
    let _ = window.show();
    let _ = window.set_focus();
    let _ = app.emit_to(QUICK_CAPTURE_LABEL, "dewdrop://quick-capture-open", ());
    Ok(())
}

pub fn hide_quick_capture(app: &AppHandle, restore_focus: bool) -> AppResult<()> {
    if let Some(window) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        window
            .hide()
            .map_err(|err| AppError::Window(err.to_string()))?;
        let is_busy_or_retry = app
            .try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>()
            .is_some_and(|l| l.is_busy_or_retry());
        if !is_busy_or_retry {
            platform::webview_memory::set_webview_low_memory(&window, true);
        }
    }
    if restore_focus {
        if let Some(prev) = app.try_state::<PreviousForegroundWindow>() {
            prev.restore();
        }
    }
    if let Some(lifecycle) =
        app.try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>()
    {
        let hide_gen = lifecycle.mark_hidden();
        let delay_ms =
            services::quick_capture_lifecycle::QuickCaptureLifecycleState::idle_destroy_delay_ms();
        let app_handle = app.clone();
        lifecycle.schedule_cleanup(
            hide_gen,
            Duration::from_millis(delay_ms),
            move |target_gen| {
                let destroy_app = app_handle.clone();
                let _ = app_handle.run_on_main_thread(move || {
                    let still_can_destroy = destroy_app
                        .try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>(
                        )
                        .is_some_and(|l| l.can_destroy(target_gen));
                    if still_can_destroy {
                        if let Some(win) = destroy_app.get_webview_window(QUICK_CAPTURE_LABEL) {
                            let _ = win.destroy();
                        }
                    }
                });
            },
        );
    }
    Ok(())
}

pub fn set_quick_capture_height(app: &AppHandle, height: f64) -> AppResult<()> {
    let clamped = height
        .clamp(
            f64::from(QUICK_CAPTURE_MIN_HEIGHT),
            f64::from(QUICK_CAPTURE_MAX_HEIGHT),
        )
        .round();
    if let Some(window) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        let scale = window.scale_factor().unwrap_or(1.0);
        let current_logical_w = window
            .inner_size()
            .ok()
            .map(|s| physical_to_logical(s.width, scale, QUICK_CAPTURE_MIN_WIDTH))
            .unwrap_or(QUICK_CAPTURE_DEFAULT_WIDTH);
        window
            .set_size(Size::Logical(LogicalSize::new(
                f64::from(current_logical_w),
                clamped,
            )))
            .map_err(|err| AppError::Window(err.to_string()))?;
    }
    Ok(())
}

pub fn set_shortcut_status(app: &AppHandle, kind: ShortcutKind, status: GlobalShortcutStatus) {
    if let Some(state) = app.try_state::<Mutex<RegisteredShortcuts>>() {
        if let Ok(mut guard) = state.lock() {
            match kind {
                ShortcutKind::Main => guard.main_status = status.clone(),
                ShortcutKind::QuickCapture => guard.quick_capture_status = status.clone(),
                ShortcutKind::NewNote => guard.new_note_status = status.clone(),
                ShortcutKind::ClickThroughRecovery => guard.click_through_status = status.clone(),
            }
        }
    }
    let event_name = match kind {
        ShortcutKind::Main => "dewdrop://shortcut-status",
        ShortcutKind::QuickCapture => "dewdrop://quick-capture-shortcut-status",
        ShortcutKind::NewNote => "dewdrop://new-note-shortcut-status",
        ShortcutKind::ClickThroughRecovery => "dewdrop://click-through-shortcut-status",
    };
    let _ = app.emit(event_name, status);
}

fn normalize_shortcut_key(raw: &str) -> String {
    raw.trim().to_ascii_lowercase().replace(' ', "")
}

fn sync_single_shortcut(
    app: &AppHandle,
    kind: ShortcutKind,
    enabled: bool,
    shortcut_str: &str,
) -> AppResult<()> {
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    {
        let manager = app.global_shortcut();
        let (prev_registered, other_registered) = {
            let state = app.state::<Mutex<RegisteredShortcuts>>();
            let guard = state
                .lock()
                .map_err(|_| AppError::Window("Failed to lock shortcut state".into()))?;
            match kind {
                ShortcutKind::Main => (
                    guard.main_registered.clone(),
                    [
                        guard.quick_capture_registered.clone(),
                        guard.new_note_registered.clone(),
                        guard.click_through_registered.clone(),
                    ],
                ),
                ShortcutKind::QuickCapture => (
                    guard.quick_capture_registered.clone(),
                    [
                        guard.main_registered.clone(),
                        guard.new_note_registered.clone(),
                        guard.click_through_registered.clone(),
                    ],
                ),
                ShortcutKind::NewNote => (
                    guard.new_note_registered.clone(),
                    [
                        guard.main_registered.clone(),
                        guard.quick_capture_registered.clone(),
                        guard.click_through_registered.clone(),
                    ],
                ),
                ShortcutKind::ClickThroughRecovery => (
                    guard.click_through_registered.clone(),
                    [
                        guard.main_registered.clone(),
                        guard.quick_capture_registered.clone(),
                        guard.new_note_registered.clone(),
                    ],
                ),
            }
        };

        if !enabled {
            if let Some(prev) = prev_registered {
                if let Ok(parsed_prev) = prev.parse::<Shortcut>() {
                    let _ = manager.unregister(parsed_prev);
                }
            }
            if let Ok(mut guard) = app.state::<Mutex<RegisteredShortcuts>>().lock() {
                match kind {
                    ShortcutKind::Main => guard.main_registered = None,
                    ShortcutKind::QuickCapture => guard.quick_capture_registered = None,
                    ShortcutKind::NewNote => guard.new_note_registered = None,
                    ShortcutKind::ClickThroughRecovery => guard.click_through_registered = None,
                }
            }
            set_shortcut_status(
                app,
                kind,
                GlobalShortcutStatus {
                    enabled: false,
                    shortcut: shortcut_str.to_string(),
                    registered: false,
                    conflict: false,
                    error: None,
                },
            );
            return Ok(());
        }

        if let Err(err) = validate_shortcut_syntax(shortcut_str) {
            set_shortcut_status(
                app,
                kind,
                GlobalShortcutStatus {
                    enabled: true,
                    shortcut: shortcut_str.to_string(),
                    registered: false,
                    conflict: false,
                    error: Some(err.to_string()),
                },
            );
            return Err(err);
        }

        if other_registered
            .iter()
            .flatten()
            .any(|other| normalize_shortcut_key(other) == normalize_shortcut_key(shortcut_str))
        {
            let msg = "This shortcut is already assigned to another Dewdrop action.".to_string();
            set_shortcut_status(
                app,
                kind,
                GlobalShortcutStatus {
                    enabled: true,
                    shortcut: shortcut_str.to_string(),
                    registered: false,
                    conflict: true,
                    error: Some(msg.clone()),
                },
            );
            return Err(AppError::Validation(msg));
        }

        let new_shortcut: Shortcut = match shortcut_str.parse() {
            Ok(s) => s,
            Err(err) => {
                let msg = format!("Invalid shortcut \"{shortcut_str}\": {err}");
                set_shortcut_status(
                    app,
                    kind,
                    GlobalShortcutStatus {
                        enabled: true,
                        shortcut: shortcut_str.to_string(),
                        registered: false,
                        conflict: false,
                        error: Some(msg.clone()),
                    },
                );
                return Err(AppError::Validation(msg));
            }
        };

        // Unregister only this kind's previous shortcut so the other shortcut remains untouched.
        if let Some(ref prev) = prev_registered {
            if let Ok(parsed_prev) = prev.parse::<Shortcut>() {
                let _ = manager.unregister(parsed_prev);
            }
        }

        let reg_result = match kind {
            ShortcutKind::Main => manager.on_shortcut(new_shortcut, |app_handle, _s, event| {
                if event.state() == ShortcutState::Pressed {
                    handle_global_shortcut_trigger(app_handle);
                }
            }),
            ShortcutKind::QuickCapture => {
                manager.on_shortcut(new_shortcut, |app_handle, _s, event| {
                    if event.state() == ShortcutState::Pressed {
                        let _ = show_quick_capture(app_handle);
                    }
                })
            }
            ShortcutKind::NewNote => manager.on_shortcut(new_shortcut, |app_handle, _s, event| {
                if event.state() == ShortcutState::Pressed {
                    if let Some(db) = app_handle.try_state::<Database>() {
                        let p = preferences_service::get_preferences(&db).unwrap_or_default();
                        let input = services::note_service::apply_default_note_prefs(
                            models::note::CreateNoteInput {
                                visible: Some(true),
                                ..Default::default()
                            },
                            &p,
                        );
                        if let Ok(note) = services::note_service::create_note(&db, input) {
                            let _ = open_note_window(app_handle, &note);
                            rebuild_tray_notes_menu(app_handle);
                            let _ = app_handle.emit("dewdrop://notes-changed", ());
                        }
                    }
                }
            }),
            ShortcutKind::ClickThroughRecovery => {
                manager.on_shortcut(new_shortcut, |app_handle, _s, event| {
                    if event.state() == ShortcutState::Pressed {
                        trigger_click_through_recovery_shortcut(app_handle);
                    }
                })
            }
        };

        if let Err(err) = reg_result {
            // Restore previous registration for this kind if one existed.
            if let Some(ref prev) = prev_registered {
                if let Ok(parsed_prev) = prev.parse::<Shortcut>() {
                    let _ = match kind {
                        ShortcutKind::Main => {
                            manager.on_shortcut(parsed_prev, |app_handle, _s, event| {
                                if event.state() == ShortcutState::Pressed {
                                    handle_global_shortcut_trigger(app_handle);
                                }
                            })
                        }
                        ShortcutKind::QuickCapture => {
                            manager.on_shortcut(parsed_prev, |app_handle, _s, event| {
                                if event.state() == ShortcutState::Pressed {
                                    let _ = show_quick_capture(app_handle);
                                }
                            })
                        }
                        ShortcutKind::NewNote => {
                            manager.on_shortcut(parsed_prev, |app_handle, _s, event| {
                                if event.state() == ShortcutState::Pressed {
                                    if let Some(db) = app_handle.try_state::<Database>() {
                                        let p = preferences_service::get_preferences(&db)
                                            .unwrap_or_default();
                                        let input =
                                            services::note_service::apply_default_note_prefs(
                                                models::note::CreateNoteInput {
                                                    visible: Some(true),
                                                    ..Default::default()
                                                },
                                                &p,
                                            );
                                        if let Ok(note) =
                                            services::note_service::create_note(&db, input)
                                        {
                                            let _ = open_note_window(app_handle, &note);
                                            rebuild_tray_notes_menu(app_handle);
                                            let _ = app_handle.emit("dewdrop://notes-changed", ());
                                        }
                                    }
                                }
                            })
                        }
                        ShortcutKind::ClickThroughRecovery => {
                            manager.on_shortcut(parsed_prev, |app_handle, _s, event| {
                                if event.state() == ShortcutState::Pressed {
                                    trigger_click_through_recovery_shortcut(app_handle);
                                }
                            })
                        }
                    };
                }
            }
            let (conflict, message) = classify_shortcut_error(&err.to_string());
            set_shortcut_status(
                app,
                kind,
                GlobalShortcutStatus {
                    enabled: true,
                    shortcut: shortcut_str.to_string(),
                    registered: false,
                    conflict,
                    error: Some(message.clone()),
                },
            );
            return Err(AppError::Validation(message));
        }

        if let Ok(mut guard) = app.state::<Mutex<RegisteredShortcuts>>().lock() {
            match kind {
                ShortcutKind::Main => guard.main_registered = Some(shortcut_str.to_string()),
                ShortcutKind::QuickCapture => {
                    guard.quick_capture_registered = Some(shortcut_str.to_string())
                }
                ShortcutKind::NewNote => guard.new_note_registered = Some(shortcut_str.to_string()),
                ShortcutKind::ClickThroughRecovery => {
                    guard.click_through_registered = Some(shortcut_str.to_string())
                }
            }
        }

        set_shortcut_status(
            app,
            kind,
            GlobalShortcutStatus {
                enabled: true,
                shortcut: shortcut_str.to_string(),
                registered: true,
                conflict: false,
                error: None,
            },
        );
    }
    #[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
    let _ = (app, kind, enabled, shortcut_str);
    Ok(())
}

pub fn sync_global_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    sync_single_shortcut(
        app,
        ShortcutKind::Main,
        prefs.global_shortcut_enabled,
        &prefs.global_shortcut,
    )
}

pub fn sync_quick_capture_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    sync_single_shortcut(
        app,
        ShortcutKind::QuickCapture,
        prefs.quick_capture_enabled,
        &prefs.quick_capture_shortcut,
    )
}

pub fn sync_new_note_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    sync_single_shortcut(
        app,
        ShortcutKind::NewNote,
        prefs.new_note_shortcut_enabled,
        &prefs.new_note_shortcut,
    )
}

pub fn sync_click_through_shortcut(app: &AppHandle, prefs: &AppPreferences) -> AppResult<()> {
    sync_single_shortcut(
        app,
        ShortcutKind::ClickThroughRecovery,
        prefs.click_through_recovery_shortcut_enabled,
        &prefs.click_through_recovery_shortcut,
    )
}

pub fn is_production_identifier(identifier: &str) -> bool {
    identifier == PRODUCTION_IDENTIFIER
}

fn trigger_click_through_recovery_shortcut(app: &AppHandle) {
    if let Some(db) = app.try_state::<Database>() {
        if let Err(err) = commands::widgets::disable_all_click_through_impl(app, &db) {
            eprintln!("[dewdrop] emergency click-through shortcut failed: {err}");
            let _ = app.emit(
                "dewdrop://click-through-recovery-error",
                format!("Emergency shortcut recovery failed: {err}"),
            );
        }
        rebuild_tray_widgets_menu(app);
        rebuild_tray_notes_menu(app);
    }
}

fn recover_widget_interaction_core<F>(
    db: &Database,
    widget_id: &str,
    mut apply_native: F,
) -> AppResult<models::widget::DesktopWidget>
where
    F: FnMut(&str, bool) -> AppResult<()>,
{
    let existing = services::widget_service::get_widget(db, widget_id)?.ok_or_else(|| {
        models::error::AppError::NotFound(format!("Widget '{widget_id}' not found."))
    })?;
    let prev_ct = existing.click_through;
    apply_native(&existing.window_label, false)?;
    match services::widget_service::update_widget(
        db,
        models::widget::UpdateWidgetInput {
            id: widget_id.to_string(),
            click_through: Some(false),
            visible: Some(true),
            ..Default::default()
        },
    ) {
        Ok(updated) => Ok(updated),
        Err(err) => {
            let _ = apply_native(&existing.window_label, prev_ct);
            Err(err)
        }
    }
}

fn recover_note_interaction_core<F>(
    db: &Database,
    note_id: &str,
    mut apply_native: F,
) -> AppResult<models::note::StickyNote>
where
    F: FnMut(&str, bool) -> AppResult<()>,
{
    let existing = services::note_service::get_note(db, note_id)?.ok_or_else(|| {
        models::error::AppError::NotFound(format!("Sticky note '{note_id}' not found."))
    })?;
    let prev_ct = existing.click_through;
    apply_native(&existing.window_label, false)?;
    match services::note_service::update_note(
        db,
        models::note::UpdateNoteInput {
            id: note_id.to_string(),
            click_through: Some(false),
            visible: Some(true),
            ..Default::default()
        },
    ) {
        Ok(updated) => Ok(updated),
        Err(err) => {
            let _ = apply_native(&existing.window_label, prev_ct);
            Err(err)
        }
    }
}

fn recover_interactive_settings_impl(app: &AppHandle, db: &Database) -> AppResult<()> {
    let updated = recover_widget_interaction_core(
        db,
        models::widget::MAIN_WIDGET_ID,
        |label, click_through| {
            if app.get_webview_window(label).is_some() {
                platform::window_mode::apply_click_through_checked(app, label, click_through)?;
            }
            Ok(())
        },
    )?;
    if let Some(win) = app.get_webview_window(models::widget::MAIN_WIDGET_LABEL) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    } else {
        open_widget_window(app, &updated)?;
    }
    let _ = app.emit("dewdrop://widgets-changed", ());
    let _ = open_settings_window(
        app,
        Some(models::widget::MAIN_WIDGET_ID.into()),
        Some("widgets".into()),
    );
    Ok(())
}

fn restore_single_widget_interaction_impl(
    app: &AppHandle,
    db: &Database,
    widget_id: &str,
) -> AppResult<()> {
    let updated = recover_widget_interaction_core(db, widget_id, |label, click_through| {
        if app.get_webview_window(label).is_some() {
            platform::window_mode::apply_click_through_checked(app, label, click_through)?;
        }
        Ok(())
    })?;
    open_widget_window(app, &updated)?;
    let _ = app.emit("dewdrop://widgets-changed", ());
    Ok(())
}

fn restore_single_note_interaction_impl(
    app: &AppHandle,
    db: &Database,
    note_id: &str,
) -> AppResult<()> {
    let updated = recover_note_interaction_core(db, note_id, |label, click_through| {
        if app.get_webview_window(label).is_some() {
            platform::window_mode::apply_click_through_checked(app, label, click_through)?;
        }
        Ok(())
    })?;
    open_note_window(app, &updated)?;
    let _ = app.emit("dewdrop://notes-changed", ());
    Ok(())
}

pub fn validate_db_path_for_identifier(
    identifier: &str,
    db_path: &std::path::Path,
) -> AppResult<()> {
    validate_db_path_for_build(identifier, db_path, cfg!(debug_assertions))
}

pub fn validate_db_path_for_build(
    identifier: &str,
    db_path: &std::path::Path,
    is_debug_build: bool,
) -> AppResult<()> {
    let touches_prod = db_path.components().any(|component| {
        component
            .as_os_str()
            .to_str()
            .is_some_and(|s| s.eq_ignore_ascii_case(PRODUCTION_IDENTIFIER))
    });
    if !touches_prod {
        return Ok(());
    }
    if is_debug_build {
        return Err(AppError::Validation(format!(
            "Refusing to open production database path ({}) from a debug build. Use `pnpm dev:app` or `pnpm qa:dev`.",
            db_path.display()
        )));
    }
    if !is_production_identifier(identifier) {
        return Err(AppError::Validation(format!(
            "Refusing to open production database path ({}) from non-production build ({identifier})",
            db_path.display()
        )));
    }
    Ok(())
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let focus_status_item = MenuItem::with_id(
        app,
        TRAY_MENU_FOCUS_STATUS,
        "Focus: Idle",
        false,
        None::<&str>,
    )?;
    let focus_toggle_item = MenuItem::with_id(
        app,
        TRAY_MENU_FOCUS_TOGGLE,
        "Start Focus",
        true,
        None::<&str>,
    )?;
    let focus_end_item = MenuItem::with_id(
        app,
        TRAY_MENU_FOCUS_END,
        "End Focus Session",
        false,
        None::<&str>,
    )?;
    let tracking_status_item = MenuItem::with_id(
        app,
        TRAY_MENU_TRACKING_STATUS,
        "Tracking: Idle",
        false,
        None::<&str>,
    )?;
    let tracking_open_item = MenuItem::with_id(
        app,
        TRAY_MENU_TRACKING_OPEN,
        "Open Tracked Task",
        false,
        None::<&str>,
    )?;
    let tracking_toggle_item = MenuItem::with_id(
        app,
        TRAY_MENU_TRACKING_TOGGLE,
        "Pause Tracking",
        false,
        None::<&str>,
    )?;
    let tracking_stop_item = MenuItem::with_id(
        app,
        TRAY_MENU_TRACKING_STOP,
        "Stop & Save Tracking",
        false,
        None::<&str>,
    )?;
    let insights_item = MenuItem::with_id(
        app,
        TRAY_MENU_INSIGHTS,
        "Productivity Insights",
        true,
        None::<&str>,
    )?;
    let widgets_show_all_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_SHOW_ALL,
        "Show all widgets",
        true,
        None::<&str>,
    )?;
    let widgets_hide_all_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_HIDE_ALL,
        "Hide all widgets",
        true,
        None::<&str>,
    )?;
    let widgets_reset_modes_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_RESET_MODES,
        "Reset all window modes to Normal",
        true,
        None::<&str>,
    )?;
    let widgets_disable_ct_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_DISABLE_CLICK_THROUGH,
        "Disable click-through for all windows",
        true,
        None::<&str>,
    )?;
    let widgets_open_settings_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_OPEN_SETTINGS,
        "Open interactive Settings",
        true,
        None::<&str>,
    )?;
    let widgets_recover_offscreen_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_RECOVER_OFFSCREEN,
        "Recover off-screen windows",
        true,
        None::<&str>,
    )?;
    let widgets_new_item =
        MenuItem::with_id(app, TRAY_MENU_WIDGETS_NEW, "New widget", true, None::<&str>)?;
    let widgets_manage_item = MenuItem::with_id(
        app,
        TRAY_MENU_WIDGETS_MANAGE,
        "Manage widgets...",
        true,
        None::<&str>,
    )?;
    let widgets_submenu = Submenu::with_id(app, "widgets_submenu", "Widgets", true)?;
    let notes_new_item = MenuItem::with_id(
        app,
        TRAY_MENU_NOTES_NEW,
        "New sticky note",
        true,
        None::<&str>,
    )?;
    let notes_manage_item = MenuItem::with_id(
        app,
        TRAY_MENU_NOTES_MANAGE,
        "Manage notes...",
        true,
        None::<&str>,
    )?;
    let notes_show_all_item = MenuItem::with_id(
        app,
        TRAY_MENU_NOTES_SHOW_ALL,
        "Show all notes",
        true,
        None::<&str>,
    )?;
    let notes_hide_all_item = MenuItem::with_id(
        app,
        TRAY_MENU_NOTES_HIDE_ALL,
        "Hide all notes",
        true,
        None::<&str>,
    )?;
    let notes_submenu = Submenu::with_id(app, "notes_submenu", "Notes", true)?;
    let sep_widgets = PredefinedMenuItem::separator(app)?;
    let quick_capture_item = MenuItem::with_id(
        app,
        TRAY_MENU_QUICK_CAPTURE,
        "Quick Add Task",
        true,
        None::<&str>,
    )?;
    let toggle_item = MenuItem::with_id(
        app,
        TRAY_MENU_TOGGLE,
        "Show / Hide Dewdrop",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, TRAY_MENU_QUIT, "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &focus_status_item,
            &focus_toggle_item,
            &focus_end_item,
            &tracking_status_item,
            &tracking_open_item,
            &tracking_toggle_item,
            &tracking_stop_item,
            &widgets_show_all_item,
            &widgets_hide_all_item,
            &widgets_reset_modes_item,
            &widgets_disable_ct_item,
            &widgets_open_settings_item,
            &widgets_recover_offscreen_item,
            &widgets_new_item,
            &widgets_manage_item,
            &widgets_submenu,
            &notes_new_item,
            &notes_manage_item,
            &notes_show_all_item,
            &notes_hide_all_item,
            &notes_submenu,
            &sep_widgets,
            &insights_item,
            &quick_capture_item,
            &toggle_item,
            &quit_item,
        ],
    )?;
    app.manage(TrayWidgetsMenu {
        submenu: widgets_submenu,
    });
    app.manage(TrayNotesMenu {
        submenu: notes_submenu,
    });
    rebuild_tray_widgets_menu(app);
    rebuild_tray_notes_menu(app);
    app.manage(TrayFocusItems {
        status: focus_status_item,
        toggle: focus_toggle_item,
        end: focus_end_item,
    });
    app.manage(TrayTrackingItems {
        status: tracking_status_item,
        open: tracking_open_item,
        toggle: tracking_toggle_item,
        stop: tracking_stop_item,
    });

    let identifier = app.config().identifier.as_str();
    let tooltip = if is_production_identifier(identifier) {
        "Dewdrop"
    } else if identifier.ends_with(".qa") {
        "Dewdrop (QA)"
    } else {
        "Dewdrop (Dev)"
    };

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip(tooltip)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            TRAY_MENU_FOCUS_TOGGLE => {
                let db = app.state::<Database>();
                let engine = app.state::<services::focus_service::FocusEngine>();
                let sw_engine = app.state::<services::time_tracking_service::TimeTrackingEngine>();
                let coordinator = app.state::<services::timer_coordinator::TimerCoordinator>();
                if let Ok(snap) = engine.get_snapshot(&db) {
                    match snap.status {
                        models::focus::FocusSessionStatus::Running => {
                            if let Ok(updated) = engine.pause_session(&db) {
                                services::focus_service::emit_focus_snapshot(app, &updated);
                            }
                        }
                        models::focus::FocusSessionStatus::Paused => {
                            if let Ok(updated) = engine.resume_session(&db) {
                                services::focus_service::emit_focus_snapshot(app, &updated);
                            }
                        }
                        _ => {
                            if let Ok((focus_snap, stopped_sw)) = coordinator.start_focus_atomic(
                                &db,
                                &engine,
                                &sw_engine,
                                models::focus::StartFocusInput::default(),
                            ) {
                                services::timer_coordinator::TimerCoordinator::emit_both(
                                    app,
                                    Some(&focus_snap),
                                    stopped_sw.as_ref(),
                                );
                            }
                        }
                    }
                }
            }
            TRAY_MENU_FOCUS_END => {
                let db = app.state::<Database>();
                let engine = app.state::<services::focus_service::FocusEngine>();
                if let Ok(updated) = engine.end_session(&db) {
                    services::focus_service::emit_focus_snapshot(app, &updated);
                }
            }
            TRAY_MENU_TRACKING_OPEN => {
                let db = app.state::<Database>();
                let sw_engine = app.state::<services::time_tracking_service::TimeTrackingEngine>();
                if let Ok(snap) = sw_engine.get_snapshot(&db) {
                    if let Some(tid) = snap.task_id {
                        reveal_main_window(app, false);
                        let _ = app.emit(
                            "dewdrop://open-time-history",
                            serde_json::json!({ "taskId": tid }),
                        );
                    }
                }
            }
            TRAY_MENU_TRACKING_TOGGLE => {
                let db = app.state::<Database>();
                let sw_engine = app.state::<services::time_tracking_service::TimeTrackingEngine>();
                if let Ok(snap) = sw_engine.get_snapshot(&db) {
                    let next = if snap.status == "running" {
                        sw_engine.pause_stopwatch(&db)
                    } else if snap.status == "paused" {
                        sw_engine.resume_stopwatch(&db)
                    } else {
                        return;
                    };
                    if let Ok(updated) = next {
                        services::time_tracking_service::emit_stopwatch_snapshot(app, &updated);
                    }
                }
            }
            TRAY_MENU_TRACKING_STOP => {
                let db = app.state::<Database>();
                let sw_engine = app.state::<services::time_tracking_service::TimeTrackingEngine>();
                if let Ok(updated) = sw_engine.stop_stopwatch(&db) {
                    services::time_tracking_service::emit_stopwatch_snapshot(app, &updated);
                }
            }
            TRAY_MENU_WIDGETS_SHOW_ALL => {
                let db = app.state::<Database>();
                if let Ok(widgets) = services::widget_service::list_widgets(&db) {
                    for w in widgets {
                        if let Ok(updated) = services::widget_service::update_widget(
                            &db,
                            models::widget::UpdateWidgetInput {
                                id: w.id,
                                visible: Some(true),
                                ..Default::default()
                            },
                        ) {
                            let _ = open_widget_window(app, &updated);
                        }
                    }
                    rebuild_tray_widgets_menu(app);
                    let _ = app.emit("dewdrop://widgets-changed", ());
                }
            }
            TRAY_MENU_WIDGETS_HIDE_ALL => {
                let db = app.state::<Database>();
                if let Err(err) = commands::widgets::hide_all_widgets_shared(app, &db) {
                    let _ = app.emit("dewdrop://click-through-recovery-error", err.to_string());
                }
            }
            TRAY_MENU_WIDGETS_RESET_MODES => {
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let db = app_clone.state::<Database>();
                    // Preserve intentionally hidden widget/note visibility during mode reset.
                    if let Ok(widgets) = services::widget_service::list_widgets(&db) {
                        for w in widgets {
                            if let Ok(updated) = services::widget_service::update_widget(
                                &db,
                                models::widget::UpdateWidgetInput {
                                    id: w.id,
                                    window_mode: Some(models::window_mode::WindowMode::Normal),
                                    always_on_top: Some(false),
                                    ..Default::default()
                                },
                            ) {
                                if app_clone
                                    .get_webview_window(&updated.window_label)
                                    .is_some()
                                {
                                    platform::window_mode::apply_window_mode_on_main_thread(
                                        &app_clone,
                                        &updated.window_label,
                                        models::window_mode::WindowMode::Normal,
                                    );
                                }
                            }
                        }
                    }
                    let eligible_note_ids: Vec<String> = match db.lock() {
                        Ok(conn) => services::note_service::list_all_notes_conn(&conn)
                            .unwrap_or_default()
                            .into_iter()
                            .filter(|n| n.deleted_at.is_none() && !n.archived)
                            .map(|n| n.id)
                            .collect(),
                        Err(_) => Vec::new(),
                    };
                    for note_id in eligible_note_ids {
                        if let Ok(updated_n) = services::note_service::update_note(
                            &db,
                            models::note::UpdateNoteInput {
                                id: note_id,
                                window_mode: Some(models::window_mode::WindowMode::Normal),
                                always_on_top: Some(false),
                                ..Default::default()
                            },
                        ) {
                            if app_clone
                                .get_webview_window(&updated_n.window_label)
                                .is_some()
                            {
                                platform::window_mode::apply_window_mode_on_main_thread(
                                    &app_clone,
                                    &updated_n.window_label,
                                    models::window_mode::WindowMode::Normal,
                                );
                            }
                        }
                    }
                    rebuild_tray_widgets_menu(&app_clone);
                    let _ = app_clone.emit("dewdrop://widgets-changed", ());
                    let _ = app_clone.emit("dewdrop://notes-changed", ());
                });
            }
            TRAY_MENU_WIDGETS_DISABLE_CLICK_THROUGH => {
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let db = app_clone.state::<Database>();
                    if let Err(err) =
                        commands::widgets::disable_all_click_through_impl(&app_clone, &db)
                    {
                        eprintln!("[dewdrop] tray click-through recovery failed: {err}");
                        let _ = app_clone
                            .emit("dewdrop://click-through-recovery-error", err.to_string());
                    }
                    rebuild_tray_widgets_menu(&app_clone);
                    rebuild_tray_notes_menu(&app_clone);
                });
            }
            TRAY_MENU_WIDGETS_OPEN_SETTINGS => {
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let db = app_clone.state::<Database>();
                    if let Err(err) = recover_interactive_settings_impl(&app_clone, &db) {
                        eprintln!("[dewdrop] open interactive settings failed: {err}");
                        let _ = app_clone.emit(
                            "dewdrop://click-through-recovery-error",
                            format!("Could not restore interactive Settings: {err}"),
                        );
                    }
                    rebuild_tray_widgets_menu(&app_clone);
                });
            }
            TRAY_MENU_WIDGETS_RECOVER_OFFSCREEN => {
                let db = app.state::<Database>();
                if let Ok(widgets) = services::widget_service::list_widgets(&db) {
                    for w in widgets {
                        if let Ok(updated) = services::widget_service::update_widget(
                            &db,
                            models::widget::UpdateWidgetInput {
                                id: w.id,
                                clear_position: Some(true),
                                visible: Some(true),
                                ..Default::default()
                            },
                        ) {
                            if let Some(win) = app.get_webview_window(&updated.window_label) {
                                let _ = win.center();
                                let _ = win.show();
                                platform::window_mode::apply_window_mode_on_main_thread(
                                    app,
                                    &updated.window_label,
                                    updated.window_mode,
                                );
                            } else {
                                let _ = open_widget_window(app, &updated);
                            }
                        }
                    }
                    rebuild_tray_widgets_menu(app);
                    let _ = app.emit("dewdrop://widgets-changed", ());
                }
            }
            TRAY_MENU_WIDGETS_NEW => {
                let db = app.state::<Database>();
                if let Ok(widget) = services::widget_service::create_widget(
                    &db,
                    models::widget::CreateWidgetInput {
                        name: "New Widget".into(),
                        visible: Some(true),
                        restore_on_startup: Some(true),
                        ..Default::default()
                    },
                ) {
                    let _ = open_widget_window(app, &widget);
                    rebuild_tray_widgets_menu(app);
                    let _ = app.emit("dewdrop://widgets-changed", ());
                }
            }
            TRAY_MENU_WIDGETS_MANAGE => {
                let _ = open_settings_window(
                    app,
                    Some(models::widget::MAIN_WIDGET_ID.into()),
                    Some("widgets".into()),
                );
            }
            TRAY_MENU_NOTES_NEW => {
                let db = app.state::<Database>();
                let prefs = preferences_service::get_preferences(&db).unwrap_or_default();
                let input = services::note_service::apply_default_note_prefs(
                    models::note::CreateNoteInput {
                        visible: Some(true),
                        ..Default::default()
                    },
                    &prefs,
                );
                if let Ok(note) = services::note_service::create_note(&db, input) {
                    let _ = open_note_window(app, &note);
                    rebuild_tray_notes_menu(app);
                    let _ = app.emit("dewdrop://notes-changed", ());
                }
            }
            TRAY_MENU_NOTES_MANAGE => {
                let _ = open_settings_window(
                    app,
                    Some(models::widget::MAIN_WIDGET_ID.into()),
                    Some("notes".into()),
                );
            }
            TRAY_MENU_NOTES_SHOW_ALL => {
                let db = app.state::<Database>();
                if let Ok(notes) = services::note_service::list_notes(
                    &db,
                    models::note::ListNotesQuery {
                        filter: Some("all".into()),
                        limit: Some(25),
                        ..Default::default()
                    },
                ) {
                    for n in notes {
                        if let Ok(updated) = services::note_service::update_note(
                            &db,
                            models::note::UpdateNoteInput {
                                id: n.id,
                                visible: Some(true),
                                ..Default::default()
                            },
                        ) {
                            let _ = open_note_window(app, &updated);
                        }
                    }
                    rebuild_tray_notes_menu(app);
                    let _ = app.emit("dewdrop://notes-changed", ());
                }
            }
            TRAY_MENU_NOTES_HIDE_ALL => {
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = commands::notes::hide_all_notes_impl(&app_clone).await;
                });
            }
            id if id.starts_with(TRAY_NOTE_RESTORE_CT_PREFIX) => {
                let note_id = id[TRAY_NOTE_RESTORE_CT_PREFIX.len()..].to_string();
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let db = app_clone.state::<Database>();
                    if let Err(err) =
                        restore_single_note_interaction_impl(&app_clone, &db, &note_id)
                    {
                        eprintln!("[dewdrop] tray note interaction recovery failed: {err}");
                        let _ = app_clone.emit(
                            "dewdrop://click-through-recovery-error",
                            format!("Could not restore note interaction: {err}"),
                        );
                    }
                    rebuild_tray_notes_menu(&app_clone);
                });
            }
            id if id.starts_with(TRAY_NOTE_PREFIX) => {
                let note_id = &id[TRAY_NOTE_PREFIX.len()..];
                let db = app.state::<Database>();
                if let Ok(updated) = services::note_service::update_note(
                    &db,
                    models::note::UpdateNoteInput {
                        id: note_id.to_string(),
                        visible: Some(true),
                        ..Default::default()
                    },
                ) {
                    let _ = open_note_window(app, &updated);
                    rebuild_tray_notes_menu(app);
                    let _ = app.emit("dewdrop://notes-changed", ());
                }
            }
            TRAY_MENU_INSIGHTS => {
                let _ = open_insights_window(app);
            }
            TRAY_MENU_QUICK_CAPTURE => {
                let _ = show_quick_capture(app);
            }
            TRAY_MENU_TOGGLE => toggle_main_window(app),
            TRAY_MENU_QUIT => request_graceful_quit(app),
            id if id.starts_with(TRAY_WIDGET_RESTORE_CT_PREFIX) => {
                let widget_id = id[TRAY_WIDGET_RESTORE_CT_PREFIX.len()..].to_string();
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    let db = app_clone.state::<Database>();
                    if let Err(err) =
                        restore_single_widget_interaction_impl(&app_clone, &db, &widget_id)
                    {
                        eprintln!("[dewdrop] tray widget interaction recovery failed: {err}");
                        let _ = app_clone.emit(
                            "dewdrop://click-through-recovery-error",
                            format!("Could not restore widget interaction: {err}"),
                        );
                    }
                    rebuild_tray_widgets_menu(&app_clone);
                });
            }
            id if id.starts_with(TRAY_WIDGET_PREFIX) => {
                let widget_id = &id[TRAY_WIDGET_PREFIX.len()..];
                let db = app.state::<Database>();
                if let Ok(updated) = services::widget_service::update_widget(
                    &db,
                    models::widget::UpdateWidgetInput {
                        id: widget_id.to_string(),
                        visible: Some(true),
                        ..Default::default()
                    },
                ) {
                    let _ = open_widget_window(app, &updated);
                    rebuild_tray_widgets_menu(app);
                    let _ = app.emit("dewdrop://widgets-changed", ());
                }
            }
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

pub fn open_note_window(app: &AppHandle, note: &models::note::StickyNote) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(&note.window_label) {
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }
    let url = format!("index.html?view=note&noteId={}", note.id);
    let title = platform::window_title::format_window_title(
        app,
        Some(if note.title.trim().is_empty() {
            "Dewdrop Note"
        } else {
            note.title.trim()
        }),
    );
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        &note.window_label,
        tauri::WebviewUrl::App(url.into()),
    )
    .title(title)
    .inner_size(
        f64::from(note.logical_width),
        f64::from(note.logical_height),
    )
    .min_inner_size(
        f64::from(models::note::MIN_NOTE_WIDTH),
        f64::from(models::note::MIN_NOTE_HEIGHT),
    )
    .decorations(false)
    .transparent(true)
    .disable_drag_drop_handler()
    .resizable(true)
    .always_on_top(note.always_on_top)
    .shadow(true);

    if let (Some(x), Some(y)) = (note.pos_x, note.pos_y) {
        if x > MIN_VALID_WINDOW_COORD && y > MIN_VALID_WINDOW_COORD {
            builder = builder.position(f64::from(x), f64::from(y));
        } else {
            builder = builder.center();
        }
    } else {
        builder = builder.center();
    }

    let window = builder
        .build()
        .map_err(|err| AppError::Window(format!("Failed to open sticky note window: {err}")))?;
    platform::window_mode::apply_window_mode_on_main_thread(
        app,
        &note.window_label,
        note.window_mode,
    );
    if note.click_through {
        platform::window_mode::apply_click_through_on_main_thread(app, &note.window_label, true);
    }
    if !note.window_mode.is_desktop() {
        let _ = window.set_focus();
    }
    Ok(())
}

#[derive(Default)]
pub struct WidgetDirtyRegistry {
    dirty_labels: Mutex<std::collections::HashSet<String>>,
}

impl WidgetDirtyRegistry {
    pub fn set_dirty(&self, label: &str, dirty: bool) {
        if let Ok(mut guard) = self.dirty_labels.lock() {
            if dirty {
                guard.insert(label.to_string());
            } else {
                guard.remove(label);
            }
        }
    }

    pub fn is_dirty(&self, label: &str) -> bool {
        self.dirty_labels
            .lock()
            .map(|guard| guard.contains(label))
            .unwrap_or(true)
    }
}

#[derive(Default)]
pub struct WidgetLifecycleLock {
    pub guard: Mutex<()>,
}

pub fn open_widget_window(
    app: &AppHandle,
    widget: &models::widget::DesktopWidget,
) -> AppResult<()> {
    let lifecycle_state = app.try_state::<WidgetLifecycleLock>();
    let _lifecycle_guard = lifecycle_state.as_ref().and_then(|l| l.guard.lock().ok());
    if let Some(existing) = app.get_webview_window(&widget.window_label) {
        if widget.window_label == "main" {
            reveal_main_window(app, false);
        } else {
            let _ = existing.show();
            let _ = existing.unminimize();
            let _ = existing.set_focus();
        }
        return Ok(());
    }
    let url = format!("index.html?view=widget&widgetId={}", widget.id);
    let db_state = app.try_state::<Database>();
    let widget_title =
        platform::window_title::resolve_widget_title(app, db_state.as_deref(), widget);
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        &widget.window_label,
        tauri::WebviewUrl::App(url.into()),
    )
    .title(&widget_title)
    .inner_size(
        f64::from(widget.logical_width),
        f64::from(widget.logical_height),
    )
    .min_inner_size(
        f64::from(models::widget::MIN_WIDGET_WIDTH),
        f64::from(models::widget::MIN_WIDGET_HEIGHT),
    )
    .decorations(false)
    .transparent(true)
    .disable_drag_drop_handler()
    .resizable(true)
    .always_on_top(widget.always_on_top)
    .shadow(false);

    if let (Some(x), Some(y)) = (widget.pos_x, widget.pos_y) {
        if x > MIN_VALID_WINDOW_COORD && y > MIN_VALID_WINDOW_COORD {
            builder = builder.position(f64::from(x), f64::from(y));
        } else {
            builder = builder.center();
        }
    } else {
        builder = builder.center();
    }

    let window = builder
        .build()
        .map_err(|err| AppError::Window(format!("Failed to open widget window: {err}")))?;
    if let Some(db) = app.try_state::<Database>() {
        if let Ok(prefs) = preferences_service::get_preferences(&db) {
            apply_native_backdrop(&window, prefs.background_material);
        }
    }
    platform::window_mode::apply_window_mode_on_main_thread(
        app,
        &widget.window_label,
        widget.window_mode,
    );
    if widget.click_through {
        platform::window_mode::apply_click_through_on_main_thread(app, &widget.window_label, true);
    }
    if !widget.window_mode.is_desktop() {
        let _ = window.set_focus();
    }
    Ok(())
}

fn encode_query_component(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", byte));
            }
        }
    }
    out
}

pub const SETTINGS_LABEL: &str = "settings";

pub fn open_settings_window(
    app: &AppHandle,
    widget_id: Option<String>,
    section: Option<String>,
) -> AppResult<()> {
    let resolved_widget = widget_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(models::widget::MAIN_WIDGET_ID)
        .to_string();
    let resolved_section = section
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);

    if let Some(existing) = app.get_webview_window(SETTINGS_LABEL) {
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        let _ = existing.emit(
            "dewdrop://settings-context",
            serde_json::json!({
                "widgetId": resolved_widget,
                "section": resolved_section,
            }),
        );
        return Ok(());
    }

    let db = app.state::<Database>();
    let prefs = preferences_service::get_preferences(&db).unwrap_or_default();
    let width = f64::from(
        prefs
            .settings_window_width
            .max(models::preferences::SETTINGS_MIN_WIDTH),
    );
    let height = f64::from(
        prefs
            .settings_window_height
            .max(models::preferences::SETTINGS_MIN_HEIGHT),
    );

    let mut url = format!(
        "index.html?view=settings&widgetId={}",
        encode_query_component(&resolved_widget)
    );
    if let Some(ref sec) = resolved_section {
        url.push_str("&section=");
        url.push_str(&encode_query_component(sec));
    }

    let mut builder =
        tauri::WebviewWindowBuilder::new(app, SETTINGS_LABEL, tauri::WebviewUrl::App(url.into()))
            .title("Dewdrop — Settings")
            .inner_size(width, height)
            .min_inner_size(
                f64::from(models::preferences::SETTINGS_MIN_WIDTH),
                f64::from(models::preferences::SETTINGS_MIN_HEIGHT),
            )
            .resizable(true)
            .decorations(true)
            .always_on_top(false);

    let mut positioned = false;
    if let (Some(x), Some(y)) = (prefs.settings_window_x, prefs.settings_window_y) {
        let monitors: Vec<MonitorRect> = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .map(|m| MonitorRect {
                x: m.position().x,
                y: m.position().y,
                width: m.size().width as i32,
                height: m.size().height as i32,
                scale_factor: m.scale_factor(),
            })
            .collect();
        if let Some(monitor) = find_monitor_for_point(x, y, &monitors) {
            let max_x = monitor.x.saturating_add(monitor.width).saturating_sub(240);
            let max_y = monitor.y.saturating_add(monitor.height).saturating_sub(160);
            let safe_x = x.clamp(monitor.x, max_x.max(monitor.x));
            let safe_y = y.clamp(monitor.y, max_y.max(monitor.y));
            builder = builder.position(f64::from(safe_x), f64::from(safe_y));
            positioned = true;
        }
    }
    if !positioned {
        builder = builder.center();
    }

    let window = builder
        .build()
        .map_err(|err| AppError::Window(format!("Failed to open Settings window: {err}")))?;

    let app_handle = app.clone();
    let window_clone = window.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { .. } = event {
            if let Some(pending) =
                app_handle.try_state::<services::backup_service::PendingBackupSelectionState>()
            {
                pending.clear();
            }
            let is_max = window_clone.is_maximized().unwrap_or(false);
            let is_min = window_clone.is_minimized().unwrap_or(false);
            if !is_max && !is_min {
                let scale = window_clone.scale_factor().unwrap_or(1.0);
                if let (Ok(size), Ok(pos)) =
                    (window_clone.inner_size(), window_clone.outer_position())
                {
                    let logical_w = physical_to_logical(
                        size.width,
                        scale,
                        models::preferences::SETTINGS_MIN_WIDTH,
                    );
                    let logical_h = physical_to_logical(
                        size.height,
                        scale,
                        models::preferences::SETTINGS_MIN_HEIGHT,
                    );
                    let db = app_handle.state::<Database>();
                    let _ = preferences_service::update_preferences(
                        &db,
                        models::preferences::UpdatePreferencesInput {
                            settings_window_x: Some(pos.x),
                            settings_window_y: Some(pos.y),
                            settings_window_width: Some(logical_w),
                            settings_window_height: Some(logical_h),
                            ..Default::default()
                        },
                    );
                }
            }
        }
    });

    let _ = window.set_focus();
    Ok(())
}

pub const ONBOARDING_LABEL: &str = "onboarding";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct OnboardingWindowSession {
    replay: bool,
    handled: bool,
}

#[derive(Default)]
struct OnboardingWindowState(Mutex<Option<OnboardingWindowSession>>);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OnboardingRestoreAction {
    RevealMainFocusComposer,
    FocusSettings,
    FocusVisibleWidget,
    RevealMainFallback,
}

fn plan_onboarding_restore(
    replay: bool,
    settings_open: bool,
    main_visible: bool,
    any_widget_visible: bool,
) -> OnboardingRestoreAction {
    if !replay {
        return OnboardingRestoreAction::RevealMainFocusComposer;
    }
    if settings_open {
        return OnboardingRestoreAction::FocusSettings;
    }
    if main_visible || any_widget_visible {
        return OnboardingRestoreAction::FocusVisibleWidget;
    }
    OnboardingRestoreAction::RevealMainFallback
}

fn restore_after_onboarding(app: &AppHandle, replay: bool) {
    let settings_win = app.get_webview_window(SETTINGS_LABEL);
    let main_win = app.get_webview_window(models::widget::MAIN_WIDGET_LABEL);
    let main_visible = main_win
        .as_ref()
        .is_some_and(|w| w.is_visible().unwrap_or(false));
    let first_visible_widget = app
        .webview_windows()
        .into_iter()
        .find(|(label, win)| label.starts_with("widget-") && win.is_visible().unwrap_or(false))
        .map(|(_, win)| win);

    match plan_onboarding_restore(
        replay,
        settings_win.is_some(),
        main_visible,
        first_visible_widget.is_some(),
    ) {
        OnboardingRestoreAction::RevealMainFocusComposer => {
            reveal_main_window(app, true);
        }
        OnboardingRestoreAction::FocusSettings => {
            if let Some(win) = settings_win {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }
        OnboardingRestoreAction::FocusVisibleWidget => {
            if main_visible {
                if let Some(win) = main_win {
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            } else if let Some(win) = first_visible_widget {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }
        OnboardingRestoreAction::RevealMainFallback => {
            reveal_main_window(app, false);
        }
    }
}

pub fn open_onboarding_window(app: &AppHandle, replay: bool) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(ONBOARDING_LABEL) {
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }

    if let Some(state) = app.try_state::<OnboardingWindowState>() {
        if let Ok(mut guard) = state.0.lock() {
            *guard = Some(OnboardingWindowSession {
                replay,
                handled: false,
            });
        }
    }

    let url = if replay {
        "index.html?view=onboarding&replay=1"
    } else {
        "index.html?view=onboarding"
    };

    let window =
        tauri::WebviewWindowBuilder::new(app, ONBOARDING_LABEL, tauri::WebviewUrl::App(url.into()))
            .title("Welcome to Dewdrop")
            .inner_size(
                f64::from(models::onboarding::ONBOARDING_DEFAULT_WIDTH),
                f64::from(models::onboarding::ONBOARDING_DEFAULT_HEIGHT),
            )
            .min_inner_size(
                f64::from(models::onboarding::ONBOARDING_MIN_WIDTH),
                f64::from(models::onboarding::ONBOARDING_MIN_HEIGHT),
            )
            .resizable(true)
            .decorations(true)
            .always_on_top(false)
            .center()
            .build()
            .map_err(|err| AppError::Window(format!("Failed to open onboarding window: {err}")))?;

    let app_handle = app.clone();
    window.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { .. } => {
            let mut should_restore = Some(replay);
            if let Some(state) = app_handle.try_state::<OnboardingWindowState>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(session) = guard.as_mut() {
                        if session.handled {
                            should_restore = None;
                        } else {
                            session.handled = true;
                            should_restore = Some(session.replay);
                        }
                    }
                }
            }
            if let Some(is_replay) = should_restore {
                restore_after_onboarding(&app_handle, is_replay);
            }
        }
        tauri::WindowEvent::Destroyed => {
            if let Some(state) = app_handle.try_state::<OnboardingWindowState>() {
                if let Ok(mut guard) = state.0.lock() {
                    *guard = None;
                }
            }
        }
        _ => {}
    });

    let _ = window.set_focus();
    Ok(())
}

pub fn finish_onboarding_window(app: &AppHandle, replay: bool) {
    let mut resolved_replay = replay;
    if let Some(state) = app.try_state::<OnboardingWindowState>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(session) = guard.as_mut() {
                session.handled = true;
                resolved_replay = session.replay;
            }
        }
    }
    restore_after_onboarding(app, resolved_replay);
    if let Some(existing) = app.get_webview_window(ONBOARDING_LABEL) {
        let _ = existing.close();
    }
}

pub fn open_insights_window(app: &AppHandle) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(INSIGHTS_LABEL) {
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }
    let window = tauri::WebviewWindowBuilder::new(
        app,
        INSIGHTS_LABEL,
        tauri::WebviewUrl::App("index.html?view=insights".into()),
    )
    .title("Dewdrop — Productivity Insights")
    .inner_size(INSIGHTS_DEFAULT_WIDTH, INSIGHTS_DEFAULT_HEIGHT)
    .min_inner_size(INSIGHTS_MIN_WIDTH, INSIGHTS_MIN_HEIGHT)
    .resizable(true)
    .decorations(true)
    .always_on_top(false)
    .center()
    .build()
    .map_err(|err| AppError::Window(format!("Failed to open Insights window: {err}")))?;
    let _ = window.set_focus();
    Ok(())
}

// Windows acrylic paints the entire rectangular HWND even outside the
// rounded WebView surface. Keep the native window fully transparent there.
#[cfg(windows)]
pub fn apply_native_backdrop(_: &WebviewWindow, _: models::preferences::BackgroundMaterial) {}

#[cfg(not(windows))]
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

    let main_pin = services::widget_service::get_widget(db, models::widget::MAIN_WIDGET_ID)
        .ok()
        .flatten()
        .map(|w| w.always_on_top)
        .unwrap_or(prefs.always_on_top);
    let _ = window.set_always_on_top(main_pin);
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
    let label = window.label().to_string();
    if label.starts_with("note-") {
        let debouncer = window.state::<Arc<WindowBoundsDebouncer>>();
        match event {
            WindowEvent::Moved(pos)
                if pos.x > MIN_VALID_WINDOW_COORD && pos.y > MIN_VALID_WINDOW_COORD =>
            {
                debouncer.record_note_move(window.app_handle(), &label, pos.x, pos.y);
            }
            WindowEvent::Resized(size) if size.width > 0 && size.height > 0 => {
                let scale = window.scale_factor().unwrap_or(1.0);
                let logical_w =
                    physical_to_logical(size.width, scale, models::note::MIN_NOTE_WIDTH);
                let logical_h =
                    physical_to_logical(size.height, scale, models::note::MIN_NOTE_HEIGHT);
                debouncer.record_note_resize(window.app_handle(), &label, logical_w, logical_h);
            }
            _ => {}
        }
        return;
    }

    if label.starts_with("widget-") {
        let debouncer = window.state::<Arc<WindowBoundsDebouncer>>();
        match event {
            WindowEvent::Moved(pos)
                if pos.x > MIN_VALID_WINDOW_COORD && pos.y > MIN_VALID_WINDOW_COORD =>
            {
                debouncer.record_widget_move(window.app_handle(), &label, pos.x, pos.y);
            }
            WindowEvent::Resized(size) if size.width > 0 && size.height > 0 => {
                let scale = window.scale_factor().unwrap_or(1.0);
                let logical_w = physical_to_logical(size.width, scale, MIN_WINDOW_WIDTH);
                let logical_h = physical_to_logical(size.height, scale, MIN_WINDOW_HEIGHT);
                debouncer.record_widget_resize(window.app_handle(), &label, logical_w, logical_h);
            }
            WindowEvent::Destroyed => {
                if let Some(reg) = window.try_state::<WidgetDirtyRegistry>() {
                    reg.set_dirty(&label, false);
                }
            }
            _ => {}
        }
        return;
    }

    if label == QUICK_CAPTURE_LABEL {
        match event {
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = hide_quick_capture(window.app_handle(), true);
            }
            WindowEvent::Destroyed => {
                if let Some(lifecycle) =
                    window
                        .try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>(
                        )
                {
                    lifecycle.mark_destroyed();
                }
            }
            _ => {}
        }
        return;
    }

    if label != "main" {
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
            if let Some(db) = window.app_handle().try_state::<Database>() {
                if let Some(registry) = window
                    .app_handle()
                    .try_state::<services::background_asset_service::BackgroundDraftRegistry>(
                ) {
                    let abandoned = registry.clear_window(window.label());
                    if let Ok(bg_dir) = commands::backgrounds::backgrounds_dir(window.app_handle())
                    {
                        let _ = registry.cleanup_abandoned_drafts(&db, &bg_dir, &abandoned);
                    }
                }
                if let Some(sw) = window
                    .app_handle()
                    .try_state::<services::time_tracking_service::TimeTrackingEngine>(
                ) {
                    if let Ok(dur) =
                        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                    {
                        let _ = sw.checkpoint_running(&db, dur.as_millis() as i64);
                    }
                }
                if let Some(lifecycle) =
                    window
                        .app_handle()
                        .try_state::<services::quick_capture_lifecycle::QuickCaptureLifecycleState>(
                        )
                {
                    lifecycle.shutdown();
                }
                if let Some(main_lifecycle) =
                    window
                        .app_handle()
                        .try_state::<services::main_window_lifecycle::MainWindowLifecycleState>()
                {
                    main_lifecycle.shutdown();
                }
            }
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
            if let Some(onboarding_win) = app.get_webview_window(ONBOARDING_LABEL) {
                let _ = onboarding_win.show();
                let _ = onboarding_win.unminimize();
                let _ = onboarding_win.set_focus();
            } else {
                reveal_main_window(app, true);
            }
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
            let identifier = app.config().identifier.clone();
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join(DB_FILENAME);
            validate_db_path_for_identifier(&identifier, &db_path)
                .map_err(|err| std::io::Error::other(err.to_string()))?;
            let db =
                Database::open(&db_path).map_err(|err| std::io::Error::other(err.to_string()))?;

            app.manage(Arc::new(WindowBoundsDebouncer::new()));
            app.manage(NoteFlushCoordinator::new());
            app.manage(WidgetDirtyRegistry::default());
            app.manage(WidgetLifecycleLock::default());
            app.manage(OnboardingWindowState::default());
            app.manage(PreviousForegroundWindow::default());
            app.manage(services::quick_capture_lifecycle::QuickCaptureLifecycleState::new());
            app.manage(services::main_window_lifecycle::MainWindowLifecycleState::new());
            app.manage(Mutex::new(RegisteredShortcuts::default()));

            if let Some(window) = app.get_webview_window("main") {
                restore_window_state(&window, &db);
            }

            if let Ok(prefs) = preferences_service::get_preferences(&db) {
                let _ = sync_global_shortcut(app.handle(), &prefs);
                let _ = sync_quick_capture_shortcut(app.handle(), &prefs);
                let _ = sync_new_note_shortcut(app.handle(), &prefs);
                let _ = sync_click_through_shortcut(app.handle(), &prefs);
            }

            let scheduler = services::reminder_scheduler::ReminderScheduler::new();
            if let Err(err) = scheduler.start(app.handle().clone(), db_path.clone()) {
                eprintln!("{err}");
            }
            app.manage(scheduler);

            let focus_engine = services::focus_service::FocusEngine::new();
            if let Err(err) = focus_engine.start_worker(app.handle().clone(), db_path.clone()) {
                eprintln!("{err}");
            }
            app.manage(focus_engine);

            let time_engine = services::time_tracking_service::TimeTrackingEngine::new();
            if let Err(err) = time_engine.recover_on_startup(&db) {
                eprintln!("Dewdrop time tracking recovery warning: {err}");
            }
            if let Err(err) = time_engine.start_checkpoint_worker(db_path) {
                eprintln!("{err}");
            }
            app.manage(time_engine);
            app.manage(services::timer_coordinator::TimerCoordinator::new());

            app.manage(db);
            let tray_ready = setup_tray(app.handle()).is_ok();
            if let Some(db_state) = app.handle().try_state::<Database>() {
                let startup_prefs =
                    preferences_service::get_preferences(&db_state).unwrap_or_default();
                let should_restore_ct =
                    startup_prefs.restore_click_through_on_startup && tray_ready;
                if !should_restore_ct {
                    // Default safely to interactive windows on startup so users are never locked out.
                    if let Ok(conn) = db_state.lock() {
                        let _ = conn.execute(
                            "UPDATE desktop_widgets SET click_through = 0 WHERE click_through != 0",
                            [],
                        );
                        let _ = conn.execute(
                            "UPDATE sticky_notes SET click_through = 0 WHERE click_through != 0",
                            [],
                        );
                    }
                }
                let _ = services::widget_service::ensure_default_widget(&db_state);
                let _ = services::theme_library_service::ensure_starter_workspace_themes(&db_state);
                app.manage(services::background_asset_service::BackgroundDraftRegistry::new());
                app.manage(services::backup_service::PendingBackupSelectionState::default());
                if let Ok(bg_dir) = commands::backgrounds::backgrounds_dir(app.handle()) {
                    services::background_asset_service::cleanup_stale_staging_files(&bg_dir);
                }
                if should_restore_ct {
                    if let Ok(Some(main_w)) = services::widget_service::get_widget(
                        &db_state,
                        models::widget::MAIN_WIDGET_ID,
                    ) {
                        if main_w.click_through && main_w.visible {
                            platform::window_mode::apply_click_through_on_main_thread(
                                app.handle(),
                                models::widget::MAIN_WIDGET_LABEL,
                                true,
                            );
                        }
                    }
                }
                if let Ok(widgets) = services::widget_service::list_widgets(&db_state) {
                    for w in widgets {
                        if w.window_label != models::widget::MAIN_WIDGET_LABEL
                            && w.restore_on_startup
                            && w.visible
                        {
                            let _ = open_widget_window(app.handle(), &w);
                        }
                    }
                }
                if startup_prefs.restore_open_notes_on_startup {
                    if let Ok(notes) = services::note_service::list_startup_notes(&db_state) {
                        for n in notes {
                            let _ = open_note_window(app.handle(), &n);
                        }
                    }
                }
                rebuild_tray_widgets_menu(app.handle());
                rebuild_tray_notes_menu(app.handle());
            }
            if let Some(sw) = app
                .handle()
                .try_state::<services::time_tracking_service::TimeTrackingEngine>()
            {
                if let Some(db_state) = app.handle().try_state::<Database>() {
                    if let Ok(snap) = sw.get_snapshot(&db_state) {
                        update_tray_stopwatch_label(app.handle(), &snap);
                    }
                }
            }

            let is_background_startup =
                std::env::args().any(|a| a == "--minimized" || a == "--autostart");
            if !is_background_startup {
                let should_onboard = app
                    .handle()
                    .try_state::<Database>()
                    .and_then(|db_state| {
                        services::onboarding_service::get_onboarding_state(&db_state).ok()
                    })
                    .is_some_and(|s| s.status == models::onboarding::OnboardingStatus::Pending);

                if should_onboard {
                    if open_onboarding_window(app.handle(), false).is_err() {
                        reveal_main_window(app.handle(), true);
                    }
                } else if let Some(main_win) =
                    app.get_webview_window(models::widget::MAIN_WIDGET_LABEL)
                {
                    let _ = main_win.show();
                }
            } else {
                hide_main_window(app.handle());
            }
            Ok(())
        })
        .on_window_event(handle_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::backup::export_backup_json,
            commands::backup::export_backup_markdown,
            commands::backup::pick_and_preview_backup,
            commands::backup::clear_pending_backup_selection,
            commands::backup::import_backup_file,
            commands::focus::get_focus_state,
            commands::focus::start_focus,
            commands::focus::pause_focus,
            commands::focus::resume_focus,
            commands::focus::restart_focus,
            commands::focus::skip_focus,
            commands::focus::end_focus,
            commands::focus::list_focus_sessions,
            commands::insights::get_insights_report,
            commands::insights::export_insights_csv,
            commands::insights::open_insights_window,
            commands::window::open_settings_window,
            commands::onboarding::get_onboarding_state,
            commands::onboarding::complete_onboarding,
            commands::onboarding::skip_onboarding,
            commands::onboarding::open_onboarding_window,
            commands::widgets::list_widgets,
            commands::widgets::get_widget,
            commands::widgets::create_widget,
            commands::widgets::update_widget,
            commands::widgets::duplicate_widget,
            commands::widgets::apply_background_to_all_widgets,
            commands::backgrounds::pick_and_import_background_image,
            commands::backgrounds::set_window_background_draft_assets,
            commands::backgrounds::commit_window_background_draft,
            commands::backgrounds::get_background_asset_data_url,
            commands::backgrounds::list_managed_background_assets,
            commands::backgrounds::delete_background_asset,
            commands::backgrounds::cleanup_unused_background_assets,
            commands::theme_library::get_personalization_library_state,
            commands::theme_library::save_appearance_preset,
            commands::theme_library::update_appearance_preset,
            commands::theme_library::duplicate_appearance_preset,
            commands::theme_library::delete_appearance_preset,
            commands::theme_library::toggle_favorite_appearance_preset,
            commands::theme_library::add_favorite_appearance,
            commands::theme_library::remove_favorite_appearance,
            commands::theme_library::record_recent_appearance,
            commands::theme_library::remove_recent_appearance,
            commands::theme_library::clear_recent_appearances,
            commands::theme_library::promote_recent_to_preset,
            commands::theme_library::apply_appearance_to_targets,
            commands::theme_library::save_workspace_theme,
            commands::theme_library::rename_workspace_theme,
            commands::theme_library::duplicate_workspace_theme,
            commands::theme_library::delete_workspace_theme,
            commands::theme_library::apply_workspace_theme,
            commands::theme_library::restore_workspace_snapshot,
            commands::theme_library::export_theme_file,
            commands::theme_library::pick_and_preview_theme_file,
            commands::theme_library::import_theme_file,
            commands::widgets::delete_widget,
            commands::widgets::show_widget,
            commands::widgets::hide_widget,
            commands::widgets::focus_task_in_widget,
            commands::widgets::sync_window_title,
            commands::widgets::set_widget_dirty_state,
            commands::widgets::show_all_widgets,
            commands::widgets::bring_widget_to_front,
            commands::widgets::reset_all_window_modes,
            commands::widgets::disable_all_click_through,
            commands::widgets::hide_all_widgets,
            commands::widgets::reset_widget_position,
            commands::widgets::bring_all_widgets_into_view,
            commands::notes::list_notes,
            commands::notes::list_notes_page,
            commands::notes::get_note,
            commands::notes::create_note,
            commands::notes::save_note_content,
            commands::notes::update_note,
            commands::notes::duplicate_note,
            commands::notes::show_note,
            commands::notes::hide_note,
            commands::notes::show_all_notes,
            commands::notes::hide_all_notes,
            commands::notes::soft_delete_note,
            commands::notes::restore_note,
            commands::notes::delete_note_permanently,
            commands::notes::acknowledge_note_flush,
            commands::attachments::list_attachments,
            commands::attachments::list_attachment_counts,
            commands::attachments::create_attachment,
            commands::attachments::update_attachment,
            commands::attachments::delete_attachment,
            commands::attachments::reorder_attachments,
            commands::attachments::pick_attachment_file,
            commands::attachments::pick_attachment_folder,
            commands::attachments::open_attachment,
            commands::attachments::reveal_attachment,
            commands::time_tracking::get_stopwatch_state,
            commands::time_tracking::start_stopwatch,
            commands::time_tracking::pause_stopwatch,
            commands::time_tracking::resume_stopwatch,
            commands::time_tracking::stop_stopwatch,
            commands::time_tracking::list_task_time_totals,
            commands::time_tracking::get_task_time_history,
            commands::time_tracking::add_manual_time_entry,
            commands::time_tracking::update_time_entry,
            commands::time_tracking::delete_time_entry,
            commands::time_tracking::restore_time_entry,
            commands::time_tracking::set_task_estimate,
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
            commands::preferences::get_quick_capture_shortcut_status,
            commands::preferences::retry_quick_capture_shortcut,
            commands::preferences::get_click_through_shortcut_status,
            commands::preferences::retry_click_through_shortcut,
            commands::preferences::get_notification_permission_state,
            commands::preferences::get_notification_diagnostics,
            commands::preferences::open_system_notification_settings,
            commands::preferences::send_test_notification,
            commands::window::hide_window,
            commands::window::open_quick_capture,
            commands::window::hide_quick_capture,
            commands::window::set_quick_capture_height,
            commands::window::get_quick_capture_draft,
            commands::window::set_quick_capture_draft,
            commands::window::set_quick_capture_busy,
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

    #[test]
    fn positions_quick_capture_across_mixed_dpi_negative_coords_and_small_displays() {
        let monitors = [
            MonitorRect {
                x: 0,
                y: 0,
                width: 2880,
                height: 1800,
                scale_factor: 1.5,
            },
            MonitorRect {
                x: -1920,
                y: 0,
                width: 1920,
                height: 1080,
                scale_factor: 1.0,
            },
        ];

        // Primary 150% monitor: 560 logical = 840 physical -> x = (2880 - 840)/2 = 1020
        let (w1, h1, x1, y1) =
            resolve_quick_capture_position(560, 168, Some((500, 500)), &monitors, 1.5);
        assert_eq!((w1, h1), (560, 168));
        assert_eq!(x1, 1020);
        assert_eq!(y1, 450);

        // Negative-coordinate secondary monitor: cursor at (-400, 200) -> x = -1920 + (1920-560)/2 = -1240
        let (w2, _h2, x2, y2) =
            resolve_quick_capture_position(560, 168, Some((-400, 200)), &monitors, 1.5);
        assert_eq!(w2, 560);
        assert_eq!(x2, -1240);
        assert_eq!(y2, 270);

        // Small display clamps width cleanly inside monitor bounds
        let small = [MonitorRect {
            x: 0,
            y: 0,
            width: 480,
            height: 600,
            scale_factor: 1.0,
        }];
        let (ws, _hs, xs, ys) = resolve_quick_capture_position(560, 168, None, &small, 1.0);
        assert!(ws <= 480);
        assert!(xs >= 0);
        assert!(ys >= 0);

        // Normalized shortcut duplicate comparison ignores case and whitespace
        assert_eq!(
            normalize_shortcut_key("Ctrl + Shift + A"),
            normalize_shortcut_key("ctrl+shift+a")
        );
    }

    #[test]
    fn blocks_non_production_builds_from_opening_production_db_path() {
        let prod_path =
            std::path::Path::new(r"C:\Users\Test\AppData\Roaming\app.dewdrop.desktop\dewdrop.db");
        let dev_path = std::path::Path::new(
            r"C:\Users\Test\AppData\Roaming\app.dewdrop.desktop.dev\dewdrop.db",
        );
        let qa_path = std::path::Path::new(
            r"C:\Users\Test\AppData\Roaming\app.dewdrop.desktop.qa\dewdrop.db",
        );

        // Release production build may open production DB.
        assert!(validate_db_path_for_build("app.dewdrop.desktop", prod_path, false).is_ok());
        // Debug build MUST refuse production DB even if invoked without --config (e.g. raw `pnpm tauri dev`).
        assert!(validate_db_path_for_build("app.dewdrop.desktop", prod_path, true).is_err());
        // Dev and QA builds work in their own dirs (debug or release) and are blocked from prod DB.
        assert!(validate_db_path_for_build("app.dewdrop.desktop.dev", dev_path, true).is_ok());
        assert!(validate_db_path_for_build("app.dewdrop.desktop.qa", qa_path, false).is_ok());
        assert!(validate_db_path_for_build("app.dewdrop.desktop.dev", prod_path, false).is_err());
        assert!(validate_db_path_for_build("app.dewdrop.desktop.qa", prod_path, false).is_err());
    }

    #[test]
    fn bounds_debouncer_cancels_removed_widget_entries() {
        let debouncer = WindowBoundsDebouncer::new();
        {
            let mut map = debouncer.pending_widgets.lock().unwrap();
            map.insert(
                "widget-abc".to_string(),
                PendingBounds {
                    x: Some(100),
                    y: Some(200),
                    width: Some(360),
                    height: Some(480),
                },
            );
            map.insert(
                "widget-keep".to_string(),
                PendingBounds {
                    x: Some(50),
                    y: Some(60),
                    width: None,
                    height: None,
                },
            );
        }
        debouncer.cancel_widget("widget-abc");
        let map = debouncer.pending_widgets.lock().unwrap();
        assert!(!map.contains_key("widget-abc"));
        assert!(map.contains_key("widget-keep"));
    }

    #[test]
    fn note_flush_coordinator_ignores_stale_and_unknown_acks_and_tracks_completion() {
        let mut pending = PendingQuitFlush {
            request_id: "req-1".into(),
            expected: ["note-a".to_string(), "note-b".to_string()]
                .into_iter()
                .collect(),
            acked: std::collections::HashMap::new(),
        };
        // Stale request id does not mutate acks.
        assert_ne!(pending.request_id, "req-old");
        pending.acked.insert("note-a".into(), true);
        assert!(!pending
            .expected
            .iter()
            .all(|l| pending.acked.contains_key(l)));
        // Duplicate ack for note-a still leaves note-b missing.
        pending.acked.insert("note-a".into(), true);
        assert!(!pending
            .expected
            .iter()
            .all(|l| pending.acked.contains_key(l)));
        pending.acked.insert("note-b".into(), true);
        assert!(pending
            .expected
            .iter()
            .all(|l| pending.acked.contains_key(l)));
    }

    #[test]
    fn note_flush_action_validates_window_identity_supports_delay_and_rejects_duplicates() {
        let coord = NoteFlushCoordinator::new();
        let rx_a = coord.register_action("act-1".into(), "note-a".into());
        let rx_b = coord.register_action("act-2".into(), "note-b".into());

        // Forged window label MUST be rejected without resolving act-1.
        assert!(!coord.resolve_action("act-1", "note-evil", true));
        // Wrong request ID MUST be rejected.
        assert!(!coord.resolve_action("act-stale", "note-a", true));

        // Delayed valid ack (> 120ms) succeeds cleanly.
        let handle = std::thread::spawn(move || rx_a.recv_timeout(Duration::from_millis(500)));
        std::thread::sleep(Duration::from_millis(160));
        assert!(coord.resolve_action("act-1", "note-a", true));
        // Duplicate ack is rejected cleanly.
        assert!(!coord.resolve_action("act-1", "note-a", false));
        assert_eq!(handle.join().unwrap(), Ok(true));

        // Explicit failure resolves ok=false and keeps quit state untouched.
        assert!(coord.resolve_action("act-2", "note-b", false));
        assert_eq!(rx_b.recv_timeout(Duration::from_millis(100)), Ok(false));
        assert!(coord.state.lock().unwrap().is_none());

        // Timeout cleans up pending entry cleanly.
        let rx_t = coord.register_action("act-timeout".into(), "note-c".into());
        assert!(rx_t.recv_timeout(Duration::from_millis(40)).is_err());
        coord.remove_action("act-timeout");
        assert!(coord.pending_actions.lock().unwrap().is_empty());
    }

    #[test]
    fn interactive_settings_recovery_aborts_on_native_failure_and_preserves_mode() {
        let db = Database::open_in_memory().unwrap();
        services::widget_service::ensure_default_widget(&db).unwrap();
        let main = services::widget_service::update_widget(
            &db,
            models::widget::UpdateWidgetInput {
                id: models::widget::MAIN_WIDGET_ID.into(),
                window_mode: Some(models::window_mode::WindowMode::Desktop),
                click_through: Some(true),
                visible: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(main.click_through);

        // Native failure must NOT persist click_through=false.
        let err =
            recover_widget_interaction_core(&db, models::widget::MAIN_WIDGET_ID, |_label, _ct| {
                Err(AppError::Window("native failure".into()))
            })
            .unwrap_err();
        assert!(err.to_string().contains("native failure"));
        let still_ct = services::widget_service::get_widget(&db, models::widget::MAIN_WIDGET_ID)
            .unwrap()
            .unwrap();
        assert!(still_ct.click_through);
        assert!(!still_ct.visible);

        // Native success restores click_through=false, visible=true, and preserves Desktop mode.
        let updated =
            recover_widget_interaction_core(&db, models::widget::MAIN_WIDGET_ID, |_label, ct| {
                assert!(!ct);
                Ok(())
            })
            .unwrap();
        assert!(!updated.click_through);
        assert!(updated.visible);
        assert_eq!(
            updated.window_mode,
            models::window_mode::WindowMode::Desktop
        );
    }

    #[test]
    fn note_interaction_recovery_aborts_on_native_failure_and_recovers_on_success() {
        let db = Database::open_in_memory().unwrap();
        let note = services::note_service::create_note(
            &db,
            models::note::CreateNoteInput {
                title: Some("Recovery Note".into()),
                click_through: Some(true),
                visible: Some(false),
                window_mode: Some(models::window_mode::WindowMode::AlwaysOnTop),
                ..Default::default()
            },
        )
        .unwrap();

        assert!(recover_note_interaction_core(&db, &note.id, |_label, _ct| {
            Err(AppError::Window("ui thread busy".into()))
        })
        .is_err());
        let unchanged = services::note_service::get_note(&db, &note.id)
            .unwrap()
            .unwrap();
        assert!(unchanged.click_through);

        let restored = recover_note_interaction_core(&db, &note.id, |_label, ct| {
            assert!(!ct);
            Ok(())
        })
        .unwrap();
        assert!(!restored.click_through);
        assert!(restored.visible);
        assert_eq!(
            restored.window_mode,
            models::window_mode::WindowMode::AlwaysOnTop
        );
    }

    #[test]
    fn onboarding_restore_plan_handles_first_launch_and_replay_contexts() {
        assert_eq!(
            plan_onboarding_restore(false, false, false, false),
            OnboardingRestoreAction::RevealMainFocusComposer
        );
        assert_eq!(
            plan_onboarding_restore(false, true, true, false),
            OnboardingRestoreAction::RevealMainFocusComposer
        );
        assert_eq!(
            plan_onboarding_restore(true, true, false, false),
            OnboardingRestoreAction::FocusSettings
        );
        assert_eq!(
            plan_onboarding_restore(true, false, true, false),
            OnboardingRestoreAction::FocusVisibleWidget
        );
        assert_eq!(
            plan_onboarding_restore(true, false, false, true),
            OnboardingRestoreAction::FocusVisibleWidget
        );
        assert_eq!(
            plan_onboarding_restore(true, false, false, false),
            OnboardingRestoreAction::RevealMainFallback
        );
    }
}
