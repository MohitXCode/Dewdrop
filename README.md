<p align="center">
  <img src="./assets/brand/logo.svg" alt="Dewdrop logo" width="88" height="88" />
</p>

<h1 align="center">Dewdrop</h1>

<p align="center">
  A little clarity for your day.
</p>

<p align="center">
  <a href="https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml">
    <img src="https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml/badge.svg" alt="CI status" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-467A6B" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-334155" alt="Platform: Windows 10 and 11" />
  <img src="https://img.shields.io/badge/release-v0.3.0%20beta-467A6B" alt="Release: v0.3.0 Beta" />
</p>

---

Dewdrop is a lightweight, local-first desktop to-do widget built with Tauri v2, Rust, React, and SQLite. It stays out of your way in a calm, frameless translucent window so you can capture and finish everyday tasks without breaking focus.

<p align="center">
  <img src="./docs/assets/preview-light.png" alt="Dewdrop light theme" width="290" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./docs/assets/preview-dark.png" alt="Dewdrop dark theme" width="290" />
</p>

> **Public Beta (`v0.3.0`):** Download Windows installers on the [v0.3.0 Release page](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0) or visit the [official website](https://mohitxcode.github.io/Dewdrop/).

## Features

Implemented in the current foundation:

- **Subtasks & automatic progress tracking:** Break tasks into one-level checklists with expandable/collapsible state, a subtle progress bar (`completed/total`), inline creation/editing, reordering, undo deletion, recurring-task cloning, and optional parent auto-completion.
- **Tags & advanced filtering:** Reusable color-coded tags (`#work`, `#personal`, etc.) with inline `#hashtag` parsing, autocomplete, clickable tag chips, overflow toggle, **Settings → Tasks → Tags** manager, and `Any`/`All` + `Untagged` + `Has subtasks` filters inside `Ctrl+F` search.
- **Global Quick Capture (`Ctrl+Shift+A`):** Lightweight floating command bar that opens lazily over any app, parses dates/reminders/recurrence/tags locally, lets you pick destination list and priority, preserves unsaved drafts in memory, syncs live with the main widget, and restores focus to the previous app.
- **Focused task management:** Create (with continuous input focus and optional local smart date/time/recurrence parsing), complete, inline-edit, drag-and-drop or keyboard reorder, delete with undo, duplicate, and clear completed tasks.
- **Multiple task lists & Smart Views:** Compact header dropdown to manage user lists alongside derived Smart Views (`All Tasks`, `Today`, `Upcoming`, `Overdue`, `Completed`).
- **Priorities, due dates & recurring tasks:** Optional priorities (`Low`, `Medium`, `High`), local due dates, and flexible recurrence (`Daily`, `Weekdays`, `Weekly`, `Monthly`, `Yearly`, `Custom` intervals/weekdays with end date or occurrence limits).
- **Local reminders & Windows notifications:** Centralized Rust reminder scheduler with native Windows toast notifications while running or minimized to tray, quiet hours, missed-reminder controls, and notification privacy masking.
- **Quick search (`Ctrl+F`) & context menu:** Cross-list search with status/date/priority/recurrence filters, plus a compact right-click/keyboard context menu.
- **Global keyboard shortcut:** Configurable system-wide summon/hide shortcut (`Ctrl+Shift+Space` default) with conflict detection.
- **Local backup & restore:** Export complete JSON backups or Markdown task lists, and import backups with preview, merge/replace modes, automatic recovery snapshots, and explicit opt-in for imported reminders.
- **Personalization & themes:** Eight curated presets (`Dewdrop`, `Midnight`, `Lavender`, `Ocean`, `Forest`, `Rose`, `Sand`, `Graphite`), Light/Dark/System modes, custom HEX accent picker, background materials (`Frosted`, `Glass`, `Solid`), corner radius, typography/size scaling, and task density (`Compact`, `Comfortable`, `Spacious`).
- **Local SQLite persistence & desktop polish:** Forward-only SQLite migrations, `320 x 420` frameless window with Windows Acrylic/Blur backdrop, single-instance focus, position/size locking, opt-in launch at startup, and system tray controls.
- **Pomodoro Focus Mode & Task Time Tracking:** Authoritative Rust Focus timer with cycle progress dots, compact bar, completion notifications, stopwatch, task estimates, manual historical entries, atomic cross-timer coordination, durable 60s checkpoints, and tray controls. See [docs/focus-mode.md](./docs/focus-mode.md) and [docs/time-tracking.md](./docs/time-tracking.md).
- **Productivity Insights & Streaming CSV Export:** Dedicated lazy secondary window (`900 × 680` default, independent from `alwaysOnTop`) with Overview/Focus/Time/Activity tabs, DST-aware local date bucketing, unpaused cross-midnight splitting, stacked source charts, 12w/26w/52w activity heatmap, full-history streaks, grouped estimate accuracy, and unlimited streaming CSV export with formula-injection protection. See [docs/productivity-insights.md](./docs/productivity-insights.md).
- **Task Links & Attachments (`v0.4.0` unreleased):** Attach reference-only website links (`http://`/`https://`), local files, and local folders via non-blocking native pickers, with file-type icons, compact overflow menus, missing-file detection and relinking, executable/script reveal protection, cross-widget sync, and backward-compatible JSON backup support. See [docs/task-attachments.md](./docs/task-attachments.md).
- **Desktop Mode & Window Modes (`v0.4.0` unreleased):** Three mutually exclusive modes per widget and Sticky Note (**Normal**, **Always on Top**, **Desktop Mode**) using supported Win32 APIs (`HWND_BOTTOM` + `WM_WINDOWPOSCHANGING` subclass, zero `WorkerW` embedding) with a compact header dropdown and tray recovery actions. See [docs/desktop-mode.md](./docs/desktop-mode.md).
- **Click-through Mode (`v0.4.0` unreleased):** Independent per-widget and per-Sticky-Note cursor pass-through via Tauri's `set_ignore_cursor_events`, with first-time confirmation, automatic interactive reset on startup, and one-click **Disable click-through for all windows** tray recovery. See [docs/click-through.md](./docs/click-through.md).
- **Personalization Library & `.dewtheme` Sharing (`v0.4.0` unreleased):** **Settings → Appearance → Library** with miniature rendered preview cards, Favorites (plus Quick-Access Favorites bar), Recent appearances (latest 12), Save/Rename/Duplicate/Update/Delete custom themes, appearance-only Copy/Paste, coordinated Workspace Themes (including 6 starter collections and **Restore Previous**), and validated portable `.dewtheme` import/export. See [docs/personalization-library.md](./docs/personalization-library.md) and [docs/theme-format.md](./docs/theme-format.md).
- **Custom Widget Backgrounds (`v0.4.0` unreleased):** Adaptive **Settings → Appearance → Background** studio with live preview, 12 curated WCAG AA themes, Solid, 2/3-stop Linear/Radial Gradients, Glass mode, and **Image Studio** for managed local **PNG/JPG/JPEG/WebP** backgrounds (drag-to-reposition, zoom, adjustments, Auto Readability, EXIF normalization & metadata stripping, per-widget and Sticky Note overrides, storage manager, and opt-in portable backup support). See [docs/custom-backgrounds.md](./docs/custom-backgrounds.md).

## Installation

- **Windows Installer (`.exe`, recommended):** [Dewdrop_0.3.0_x64-setup.exe](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64-setup.exe) (`2.23 MiB`)
- **Windows MSI (`.msi`):** [Dewdrop_0.3.0_x64_en-US.msi](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64_en-US.msi) (`2.98 MiB`)
- **Checksums & Notes:** [v0.3.0 Release](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0) · [checksums.txt](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/checksums.txt)

Dewdrop `v0.3.0` Beta is unsigned; verify SHA-256 checksums before running. Existing `v0.1.x` or `v0.2.0` users can run the matching `v0.3.0` installer directly over their existing installation to preserve tasks and preferences. See [docs/installation.md](./docs/installation.md) for system requirements, verification, and building from source.

## Platform Support

| Platform            | Status                     |
| ------------------- | -------------------------- |
| Windows 10 (64-bit) | Primary supported platform |
| Windows 11 (64-bit) | Primary supported platform |
| macOS               | Planned                    |
| Linux               | Planned                    |

## Development Setup

Prerequisites: **Node.js 22+**, **pnpm 10+**, **Rust 1.92+**, **MSVC C++ Build Tools**, and **WebView2** on Windows. See [docs/development.md](./docs/development.md) for full instructions.

```bash
git clone https://github.com/MohitXCode/Dewdrop.git
cd Dewdrop
pnpm install
pnpm dev:app
```

Useful workspace commands:

```bash
pnpm check          # Format check, ESLint, TypeScript, Vitest, and Rust tests
pnpm tauri build    # Build production desktop binary and Windows installers
```

## Technology Stack

- **Desktop & Backend:** Tauri v2, Rust, `rusqlite` (bundled SQLite), `thiserror`, `serde`
- **Frontend:** React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, Zustand, Lucide React
- **Testing & Quality:** Vitest, React Testing Library, `cargo test`, ESLint, Prettier, `rustfmt`, `clippy`

## Documentation

Browse the full documentation index at [docs/README.md](./docs/README.md):

- [Getting Started](./docs/getting-started.md)
- [Architecture](./docs/architecture.md)
- [Design System](./docs/design-system.md)
- [Brand Guidelines](./docs/brand-guidelines.md)
- [Data Storage](./docs/data-storage.md)
- [Testing](./docs/testing.md)
- [Release Process](./docs/release-process.md)

## Roadmap

See [docs/roadmap.md](./docs/roadmap.md) for MVP items, upcoming enhancements, and future cross-platform milestones.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a pull request.

## Privacy

Dewdrop is offline-first by design. Your tasks and settings never leave your device, and the desktop app sends no telemetry or background network requests. Read [PRIVACY.md](./PRIVACY.md) for details.

## Security

Please report security vulnerabilities privately rather than using public issues. See [SECURITY.md](./SECURITY.md).

## License

Licensed under the [MIT License](./LICENSE). Copyright (c) 2026 MohitXCode.
