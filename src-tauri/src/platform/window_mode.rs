use std::collections::HashMap;
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewWindow};

use crate::models::error::{AppError, AppResult};
use crate::models::window_mode::WindowMode;

fn window_mode_generations() -> &'static Mutex<HashMap<String, u64>> {
    static MAP: OnceLock<Mutex<HashMap<String, u64>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Reserves the next monotonic sequence number for a window's mode transition.
pub fn next_mode_generation(label: &str) -> u64 {
    let mut map = window_mode_generations()
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let entry = map.entry(label.to_string()).or_insert(0);
    *entry = entry.saturating_add(1);
    *entry
}

/// Returns true only if `seq` is still the latest mode transition requested for `label`.
pub fn is_latest_mode_generation(label: &str, seq: u64) -> bool {
    window_mode_generations()
        .lock()
        .map(|m| m.get(label).copied().unwrap_or(0) == seq)
        .unwrap_or(false)
}

/// Dispatches `apply_window_mode` onto the main UI thread and waits briefly for the actual result.
/// Stale requests (superseded by a newer transition or timed out) are skipped safely.
/// On native failure, the window is forced back to `WindowMode::Normal` and `Err` is returned
/// so callers persist `Normal` — keeping native, persisted, and UI state strictly aligned.
pub fn apply_window_mode_checked(app: &AppHandle, label: &str, mode: WindowMode) -> AppResult<()> {
    let seq = next_mode_generation(label);
    let (tx, rx) = mpsc::sync_channel::<AppResult<()>>(1);
    let app_clone = app.clone();
    let label_owned = label.to_string();
    app.run_on_main_thread(move || {
        if !is_latest_mode_generation(&label_owned, seq) {
            let _ = tx.send(Ok(()));
            return;
        }
        let res = match app_clone.get_webview_window(&label_owned) {
            Some(window) => match apply_window_mode(&window, mode) {
                Ok(()) => Ok(()),
                Err(err) => {
                    eprintln!(
                        "[dewdrop] window mode '{:?}' failed for '{label_owned}': {err}; falling back to Normal",
                        mode
                    );
                    let _ = apply_window_mode(&window, WindowMode::Normal);
                    Err(err)
                }
            },
            None => Ok(()),
        };
        let _ = tx.send(res);
    })
    .map_err(|err| AppError::Window(format!("Failed to dispatch window mode change: {err}")))?;

    match rx.recv_timeout(Duration::from_secs(2)) {
        Ok(res) => res,
        Err(_) => {
            // Advance generation so the late UI-thread closure becomes a safe no-op.
            let _ = next_mode_generation(label);
            Err(AppError::Window(
                "Timed out applying window mode on UI thread.".into(),
            ))
        }
    }
}

/// Best-effort main-thread dispatch for startup/lifecycle hooks where rollback is not applicable.
pub fn apply_window_mode_on_main_thread(app: &AppHandle, label: &str, mode: WindowMode) {
    let seq = next_mode_generation(label);
    let app_clone = app.clone();
    let label_owned = label.to_string();
    let _ = app.run_on_main_thread(move || {
        if !is_latest_mode_generation(&label_owned, seq) {
            return;
        }
        if let Some(window) = app_clone.get_webview_window(&label_owned) {
            if let Err(err) = apply_window_mode(&window, mode) {
                eprintln!(
                    "[dewdrop] window mode '{:?}' failed for '{label_owned}': {err}; falling back to Normal",
                    mode
                );
                let _ = apply_window_mode(&window, WindowMode::Normal);
            }
        }
    });
}

static CLICK_THROUGH_GENERATIONS: OnceLock<Mutex<HashMap<String, u64>>> = OnceLock::new();

fn click_through_generations() -> &'static Mutex<HashMap<String, u64>> {
    CLICK_THROUGH_GENERATIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn next_click_through_generation(label: &str) -> u64 {
    let mut map = click_through_generations()
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let entry = map.entry(label.to_string()).or_insert(0);
    *entry = entry.saturating_add(1);
    *entry
}

pub fn is_latest_click_through_generation(label: &str, seq: u64) -> bool {
    click_through_generations()
        .lock()
        .map(|m| m.get(label).copied().unwrap_or(0) == seq)
        .unwrap_or(false)
}

