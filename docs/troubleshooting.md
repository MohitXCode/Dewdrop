# Troubleshooting

## Development Issues

### `pnpm` script execution disabled on Windows PowerShell

If PowerShell blocks `pnpm.ps1` with an execution policy error, run `pnpm.cmd` directly or execute scripts from Command Prompt / Git Bash.

### Missing C++ linker or WebView2 on Windows

- Ensure Visual Studio Build Tools with the **Desktop development with C++** workload is installed.
- Confirm Microsoft Edge WebView2 Runtime is installed (standard on Windows 11).

### `tauri` CLI not found in Cargo

Dewdrop installs `@tauri-apps/cli` as a workspace devDependency. Run `pnpm dev:app` (isolated Dev build), `pnpm qa:dev` (isolated QA build), or `pnpm tauri build` (production installer) instead of `cargo tauri`.

## Runtime Issues

### Widget window appears off-screen after disconnecting a monitor

Close Dewdrop and remove or reset saved coordinates in `%APPDATA%\app.dewdrop.desktop\dewdrop.db`, or use `Alt+Space` -> `Move` while the window is focused in the taskbar.

### My widget is visible but I cannot click it

Click-through Mode is enabled on that widget or Sticky Note, so mouse clicks pass through to the desktop or windows underneath. To restore normal interaction:

- **System tray:** Right-click the Dewdrop tray icon and choose **Disable click-through for all windows**, **Open interactive Settings**, or the individual **Restore interaction: ...** item under **Widgets** / **Notes**.
- **Emergency shortcut (if enabled):** Press your configured emergency recovery shortcut (default `Ctrl+Shift+L`) when enabled in **Settings → Widgets**.
- **Restart Dewdrop:** With **Restore click-through on startup** disabled (default), restarting Dewdrop resets all windows to interactive.

### Frosted-glass blur does not render on older systems

CSS `backdrop-filter` translucency depends on OS compositor and WebView2 support. Dewdrop falls back gracefully to a solid or semi-transparent slate surface using `--dewdrop-opacity`.

### Background image fails to import or shows "missing"

- **Unsupported or oversized image:** Dewdrop accepts local **PNG, JPG, JPEG, and WebP** files up to `15 MB` and `12,000 px` per edge (`128 MB` decoded). Verify the file is a valid image and not corrupted or password-protected.
- **Missing managed image:** If a managed file under `backgrounds/` was deleted externally or omitted from a backup export, Dewdrop falls back cleanly to the Default background and lets you **Choose / Replace** or **Reset** the background.
