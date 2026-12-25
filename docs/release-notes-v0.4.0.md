# Dewdrop v0.4.0 — The Desktop Workspace Update

Dewdrop `v0.4.0` transforms Dewdrop from a single desktop to-do widget into a calm, customizable local-first desktop workspace—adding multiple independent widgets, Sticky Notes, task links and file attachments, Desktop Mode, Click-through Mode, Custom Backgrounds, Image Studio, and a Personalization Library with portable `.dewtheme` sharing.

---

## Major New Features

### Multiple Desktop Widgets

- Open multiple independent task widgets side by side, each pinned to its own list or Smart View (`Inbox`, `Work`, `Personal`, `Today`, `Upcoming`, `Overdue`, `Completed`).
- Independent window size, position, pinning, window mode, visibility, and appearance overrides per widget.
- Manage all widgets in **Settings → Widgets** or the system tray **Widgets** submenu (**Show all**, **Hide all**, **New widget**, **Manage widgets...**, and individual restore actions).

### Sticky Notes

- Create lightweight, local-first desktop Sticky Notes with rich formatting (bold, italic, underline, strikethrough, bulleted/numbered lists, interactive checklists) and 10 light/dark color presets.
- IME-safe autosave with graceful flush-on-close, explicit **Convert to task** sheet, searchable **Settings → Notes** manager (Open, Pinned, Archived, Recently Deleted), and a privacy-safe tray **Notes** submenu (titles only).

### Task Links & Attachments

- Attach website URLs, local files, and local folders to tasks using reference-only storage (original files are never copied, moved, or deleted).
- Open links/files, reveal items in Windows Explorer, rename display labels, detect and relink missing paths, and undo task deletions with attachment restoration.

### Desktop Mode & Click-through Mode

- **Window Modes:** Choose **Normal**, **Always on Top**, or **Desktop Mode** (`HWND_BOTTOM` via supported Win32 APIs) independently for every widget and Sticky Note.
- **Click-through Mode:** Let mouse clicks pass through any widget or Sticky Note onto windows underneath, with first-time confirmation, Settings lockout protection, optional startup restore (`false` by default), an optional configurable emergency shortcut, and system tray recovery (**Disable click-through for all windows**, **Open interactive Settings**, individual restore).

### Custom Backgrounds, Image Studio & Personalization Library

- **Custom Backgrounds:** Choose from 12 curated WCAG AA themes or customize **Default**, **Solid**, **Gradient**, **Glass**, and **Image** modes with background-only opacity so task text stays crisp.
- **Image Studio:** Import local PNG, JPG, JPEG, or WebP images (up to 15 MB, EXIF orientation normalized and metadata stripped), drag to reposition, adjust framing, blur, brightness/contrast/saturation, and use **Auto Readability** scrim assistance.
- **Personalization Library & `.dewtheme` Sharing:** Browse **All Themes**, **Favorites**, **Recent**, and **Workspaces** (6 curated starter collections + user snapshots with **Restore Previous**), copy/paste appearances across windows, and export/import portable `.dewtheme` files.

---

## Improvements, Accessibility, Performance & Reliability

- **Inbox Clarity & Smart Priority:** Renamed the default `Today` list to `Inbox`, organized the list selector into **Smart views** vs **Lists**, added `!high`/`!h`/`!1`, `!medium`/`!med`/`!m`/`!2`, `!low`/`!l`/`!3`, and `!none`/`!0` priority shortcuts, and enabled single-`Enter` Quick Capture submission.
- **Windows Notification Diagnostics:** Added **Settings → Reminders** status diagnostics distinguishing Windows-level restrictions from Dewdrop toggles, with **Open Windows Settings** and **Send Test Notification**.
- **Accessibility:** Added `@media (forced-colors: active)` and expanded `@media (prefers-reduced-motion: reduce)` rules, improved light-mode accent contrast (`>= 4.5:1`), enabled `200%` text-scaling header wrap in `TitleBar`, and standardized `.dewdrop-focus` indicators.
- **Performance & Reliability:** Bounded incremental DOM rendering (`120`-item batches for 5,000+ task lists), draft-safe secondary WebView cleanup, non-blocking async native file dialogs (`spawn_blocking`), and verified `v0.1.0`–`v0.3.0` → `v0.4.0` SQLite migrations.

---

## Upgrade & Installation Instructions

### Backup Recommendation

Before upgrading from `v0.1.x`, `v0.2.0`, or `v0.3.0`, export a JSON backup via **Settings → Data → Export JSON Backup** (enable **Include background images** if you use custom image backgrounds). Existing SQLite databases in `%APPDATA%\app.dewdrop.desktop\dewdrop.db` are migrated automatically on first launch.

### Windows Installation

1. Download `Dewdrop_0.4.0_x64-setup.exe` (recommended NSIS installer) or `Dewdrop_0.4.0_x64_en-US.msi` (alternative MSI installer) from the release assets below.
2. Verify the file integrity against `checksums.txt` (in PowerShell: `Get-FileHash .\Dewdrop_0.4.0_x64-setup.exe -Algorithm SHA256`). Checksum verification confirms the download matches the published release asset without corruption or transit tampering; it does not by itself establish Authenticode publisher identity.
3. Run the installer. _(Disclosure: Current beta installers are unsigned (`NotSigned`) and may display a Windows SmartScreen prompt; click **More info → Run anyway** only if you downloaded directly from the official GitHub Release and verified the SHA-256 checksum.)_

---

## Known Limitations

- **Unsigned Installers:** Windows installers are not yet Authenticode-signed (`NotSigned`).
- **Pending Host-OS Manual Verification:** Live Windows Narrator spoken output, live OS Windows Contrast Themes (`Aquatic`, `Desert`, `Dusk`, `Night sky`), physical multi-DPI monitor switching, and Windows sign-in autostart remain pending host-OS manual verification.

---

## Feedback & Issue Reporting

- **Bug Reports & Feature Requests:** [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues)
- **Repository:** [MohitXCode/Dewdrop](https://github.com/MohitXCode/Dewdrop)
