# Roadmap

Dewdrop evolves conservatively so the widget remains small, fast, and uncluttered. Items below describe planned maintenance and candidate directions without fixed delivery dates.

## Released — `v0.4.0` Desktop Workspace Update (Public Pre-release)

- **Multiple Desktop Widgets** (`009_desktop_widgets.sql`) with independent per-widget list assignment, pinning, appearance overrides, logical size/position persistence, **Settings → Widgets** manager, tray **Widgets** submenu, and `v0.3.0 -> current` upgrade tests (merged via PR #31)
- **Sticky Notes** (`010_sticky_notes.sql`) with versioned structured JSON documents (mixed rich text formatting, checklists, Unicode/emoji), 10 coordinated light/dark presets, serialized IME-safe autosave, real async flush acknowledgments before close/hide/delete/quit, paginated **Settings → Notes** manager (`2,000+` notes), configurable note defaults, opt-in `Ctrl+Shift+N` shortcut, privacy-safe tray menu, and backward-compatible JSON backup support (PR #32)
- **Task Links & Attachments** (`011_task_attachments.sql`) with reference-only HTTP/HTTPS URLs, local files, and local folders, native pickers, missing-file detection and relink, unsafe-extension reveal fallback, multi-widget sync, and backward-compatible JSON backup support (merged via PR #33)
- **Desktop Mode & Window Modes** (`012_window_modes.sql`) with mutually exclusive `normal` / `always_on_top` / `desktop` modes using supported Win32 APIs (`HWND_BOTTOM` + `WM_WINDOWPOSCHANGING` subclass), compact header dropdown, Settings selector, Sticky Notes support, and tray recovery actions (merged via PR #34)
- **Click-through Mode** (`013_click_through.sql`) with independent per-widget/note cursor pass-through via Tauri `set_ignore_cursor_events`, first-time confirmation, automatic interactive reset on startup, and **Disable click-through for all windows** tray recovery (merged via PR #35)
- **Personalization Library & `.dewtheme` Sharing — Phase 33C** (`015_personalization_library.sql`) with **Settings → Appearance → Library** (All Themes, Favorites + Quick-Access bar, Recent 12, Workspaces + 6 starter collections), appearance-only Copy/Paste, and strict declarative `.dewtheme` import/export
- **Custom Widget Backgrounds — Phase 33A & 33B** (`014_widget_backgrounds.sql`) with adaptive **Settings → Appearance → Background** editor, live preview, 12 curated WCAG AA themes, Solid/Gradient/Glass modes, **Image Studio** (managed local PNG/JPG/JPEG/WebP, drag-to-reposition, zoom, adjustments, Auto Readability, EXIF normalization & metadata stripping, SHA-256 deduplication, storage manager), per-widget & Sticky Note overrides, and opt-in portable JSON backup support

## Released — `v0.3.0` Focus & Productivity Update (Public Beta)

- **Pomodoro Focus Mode** (`006_focus_sessions.sql`) with authoritative Rust `FocusEngine`, restart recovery, completed-only long-break progression, compact timer bar, tray controls, and native Windows notifications (merged via PR #25)
- **Task Time Tracking** (`007_time_tracking.sql`) with `TimeTrackingEngine`, centralized `TimerCoordinator`, 60s durable checkpoints, strict no-unverified-gap recovery, estimates with over-estimate state, manual historical entry with date/overlap validation, undo deletion, dedicated tray actions, and `Settings → Time` (merged via PR #26)
- **Productivity Insights** (`008_task_completion_events.sql`) as a dedicated lazy secondary window (`900 × 680` default) with Overview/Focus/Time/Activity views, accessible SVG bar chart & heatmap, additive multi-tag allocation, estimate accuracy, streaks, and formula-safe local CSV export (PR #27)

## Released — `v0.2.0` The Productivity Update (Public Beta)

- **Subtasks and automatic progress tracking** (`004_subtasks.sql`) with one-level checklists, progress bars, reordering, undo deletion, recurring cloning, and `auto_completed` parent state tracking
- **Tags and advanced filtering** (`005_tags.sql`) with 8 semantic colors, Unicode `#hashtag` parsing, autocomplete, **Settings → Tasks → Tags** manager, `Any`/`All` + `Untagged` + `Has subtasks` filters, and atomic transactional task+tag creation
- **Global Quick Capture** (`Ctrl+Shift+A`, independent from `Ctrl+Shift+Space`) as a lazily spawned frameless floating command bar with live cross-window sync, draft preservation, focus restoration, and narrowly scoped capabilities
- **Development and QA isolation** (`app.dewdrop.desktop.dev`, `app.dewdrop.desktop.qa`) with debug/non-production runtime guards blocking access to the production database and autostart settings

## Released — `v0.1.2` Installer & Branding Fixes (2026-12-21)

- Embedded Dewdrop's multi-resolution `icon.ico` (`16×16` through `256×256`) into the Windows NSIS setup EXE (`installerIcon`) and uninstaller (`uninstallerIcon`)
- Added branded NSIS wizard header (`150×57` BMP) and sidebar (`164×314` BMP) artwork, plus `32×32` PNG favicon fallback and `180×180` Apple touch icon on the official website
- Added automated PE `RT_ICON` branding verification (`scripts/verify-windows-branding.py`) and `v0.1.0` / `v0.1.1` → `v0.1.2` upgrade smoke tests

## Released — `v0.1.1` Stability & Accessibility Update (2026-12-21)

- DPI-aware logical window sizing (`LogicalSize`) with `v0.1.0` physical-to-logical migration, launch-monitor scale fallback when `rememberPosition` is disabled, and mixed-DPI / disconnected-monitor recovery
- Improved Light-mode text/accent contrast (`#467A6B` Evergreen accent) and custom accent foreground contrast (`>= 4.5:1` with `#000000` fallback across grayscale and RGB edge cases)
- Non-blocking startup global-shortcut conflict banner and live registration status, retry, and disable controls in **Settings → General**
- Automated Windows NSIS and MSI `v0.1.0 → v0.1.1` upgrade smoke tests verifying database and preference preservation

## Released — `v0.1.0` Public Beta (2026-12-20)

- Frameless translucent desktop widget (`320 × 420` default, `280 × 340` minimum) with native Windows Acrylic/Blur backdrop and CSS translucency fallback
- Task management (create, complete, inline-edit, drag-and-drop/keyboard reorder, delete with undo, clear completed, right-click/keyboard context menu)
- Multiple lists, derived Smart Views (`All Tasks`, `Today`, `Upcoming`, `Overdue`, `Completed`), `Ctrl+F` cross-list search, and local natural-language capture
- Priorities, due dates, recurring tasks, and local reminder notifications while running or minimized to the system tray (with quiet hours and privacy masking)
- Eight curated themes, Light/Dark/System modes, custom HEX accent picker, density/font/corner-radius controls, and JSON/Markdown backup & restore
- Global shortcut (`Ctrl+Shift+Space`), single-instance focus, opt-in launch at startup, and Windows NSIS (`.exe`) and MSI (`.msi`) installers

## Ongoing Maintenance Priorities

### Reliability & verification

- Interactive GUI verification of NSIS/MSI installers, SmartScreen UX, and live notification click-through on clean Windows 10/11 sandboxes
- Hardware multi-monitor DPI scaling (`100%`–`200%`) validation
- Long-running idle memory and WebView2 footprint monitoring

### Accessibility improvements

- Screen reader announcements and high-contrast Windows theme edge cases across Settings and context menus
- Dedicated Code of Conduct private reporting contact once published

### Community requests

- Triaged from [GitHub Discussions](https://github.com/MohitXCode/Dewdrop/discussions) and [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues) after public beta feedback.

## Future feature candidates

- Windows Authenticode code signing for installers
- `v0.2.0`: Global shortcut presets and multi-list drag-and-drop
- Background OS task scheduler integration for reminders when Dewdrop is fully exited
- macOS and Linux packaged releases
- Optional user-controlled local/peer folder synchronization (never mandatory cloud accounts)
