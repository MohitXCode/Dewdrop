# Click-through Mode

Click-through Mode (`013_click_through.sql`) is an independent boolean setting (`click_through`) that lets mouse clicks pass straight through a Dewdrop widget or Sticky Note to the applications behind it.

It combines freely with any window mode (`normal`, `always_on_top`, or `desktop`) and is excluded from utility windows (Quick Capture, Settings, Productivity Insights, dialogs).

## How It Works

- Uses Tauri v2's supported `window.set_ignore_cursor_events(enabled)` API (Win32 `WS_EX_TRANSPARENT | WS_EX_LAYERED` under the hood) dispatched safely on the main UI thread via `apply_click_through_checked`.
- Zero polling, zero global mouse hooks, zero extra processes.
- On startup, all widgets and Sticky Notes default back to interactive (`click_through = 0`) unless **Restore click-through on startup** (`restoreClickThroughOnStartup`, default `false`) is explicitly enabled and system tray recovery is verified available.
- Optional configurable emergency recovery shortcut (`Ctrl+Shift+L` default, disabled by default) checks conflicts against all Dewdrop shortcuts and OS registrations, and disables click-through globally without enabling it elsewhere.
- First-time activation displays a confirmation dialog explaining how to recover interaction from the system tray (and displays the emergency shortcut only when confirmed registered).
- Cannot be enabled while **Settings** is open inside the same widget, or while a Sticky Note has active text composition or unsaved edits that fail to flush to SQLite.
- System tray provides **Disable click-through for all windows**, **Open interactive Settings**, and per-widget / per-note restore items (respecting Sticky Note title privacy).
- Failed native operations roll back in both enable and disable directions so database, native window, and UI always agree.

## My widget is visible but I cannot click it

You can always regain interaction outside the affected window:

1. **System Tray (recommended):** Right-click the Dewdrop icon in the Windows notification area and select **Disable click-through for all windows**, **Open interactive Settings**, or click the affected widget/note item marked `(click-through — restore)`.
2. **Emergency Shortcut (if enabled):** Press your configured recovery shortcut (default `Ctrl+Shift+L`) to disable click-through across all windows.
3. **Restart Dewdrop:** Unless **Restore click-through on startup** is enabled, click-through resets to **Off** on launch.
4. **Settings → Widgets:** From any interactive widget, open **Settings → Widgets** and toggle **Click-through** off or click **Disable all**.

_Note:_ Hidden widgets and notes remain hidden during global click-through recovery.
