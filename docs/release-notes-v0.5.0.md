# Dewdrop v0.5.0 — Release Notes

Dewdrop `v0.5.0` focuses on polish, discoverability, startup and background efficiency, and safer local backup and recovery—without changing Dewdrop's local-first, offline-first architecture.

---

## Highlights

### First-Time Onboarding & Welcome Tour

- **5-Step Interactive Welcome Tour:** Introduces Dewdrop's core workflows (**Welcome**, **Make it yours**, **Your first task**, **Capture anything**, and **You're all set**) with a live appearance preview, smart task parsing preview, and live shortcut overview.
- **Existing-User Bypass & Replay:** Existing installations automatically skip onboarding on upgrade, and you can revisit the tour anytime from **Settings → About Dewdrop → Replay introduction** without affecting your tasks, notes, or preferences.

### Hybrid Quick Settings & Full Settings Window

- **Quick Settings Popover:** Adjust appearance mode (**System / Light / Dark**), accent color, background opacity, and window mode (**Normal / On Top / Desktop**) directly from the widget header, scoped either **Globally** or to **This Widget**.
- **Dedicated Full Settings Window:** A resizable desktop Settings window (`Ctrl+,`) with grouped navigation (**General**, **Workspace**, **Productivity**, **System**), `Ctrl+K` preference search, an interactive **Live Widget Preview**, and unified **Personalization**, **Focus & Time**, and **Keyboard Shortcuts** sections.

### User Interface & Accessibility Refinements

- **More Actions Launcher & Keyboard Shortcuts Panel:** Reorganized the `More actions` menu into clear groups with keyboard navigation (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Escape`), plus a searchable **Keyboard Shortcuts** panel reflecting your active shortcut settings.
- **Compact Window Polish:** Improved `TitleBar` responsiveness down to `280px`, reserved non-overlapping action space on task rows, added `@container/note` responsive formatting overflow on compact Sticky Notes, and refined Quick Capture and menu contrast/clamping.
- **Accessibility:** Expanded keyboard and screen-reader regression coverage for `SearchBar` and `TitleBar` controls.

### Startup, Background & Multi-Widget Efficiency

- **Lazy-Loaded Deferred Panels:** Deferred heavy panels (`SettingsPanel`, `TaskAttachmentsPanel`, `TimeHistoryPanel`, `FocusModeView`, `KeyboardShortcutsPanel`) to speed up initial widget startup.
- **Hidden-Window & Quick Capture Lifecycle:** Hiding the main widget to the system tray lowers its WebView2 memory target and suspends the renderer after inactivity, resuming cleanly with full state reconciliation on restore. Quick Capture similarly releases its renderer after inactivity while preserving in-memory draft state.
- **Event-Driven Checkpointing:** Replaced unconditional background stopwatch polling with an event-driven `Condvar` and consolidated UI tickers onto a shared visibility-aware 1-second timer.
- **Task Rendering, Search & Multi-Widget Scoping:** Pre-indexed task search, fixed `#tag`-only search, added anchor-based scroll and focus restoration on search close, scoped secondary widget startup loads to their assigned list, and hardened async scope handling.

### Backup, Recovery & Maintenance

- **Hardened Backup & Recovery:** Enforced opaque import tokens (`PendingBackupSelectionState`) and atomic, bounded recovery snapshots (`MAX_RECOVERY_SNAPSHOTS = 5`) before backup imports, verified end-to-end across export, preview, cancel, merge, replace, and recovery snapshot restoration.
- **Privacy & Dependency Maintenance:** Updated `zbus` (`5.19.1`/`6.9.0`), added `cargo-deny` policy checks, updated website `domutils` (`>= 4.1.0`), and documented security architecture, data protection, and backup guarantees.

---

## Contributors

Thank you to `@Thisismeyassine` for contributing `SearchBar` keyboard and accessibility regression tests (`#63`).

---

## Upgrade & Installation Instructions

### Backup Recommendation

Before upgrading from `v0.1.x`–`v0.4.0`, export a JSON backup via **Settings → Data & Backups → Export JSON** (enable **Include background images** if you use custom image backgrounds). Existing SQLite databases in `%APPDATA%\app.dewdrop.desktop\dewdrop.db` are migrated automatically on first launch.

### Windows Installation

1. Download `Dewdrop_0.5.0_x64-setup.exe` (NSIS installer) or `Dewdrop_0.5.0_x64_en-US.msi` (MSI installer).
2. Verify the SHA-256 checksum against `checksums.txt` (in PowerShell: `Get-FileHash .\Dewdrop_0.5.0_x64-setup.exe -Algorithm SHA256`).
3. Run the installer. _(Disclosure: Windows installers are currently unsigned (`NotSigned`) while SignPath approval is pending and may trigger a Windows SmartScreen prompt.)_

---

## Known Limitations

- **Unsigned Installers:** Windows installers are currently unsigned (`AuthenticodeStatus: NotSigned`); SignPath code-signing onboarding is pending.
- **Pending Host-OS Manual Verification:** Live Windows Narrator spoken output, live OS Windows Contrast Themes, physical multi-DPI monitor switching, and Windows sign-in autostart remain manual host-OS checks.
