# Known Limitations (v0.4.0)

This document tracks verified non-blocking limitations in Dewdrop **v0.4.0 — Desktop Workspace Update**.

1. **Unsigned Windows Installers (Public Beta):**
   - Dewdrop installers (`.exe` NSIS and `.msi` WiX) are currently unsigned. Windows SmartScreen may display an "Unknown publisher" prompt on first run. Users should verify the published `SHA256SUMS.txt` checksums before running.
2. **Windows Primary Target:**
   - Windows 10 and Windows 11 (`x64` with Microsoft Edge WebView2) are the verified primary platforms. macOS and Linux builds remain future milestones.
3. **Desktop Mode & `Win+D` / Show Desktop:**
   - Desktop Mode uses officially supported `SetWindowPos(HWND_BOTTOM)` and `SetWindowSubclass` (`WM_WINDOWPOSCHANGING`) rather than `WorkerW` embedding or Explorer injection. Pressing `Win+D` minimizes top-level windows until restored, matching standard Windows top-level window behavior.
4. **Click-Through Startup Default & Recovery:**
   - `restoreClickThroughOnStartup` defaults to `false` to prevent accidental lockouts. Click-through widgets can always be restored via the Windows system tray menu or the configurable emergency shortcut (`Ctrl+Shift+L` default when enabled).
5. **Reference-Only Task Attachments:**
   - Local files and folders attached to tasks are stored as path references only. Moving or renaming the original file on disk marks the attachment as missing until relinked. Executables and scripts reveal in Windows Explorer rather than launching directly.
6. **Local-Only Background Images & `.dewtheme` Sharing:**
   - Custom background images (`PNG`/`JPG`/`JPEG`/`WebP`) are normalized and stored locally under `%APPDATA%\app.dewdrop.desktop\backgrounds\` with EXIF metadata stripped. Portable `.dewtheme` files are shared manually as local files—there is no cloud theme gallery.
7. **Automated UIA & Pre-Tag Manual Foreground Checks:**
   - Automated background UIA (`agent-desktop`) cannot drive modal Windows `#32770` file/save dialogs or traverse all 5,000 virtualized/batched items in a single UIA snapshot (`private file DACL grants an untrusted principal`). Live Windows Narrator traversal, live OS High Contrast desktop verification, and interactive `#32770` dialog confirmation remain manual pre-tag checks.
