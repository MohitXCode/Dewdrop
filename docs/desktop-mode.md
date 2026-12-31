# Desktop Mode & Window Modes

Dewdrop supports three mutually exclusive window modes per widget and per Sticky Note (`012_window_modes.sql`):

| Mode              | Stored value    | Behavior                                                                                                                                                        |
| ----------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Normal**        | `normal`        | Standard floating window in normal Z-order (default).                                                                                                           |
| **Always on Top** | `always_on_top` | Uses Win32 `HWND_TOPMOST` so the window stays above other apps.                                                                                                 |
| **Desktop Mode**  | `desktop`       | Uses Win32 `HWND_BOTTOM` with a lightweight `WM_WINDOWPOSCHANGING` subclass so the window stays behind regular application windows while remaining interactive. |

Utility windows (Quick Capture, Productivity Insights, dialogs) are intentionally excluded from Desktop Mode.

## Architecture (Supported Win32 APIs Only)

Dewdrop implements Desktop Mode in `src-tauri/src/platform/window_mode.rs` using only officially supported Win32 APIs:

- `SetWindowPos` (`HWND_BOTTOM`, `HWND_NOTOPMOST`, `HWND_TOPMOST`, `SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE`)
- `SetWindowSubclass` / `RemoveWindowSubclass` / `DefSubclassProc` (`comctl32.dll`) on the main UI thread
- `WM_WINDOWPOSCHANGING` guard keeping Desktop Mode windows at `HWND_BOTTOM` without polling timers or focus-stealing loops
- Automatic subclass cleanup on mode exit and `WM_NCDESTROY`

Dewdrop deliberately does **not** use undocumented `WorkerW` / `Progman` (`0x052C`) embedding, Explorer injection, or global Windows registry modifications. Keeping widgets as independent top-level WebView2 windows preserves transparent rounded edges, DPI scaling, keyboard/mouse input, and future Click-through Mode / Custom Backgrounds compatibility.

## Recovery Actions

Open the window mode menu and expand **Advanced window options** to enable Desktop Mode or Click-through. Select **Undo** within five seconds to undo the last activation on that window. Undo restores the prior mode, including Always on Top, and leaves unrelated settings unchanged.

For a single desktop widget, use **Settings → Widgets → Bring to front**. For all widgets and active notes, choose **Restore all widgets** at the top of the tray menu or use the registered recovery shortcut. This turns off click-through, returns Desktop Mode to Normal and brings visible windows forward. Pinned windows stay pinned. Hidden windows remain hidden.

If a Desktop Mode or off-screen window is ever hard to reach, use the Dewdrop system tray menu:

- **Reset all window modes to Normal** — switches every widget and eligible (non-archived, non-deleted) Sticky Note back to `normal` while preserving intentionally hidden visibility.
- **Disable click-through for all windows** — restores mouse interaction across all widgets and Sticky Notes (see [Click-through Mode](./click-through.md)).
- **Open interactive Settings** — restores mouse interaction for the active Settings host window if needed and opens Settings.
- **Recover off-screen windows** — clears saved coordinates, centers widgets on the active display, and re-applies each widget's mode.
- **Show all widgets** — restores all hidden widgets.

If a native Win32 call or UI-thread dispatch fails, Dewdrop rolls back persisted state via `apply_window_mode_checked` (and `apply_click_through_checked` for click-through toggles), falls back to `Normal` mode, and surfaces an error to the frontend so native window, database, and UI remain synchronized.

## Known Limitations

- **`Win+D` (Show Desktop):** Because widgets remain top-level windows without undocumented `WorkerW` embedding, `Win+D` may minimize Desktop Mode widgets on Windows 10/11. Use the tray menu to restore them.
- **Disruptive tests:** Explorer restart, physical display disconnection, and sleep/resume transitions are not executed automatically against the host OS.
