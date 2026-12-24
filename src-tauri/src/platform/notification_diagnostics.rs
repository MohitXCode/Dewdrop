use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NotificationDiagnostics {
    /// "available" | "disabled" | "unknown"
    pub status: String,
    /// "granted" | "denied" | "prompt" | "unsupported"
    pub permission_state: String,
    /// Confirmed global Windows ToastEnabled state when readable
    pub windows_global_enabled: Option<bool>,
    /// Confirmed per-app Windows notification Enabled state when readable
    pub windows_app_enabled: Option<bool>,
    /// "global_disabled" | "app_disabled" | "permission_denied" | None
    pub restriction_reason: Option<String>,
    /// Whether this platform can open OS notification settings
    pub can_open_system_settings: bool,
}

pub fn evaluate_notification_diagnostics(
    permission_state: &str,
    windows_global_enabled: Option<bool>,
    windows_app_enabled: Option<bool>,
    can_open_system_settings: bool,
) -> NotificationDiagnostics {
    if windows_global_enabled == Some(false) {
        return NotificationDiagnostics {
            status: "disabled".into(),
            permission_state: permission_state.into(),
            windows_global_enabled,
            windows_app_enabled,
            restriction_reason: Some("global_disabled".into()),
            can_open_system_settings,
        };
    }

    if windows_app_enabled == Some(false) {
        return NotificationDiagnostics {
            status: "disabled".into(),
            permission_state: permission_state.into(),
            windows_global_enabled,
            windows_app_enabled,
            restriction_reason: Some("app_disabled".into()),
            can_open_system_settings,
        };
    }

    if permission_state == "denied" {
        return NotificationDiagnostics {
            status: "disabled".into(),
            permission_state: permission_state.into(),
            windows_global_enabled,
            windows_app_enabled,
            restriction_reason: Some("permission_denied".into()),
            can_open_system_settings,
        };
    }

    let status = if permission_state == "unsupported" {
        "unknown"
    } else if windows_global_enabled == Some(true)
        || windows_app_enabled == Some(true)
        || permission_state == "granted"
    {
        "available"
    } else {
        "unknown"
    };

    NotificationDiagnostics {
        status: status.into(),
        permission_state: permission_state.into(),
        windows_global_enabled,
        windows_app_enabled,
        restriction_reason: None,
        can_open_system_settings,
    }
}

#[cfg(windows)]
mod win_reg {
    use std::ffi::c_void;

    const HKEY_CURRENT_USER: isize = -2147483647; // 0x80000001
    const KEY_READ: u32 = 0x20019;
    const REG_DWORD: u32 = 4;
    const ERROR_SUCCESS: i32 = 0;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            hkey: isize,
            lp_sub_key: *const u16,
            ul_options: u32,
            sam_desired: u32,
            phk_result: *mut isize,
        ) -> i32;

        fn RegQueryValueExW(
            hkey: isize,
            lp_value_name: *const u16,
            lp_reserved: *const u32,
            lp_type: *mut u32,
            lp_data: *mut c_void,
            lpcb_data: *mut u32,
        ) -> i32;

        fn RegCloseKey(hkey: isize) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Reads a REG_DWORD value from HKCU using standard Win32 Advapi32 APIs (read-only).
    pub fn read_hkcu_dword_bool(sub_key: &str, value_name: &str) -> Option<bool> {
        let wide_sub = to_wide_null(sub_key);
        let wide_val = to_wide_null(value_name);
        let mut hkey: isize = 0;
        // SAFETY: Valid null-terminated UTF-16 strings and out-pointer; read-only KEY_READ.
        let open_res =
            unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, wide_sub.as_ptr(), 0, KEY_READ, &mut hkey) };
        if open_res != ERROR_SUCCESS || hkey == 0 {
            return None;
        }

        let mut reg_type: u32 = 0;
        let mut data: u32 = 0;
        let mut data_size: u32 = std::mem::size_of::<u32>() as u32;
        // SAFETY: Valid open HKEY, stack-allocated u32 buffer and size.
        let query_res = unsafe {
            RegQueryValueExW(
                hkey,
                wide_val.as_ptr(),
                std::ptr::null(),
                &mut reg_type,
                (&mut data as *mut u32).cast::<c_void>(),
                &mut data_size,
            )
        };
        // SAFETY: Close the handle opened above.
        unsafe {
            RegCloseKey(hkey);
        }

        if query_res == ERROR_SUCCESS && reg_type == REG_DWORD {
            Some(data != 0)
        } else {
            None
        }
    }
}

pub fn inspect_notification_diagnostics(
    app_identifier: &str,
    permission_state: &str,
) -> NotificationDiagnostics {
    #[cfg(windows)]
    {
        let global_enabled = win_reg::read_hkcu_dword_bool(
            r"Software\Microsoft\Windows\CurrentVersion\PushNotifications",
            "ToastEnabled",
        );
        let app_key = format!(
            r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\{app_identifier}"
        );
        let app_enabled = win_reg::read_hkcu_dword_bool(&app_key, "Enabled");
        evaluate_notification_diagnostics(permission_state, global_enabled, app_enabled, true)
    }

    #[cfg(not(windows))]
    {
        let _ = app_identifier;
        evaluate_notification_diagnostics(permission_state, None, None, false)
    }
}

pub fn open_os_notification_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:notifications")
            .spawn()
            .map_err(|err| format!("Failed to open Windows notification settings: {err}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err("Opening system notification settings is only supported on Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_global_windows_notifications_disabled() {
        let diag = evaluate_notification_diagnostics("granted", Some(false), None, true);
        assert_eq!(diag.status, "disabled");
        assert_eq!(diag.restriction_reason.as_deref(), Some("global_disabled"));
        assert_eq!(diag.windows_global_enabled, Some(false));
    }

    #[test]
    fn detects_app_specific_windows_notifications_disabled() {
        let diag = evaluate_notification_diagnostics("granted", Some(true), Some(false), true);
        assert_eq!(diag.status, "disabled");
        assert_eq!(diag.restriction_reason.as_deref(), Some("app_disabled"));
        assert_eq!(diag.windows_app_enabled, Some(false));
    }

    #[test]
    fn detects_permission_denied_when_registry_is_unset() {
        let diag = evaluate_notification_diagnostics("denied", None, None, true);
        assert_eq!(diag.status, "disabled");
        assert_eq!(
            diag.restriction_reason.as_deref(),
            Some("permission_denied")
        );
    }

    #[test]
    fn reports_available_when_global_and_permission_are_enabled() {
        let diag = evaluate_notification_diagnostics("granted", Some(true), None, true);
        assert_eq!(diag.status, "available");
        assert_eq!(diag.restriction_reason, None);
    }

    #[test]
    fn reports_unknown_on_unsupported_environments() {
        let diag = evaluate_notification_diagnostics("unsupported", None, None, false);
        assert_eq!(diag.status, "unknown");
        assert_eq!(diag.restriction_reason, None);
        assert!(!diag.can_open_system_settings);
    }
}
