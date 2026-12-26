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

    let debug_log = std::env::var("DEWDROP_QC_DEBUG_MEMORY").is_ok_and(|v| v == "1");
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
                                        "[qc-memory] ICoreWebView2_19::SetMemoryUsageTargetLevel({}) -> Ok",
                                        if low { "LOW" } else { "NORMAL" }
                                    );
                                }
                            }
                            Err(err) => {
                                eprintln!(
                                    "[qc-memory] ICoreWebView2_19::SetMemoryUsageTargetLevel({}) failed: {err}",
                                    if low { "LOW" } else { "NORMAL" }
                                );
                            }
                        }
                    }
                    Err(err) => {
                        if debug_log {
                            eprintln!("[qc-memory] ICoreWebView2_19 unavailable (fallback no-op): {err}");
                        }
                    }
                },
                Err(err) => {
                    if debug_log {
                        eprintln!("[qc-memory] CoreWebView2() failed: {err}");
                    }
                }
            }
        }
    });
}

#[cfg(not(windows))]
pub fn set_webview_low_memory(_window: &WebviewWindow, _low: bool) {}
