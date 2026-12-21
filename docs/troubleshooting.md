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

### Frosted-glass blur does not render on older systems

CSS `backdrop-filter` translucency depends on OS compositor and WebView2 support. Dewdrop falls back gracefully to a solid or semi-transparent slate surface using `--dewdrop-opacity`.
