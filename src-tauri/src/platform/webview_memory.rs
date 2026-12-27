use tauri::WebviewWindow;

/// Advises WebView2 to lower or restore its memory usage target for a hidden/shown window.
/// On non-Windows platforms this is a safe no-op.
#[cfg(windows)]
pub fn set_webview_low_memory(window: &WebviewWindow, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;

    let debug_log = std::env::var("DEWDROP_QC_DEBUG_MEMORY").is_ok_and(|v| v == "1")
        || std::env::var("DEWDROP_MAIN_DEBUG_MEMORY").is_ok_and(|v| v == "1");
    let _ = window.with_webview(move |webview| {
        // SAFETY: WebView2 COM calls run on the WebView UI thread inside `with_webview`.
        unsafe {
            match webview.controller().CoreWebView2() {
                Ok(core) => match core.cast::<ICoreWebView2_19>() {
                    Ok(core19) => {
                        let level = if low {
                            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                        } else {
                            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                        };
                        match core19.SetMemoryUsageTargetLevel(level) {
                            Ok(()) => {
                                if debug_log {
                                    eprintln!(
                                        "[webview-memory] SetMemoryUsageTargetLevel({}) -> Ok",
                                        if low { "LOW" } else { "NORMAL" }
                                    );
                                }
                            }
                            Err(err) => {
                                eprintln!(
                                    "[webview-memory] SetMemoryUsageTargetLevel({}) failed: {err}",
                                    if low { "LOW" } else { "NORMAL" }
                                );
                            }
                        }
                    }
                    Err(err) => {
                        if debug_log {
                            eprintln!(
                                "[webview-memory] ICoreWebView2_19 unavailable (fallback no-op): {err}"
                            );
                        }
                    }
                },
                Err(err) => {
                    if debug_log {
                        eprintln!("[webview-memory] CoreWebView2() failed: {err}");
                    }
                }
            }
        }
    });
}

#[cfg(not(windows))]
pub fn set_webview_low_memory(_window: &WebviewWindow, _low: bool) {}

/// Updates WebView2 controller visibility (`ICoreWebView2Controller::SetIsVisible`).
/// Required before `ICoreWebView2_3::TrySuspend`, and restored before `Resume`.
#[cfg(windows)]
pub fn set_webview_controller_visible(window: &WebviewWindow, visible: bool) {
    let debug_log = std::env::var("DEWDROP_MAIN_DEBUG_MEMORY").is_ok_and(|v| v == "1");
    let _ = window.with_webview(move |webview| {
        // SAFETY: WebView2 COM calls run on the WebView UI thread inside `with_webview`.
        unsafe {
            let res = webview.controller().SetIsVisible(visible);
            if debug_log {
                eprintln!("[webview-memory] Controller::SetIsVisible({visible}) -> {res:?}");
            }
        }
    });
}

#[cfg(not(windows))]
pub fn set_webview_controller_visible(_window: &WebviewWindow, _visible: bool) {}

#[cfg(windows)]
type SuspendCompleteSlot = std::sync::Arc<std::sync::Mutex<Option<Box<dyn FnOnce(bool) + Send>>>>;

#[cfg(windows)]
#[windows_core::implement(
    webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2TrySuspendCompletedHandler
)]
struct TrySuspendHandler {
    callback: SuspendCompleteSlot,
}

#[cfg(windows)]
impl webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2TrySuspendCompletedHandler_Impl
    for TrySuspendHandler_Impl
{
    fn Invoke(
        &self,
        error_code: windows_core::HRESULT,
        is_successful: windows_core::BOOL,
    ) -> windows_core::Result<()> {
        let ok = error_code.is_ok() && is_successful.as_bool();
        if std::env::var("DEWDROP_MAIN_DEBUG_MEMORY").is_ok_and(|v| v == "1") {
            eprintln!("[webview-memory] TrySuspendCompleted(hr={error_code:?}, ok={ok})");
        }
        let cb = self.callback.lock().ok().and_then(|mut guard| guard.take());
        if let Some(cb) = cb {
            cb(ok);
        }
        Ok(())
    }
}

