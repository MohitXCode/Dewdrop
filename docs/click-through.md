# Click-through Mode

Click-through Mode (`013_click_through.sql`) is an independent boolean setting (`click_through`) that lets mouse clicks pass straight through a Dewdrop widget or Sticky Note to the applications behind it.

It combines freely with any window mode (`normal`, `always_on_top`, or `desktop`) and is excluded from utility windows (Quick Capture, Settings, Productivity Insights, dialogs).

## How It Works

- Uses Tauri v2's supported `window.set_ignore_cursor_events(enabled)` API (Win32 `WS_EX_TRANSPARENT | WS_EX_LAYERED` under the hood) dispatched safely on the main UI thread via `apply_click_through_checked`.
- Zero polling, zero global mouse hooks, zero extra processes.
- On startup, all widgets and Sticky Notes default back to interactive (`click_through = 0`) so users are never locked out after a restart.
- First-time activation displays a confirmation dialog explaining how to recover interaction from the system tray.
- Cannot be enabled while the Settings panel is open inside the widget.
- Failed native operations roll back cleanly when enabling and report errors honestly when disabling.

## My widget is visible but I cannot click it

You can always regain interaction outside the affected window:

1. **System Tray (recommended):** Right-click the Dewdrop icon in the Windows notification area and select **Disable click-through for all windows**.
2. **Restart Dewdrop:** Click-through automatically resets to **Off** on launch so every window becomes interactive again.
3. **Settings → Widgets:** From any interactive widget, open **Settings → Widgets** and toggle **Click-through** off for the affected widget.

_Note:_ Hidden widgets and notes remain hidden during global click-through recovery.
