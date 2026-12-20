# Roadmap

Dewdrop evolves conservatively so the widget remains small, fast, and uncluttered. Items below describe planned maintenance and candidate directions without fixed delivery dates.

## Released — `v0.1.0` Public Beta (2026-12-20)

- Frameless translucent desktop widget (`320 × 420` default, `280 × 340` minimum) with native Windows Acrylic/Blur backdrop and CSS translucency fallback
- Task management (create, complete, inline-edit, drag-and-drop/keyboard reorder, delete with undo, clear completed, right-click/keyboard context menu)
- Multiple lists, derived Smart Views (`All Tasks`, `Today`, `Upcoming`, `Overdue`, `Completed`), `Ctrl+F` cross-list search, and local natural-language capture
- Priorities, due dates, recurring tasks, and local reminder notifications while running or minimized to the system tray (with quiet hours and privacy masking)
- Eight curated themes, Light/Dark/System modes, custom HEX accent picker, density/font/corner-radius controls, and JSON/Markdown backup & restore
- Global shortcut (`Ctrl+Shift+Space`), single-instance focus, opt-in launch at startup, and Windows NSIS (`.exe`) and MSI (`.msi`) installers

## `v0.1.1` Maintenance Priorities

### Confirmed bugs

- None reported yet following the `v0.1.0` Public Beta launch; incoming issues will be triaged here.

### Reliability improvements

- Interactive GUI verification of NSIS/MSI installers, SmartScreen UX, and live notification click-through on clean Windows 10/11 sandboxes
- Multi-monitor DPI scaling (`100%`–`200%`) and disconnected-display window recovery edge cases
- Long-running idle memory and WebView2 footprint monitoring

### Accessibility improvements

- Screen reader announcements and high-contrast Windows theme edge cases across Settings and context menus
- Dedicated Code of Conduct private reporting contact once published

### Community requests

- Triaged from [GitHub Discussions](https://github.com/MohitXCode/Dewdrop/discussions) and [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues) after `v0.1.0` beta feedback.

## Future feature candidates

- Windows Authenticode code signing for installers
- `v0.2.0`: Global shortcut presets and multi-list drag-and-drop
- Background OS task scheduler integration for reminders when Dewdrop is fully exited
- macOS and Linux packaged releases
- Optional user-controlled local/peer folder synchronization (never mandatory cloud accounts)