/// Attempts to suspend a hidden WebView2 instance via `ICoreWebView2_3::TrySuspend`.
/// Sets `Controller::SetIsVisible(false)` first as required by WebView2.
/// Invokes `on_complete(false)` safely if the API is unsupported or fails.
#[cfg(windows)]
pub fn try_suspend_webview<F>(window: &WebviewWindow, on_complete: F)
where
    F: FnOnce(bool) + Send + 'static,
{
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2TrySuspendCompletedHandler, ICoreWebView2_3,
    };
    use windows_core::Interface;

    let debug_log = std::env::var("DEWDROP_MAIN_DEBUG_MEMORY").is_ok_and(|v| v == "1");
    let cb_slot = std::sync::Arc::new(std::sync::Mutex::new(Some(
        Box::new(on_complete) as Box<dyn FnOnce(bool) + Send>
    )));
    let cb_slot_dispatch = std::sync::Arc::clone(&cb_slot);

    let dispatch_result = window.with_webview(move |webview| {
        // SAFETY: WebView2 COM calls run on the WebView UI thread inside `with_webview`.
        unsafe {
            let controller = webview.controller();
            let _ = controller.SetIsVisible(false);

            let Ok(core) = controller.CoreWebView2() else {
                if let Some(cb) = cb_slot_dispatch.lock().ok().and_then(|mut g| g.take()) {
                    cb(false);
                }
                return;
            };
            let Ok(core3) = core.cast::<ICoreWebView2_3>() else {
                if debug_log {
                    eprintln!("[webview-memory] ICoreWebView2_3 unavailable (fallback no-op)");
                }
                if let Some(cb) = cb_slot_dispatch.lock().ok().and_then(|mut g| g.take()) {
                    cb(false);
                }
                return;
            };

            let handler: ICoreWebView2TrySuspendCompletedHandler = TrySuspendHandler {
                callback: std::sync::Arc::clone(&cb_slot_dispatch),
            }
            .into();

            if let Err(err) = core3.TrySuspend(&handler) {
                if debug_log {
                    eprintln!("[webview-memory] TrySuspend failed: {err}");
                }
                if let Some(cb) = cb_slot_dispatch.lock().ok().and_then(|mut g| g.take()) {
                    cb(false);
                }
            } else if debug_log {
                eprintln!("[webview-memory] TrySuspend() initiated");
            }
        }
    });

    if dispatch_result.is_err() {
        if let Some(cb) = cb_slot.lock().ok().and_then(|mut g| g.take()) {
            cb(false);
        }
    }
}

#[cfg(not(windows))]
pub fn try_suspend_webview<F>(_window: &WebviewWindow, on_complete: F)
where
    F: FnOnce(bool) + Send + 'static,
{
    on_complete(false);
}

/// Resumes a possibly suspended WebView2 instance, restores `MemoryUsageTargetLevel::NORMAL`,
/// and marks the WebView2 controller visible again.
#[cfg(windows)]
pub fn resume_and_restore_webview(window: &WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;

    let debug_log = std::env::var("DEWDROP_MAIN_DEBUG_MEMORY").is_ok_and(|v| v == "1");
    let _ = window.with_webview(move |webview| {
        // SAFETY: WebView2 COM calls run on the WebView UI thread inside `with_webview`.
        unsafe {
            let controller = webview.controller();
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                    let res = core3.Resume();
                    if debug_log {
                        eprintln!("[webview-memory] ICoreWebView2_3::Resume() -> {res:?}");
                    }
                }
                if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
                    let res = core19
                        .SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
                    if debug_log {
                        eprintln!("[webview-memory] SetMemoryUsageTargetLevel(NORMAL) -> {res:?}");
                    }
                }
            }
            let vis_res = controller.SetIsVisible(true);
            if debug_log {
                eprintln!("[webview-memory] Controller::SetIsVisible(true) -> {vis_res:?}");
            }
        }
    });
}

#[cfg(not(windows))]
pub fn resume_and_restore_webview(_window: &WebviewWindow) {}