/// Applies cursor click-through (`set_ignore_cursor_events`) on the main UI thread.
/// Uses a dedicated generation guard so stale/timed-out closures never override newer recovery calls.
/// Never falsely reports success when disabling click-through fails.
pub fn apply_click_through_checked(app: &AppHandle, label: &str, enabled: bool) -> AppResult<()> {
    let seq = next_click_through_generation(label);
    let (tx, rx) = mpsc::sync_channel::<AppResult<()>>(1);
    let app_clone = app.clone();
    let label_owned = label.to_string();
    app.run_on_main_thread(move || {
        if !is_latest_click_through_generation(&label_owned, seq) {
            let _ = tx.send(Ok(()));
            return;
        }
        let res = match app_clone.get_webview_window(&label_owned) {
            Some(window) => match window.set_ignore_cursor_events(enabled) {
                Ok(()) => Ok(()),
                Err(err) => {
                    if enabled {
                        // Fail safe to interactive mode when enabling fails.
                        let _ = window.set_ignore_cursor_events(false);
                    }
                    Err(AppError::Window(format!(
                        "Failed to set click-through={enabled} for '{label_owned}': {err}"
                    )))
                }
            },
            None => Ok(()),
        };
        let _ = tx.send(res);
    })
    .map_err(|err| AppError::Window(format!("Failed to dispatch click-through change: {err}")))?;

    match rx.recv_timeout(Duration::from_secs(2)) {
        Ok(res) => res,
        Err(_) => {
            let _ = next_click_through_generation(label);
            Err(AppError::Window(
                "Timed out applying click-through on UI thread.".into(),
            ))
        }
    }
}

pub fn apply_click_through_on_main_thread(app: &AppHandle, label: &str, enabled: bool) {
    let seq = next_click_through_generation(label);
    let app_clone = app.clone();
    let label_owned = label.to_string();
    let _ = app.run_on_main_thread(move || {
        if !is_latest_click_through_generation(&label_owned, seq) {
            return;
        }
        if let Some(window) = app_clone.get_webview_window(&label_owned) {
            if let Err(err) = window.set_ignore_cursor_events(enabled) {
                eprintln!("[dewdrop] click-through={enabled} failed for '{label_owned}': {err}");
                if enabled {
                    let _ = window.set_ignore_cursor_events(false);
                }
            }
        }
    });
}

/// Applies a mutually exclusive window mode to a top-level Dewdrop widget or sticky note window.
///
/// Uses officially supported Win32 APIs (`SetWindowPos` with `HWND_BOTTOM`, `SetWindowSubclass`
/// for `WM_WINDOWPOSCHANGING`) without `WorkerW` embedding, Explorer injection, or global OS edits.
/// On non-Windows platforms or if native calls fail, callers should fall back cleanly to `Normal`.
pub fn apply_window_mode(window: &WebviewWindow, mode: WindowMode) -> AppResult<()> {
    #[cfg(windows)]
    {
        windows_impl::apply(window, mode)
    }
    #[cfg(not(windows))]
    {
        let _ = window.set_always_on_top(mode.is_always_on_top());
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_stale_mode_generation_after_newer_request_or_timeout() {
        let label = "test-window-gen-guard";
        let g1 = next_mode_generation(label);
        assert!(is_latest_mode_generation(label, g1));
        let g2 = next_mode_generation(label);
        assert!(!is_latest_mode_generation(label, g1));
        assert!(is_latest_mode_generation(label, g2));
    }

    #[test]
    fn rejects_stale_click_through_generation_after_newer_recovery() {
        let label = "test-ct-gen-guard";
        let c1 = next_click_through_generation(label);
        assert!(is_latest_click_through_generation(label, c1));
        let c2 = next_click_through_generation(label);
        assert!(!is_latest_click_through_generation(label, c1));
        assert!(is_latest_click_through_generation(label, c2));
    }
}

/// Explicitly sends a window back to the front of the normal Z-order (used by recovery actions).
pub fn bring_to_front_normal(window: &WebviewWindow) -> AppResult<()> {
    apply_window_mode(window, WindowMode::Normal)?;
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    Ok(())
}

/// Returns the count of windows currently guarded by the Desktop Mode Win32 subclass.
#[cfg(windows)]
pub fn active_desktop_subclass_count() -> usize {
    windows_impl::active_count()
}

#[cfg(not(windows))]
pub fn active_desktop_subclass_count() -> usize {
    0
}

#[cfg(windows)]
mod windows_impl {
    use std::collections::HashSet;
    use std::ffi::c_void;
    use std::sync::{Mutex, OnceLock};

    use tauri::WebviewWindow;

    use crate::models::error::{AppError, AppResult};
    use crate::models::window_mode::WindowMode;

    const SUBCLASS_ID: usize = 0x4445_5744; // "DEWD"
    const WM_NCDESTROY: u32 = 0x0082;
    const WM_WINDOWPOSCHANGING: u32 = 0x0046;

    const HWND_TOP: isize = 0;
    const HWND_BOTTOM: isize = 1;
    const HWND_TOPMOST: isize = -1;
    const HWND_NOTOPMOST: isize = -2;

    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;

    #[repr(C)]
    struct WindowPos {
        hwnd: isize,
        hwnd_insert_after: isize,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        flags: u32,
    }

    type SubclassProc = unsafe extern "system" fn(
        hwnd: isize,
        msg: u32,
        wparam: usize,
        lparam: isize,
        id_subclass: usize,
        ref_data: usize,
    ) -> isize;

    #[link(name = "user32")]
    extern "system" {
        fn IsWindow(hwnd: isize) -> i32;
        fn SetWindowPos(
            hwnd: isize,
            hwnd_insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> i32;
    }

    #[link(name = "comctl32")]
    extern "system" {
        fn SetWindowSubclass(
            hwnd: isize,
            pfn_subclass: SubclassProc,
            id_subclass: usize,
            dw_ref_data: usize,
        ) -> i32;
        fn RemoveWindowSubclass(hwnd: isize, pfn_subclass: SubclassProc, id_subclass: usize)
            -> i32;
        fn DefSubclassProc(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize;
    }

    fn tracked_hwnds() -> &'static Mutex<HashSet<isize>> {
        static SET: OnceLock<Mutex<HashSet<isize>>> = OnceLock::new();
        SET.get_or_init(|| Mutex::new(HashSet::new()))
    }

    pub fn active_count() -> usize {
        tracked_hwnds().lock().map(|s| s.len()).unwrap_or(0)
    }

    fn is_tracked(hwnd: isize) -> bool {
        tracked_hwnds()
            .lock()
            .map(|s| s.contains(&hwnd))
            .unwrap_or(false)
    }

    fn untrack(hwnd: isize) {
        if let Ok(mut s) = tracked_hwnds().lock() {
            s.remove(&hwnd);
        }
    }

    fn track(hwnd: isize) {
        if let Ok(mut s) = tracked_hwnds().lock() {
            s.insert(hwnd);
        }
    }

    unsafe extern "system" fn desktop_mode_subclass_proc(
        hwnd: isize,
        msg: u32,
        wparam: usize,
        lparam: isize,
        id_subclass: usize,
        _ref_data: usize,
    ) -> isize {
        match msg {
            WM_WINDOWPOSCHANGING if lparam != 0 && is_tracked(hwnd) => {
                // Keep desktop-mode widgets at HWND_BOTTOM without stealing focus or polling.
                let wp = &mut *(lparam as *mut WindowPos);
                wp.hwnd_insert_after = HWND_BOTTOM;
                wp.flags &= !SWP_NOZORDER;
            }
            WM_NCDESTROY => {
                untrack(hwnd);
                let _ = RemoveWindowSubclass(hwnd, desktop_mode_subclass_proc, id_subclass);
            }
            _ => {}
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    fn remove_subclass(hwnd: isize) {
        untrack(hwnd);
        // SAFETY: Validating IsWindow avoids calling comctl32 on a destroyed HWND.
        unsafe {
            if IsWindow(hwnd) != 0 {
                let _ = RemoveWindowSubclass(hwnd, desktop_mode_subclass_proc, SUBCLASS_ID);
            }
        }
    }

    fn install_subclass(hwnd: isize) -> AppResult<()> {
        track(hwnd);
        // SAFETY: Window handle is validated by IsWindow before installing our idempotent subclass.
        let ok = unsafe {
            if IsWindow(hwnd) == 0 {
                untrack(hwnd);
                return Err(AppError::Validation(
                    "Window handle is no longer valid.".into(),
                ));
            }
            SetWindowSubclass(hwnd, desktop_mode_subclass_proc, SUBCLASS_ID, 0)
        };
        if ok == 0 {
            untrack(hwnd);
            return Err(AppError::Io(std::io::Error::other(
                "SetWindowSubclass failed while enabling Desktop Mode.",
            )));
        }
        Ok(())
    }

    fn hwnd_from_window(window: &WebviewWindow) -> AppResult<isize> {
        let raw = window
            .hwnd()
            .map_err(|err| AppError::Io(std::io::Error::other(err.to_string())))?;
        let ptr: *mut c_void = raw.0;
        let val = ptr as isize;
        if val == 0 {
            return Err(AppError::Validation("Window HWND is null.".into()));
        }
        Ok(val)
    }

    pub fn apply(window: &WebviewWindow, mode: WindowMode) -> AppResult<()> {
        let hwnd = hwnd_from_window(window)?;
        let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;

        match mode {
            WindowMode::Normal => {
                remove_subclass(hwnd);
                let _ = window.set_always_on_top(false);
                // SAFETY: Supported Win32 Z-order restore to non-topmost normal layer.
                let ok = unsafe { SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags) };
                if ok == 0 {
                    return Err(AppError::Io(std::io::Error::last_os_error()));
                }
                let _ = unsafe { SetWindowPos(hwnd, HWND_TOP, 0, 0, 0, 0, flags) };
                Ok(())
            }
            WindowMode::AlwaysOnTop => {
                remove_subclass(hwnd);
                let _ = window.set_always_on_top(true);
                // SAFETY: Supported Win32 topmost placement.
                let ok = unsafe { SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags) };
                if ok == 0 {
                    return Err(AppError::Io(std::io::Error::last_os_error()));
                }
                Ok(())
            }
            WindowMode::Desktop => {
                let _ = window.set_always_on_top(false);
                // First clear topmost before sinking to HWND_BOTTOM.
                unsafe {
                    let _ = SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags);
                }
                install_subclass(hwnd)?;
                // SAFETY: Supported Win32 placement at bottom of non-topmost Z-order.
                let ok = unsafe { SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, flags) };
                if ok == 0 {
                    remove_subclass(hwnd);
                    return Err(AppError::Io(std::io::Error::last_os_error()));
                }
                Ok(())
            }
        }
    }
}
