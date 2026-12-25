<div align="center">

<img src="./assets/brand/logo.svg" alt="Dewdrop logo" width="72" height="72" />

# Dewdrop

**A little clarity for your day.**

A local-first, offline-first Windows desktop workspace for tasks, rich Sticky Notes, Focus sessions, and customizable desktop widgets. Built with Tauri v2, Rust, React, TypeScript, and SQLite.

[![CI](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml/badge.svg)](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/release-v0.4.0%20pre--release-467A6B)](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.4.0)
[![Platform](<https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20(x64)-29473F>)](./docs/installation.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-467A6B)](./LICENSE)

[**Download for Windows (v0.4.0)**](https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64-setup.exe) · [Website](https://mohitxcode.github.io/Dewdrop/) · [Release Notes](./docs/release-notes-v0.4.0.md) · [Documentation](./docs/README.md) · [Discussions](https://github.com/MohitXCode/Dewdrop/discussions)

<br />

<img src="./docs/assets/readme-hero.png" alt="Dewdrop desktop workspace showing Focus Mode, Light and Dark Inbox task widgets, and a Sticky Note" width="880" />

</div>

## What's New in v0.4.0 — The Desktop Workspace Update

Dewdrop `v0.4.0` (public pre-release) expands the single widget into a calm, multi-window Windows desktop workspace:

- **Multiple Desktop Widgets & Sticky Notes:** Pin independent task widgets per list alongside color-coded, autosaving Sticky Notes with rich formatting and one-click task conversion.
- **Desktop Mode & Click-Through:** Pin widgets behind normal application windows (`HWND_BOTTOM`) or enable cursor pass-through with instant tray and shortcut recovery.
- **Custom Backgrounds, Image Studio & `.dewtheme` Library:** Choose from 12 curated themes, Solid/Gradient/Glass surfaces, or local images with readability dimming, saved workspace snapshots, and portable `.dewtheme` files.
- **Task Links, Smart Priority & Single-Enter Quick Capture:** Attach local files, folders, and URLs as safe references; parse `!high`/`!h`/`!1` priority shortcuts; and capture tasks in one `Enter`.

## Feature Highlights

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/work-widget.webp" alt="Dewdrop Work list widget" width="240" />
        <br />
        <strong>Workspace &amp; Window Modes</strong>
        <br />
        <sub>Multiple independent widgets, Normal / Always on Top / Desktop Mode, and Click-through Mode with tray recovery.</sub>
      </td>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/sticky-note.webp" alt="Dewdrop Sticky Note with checklist" width="240" />
        <br />
        <strong>Capture &amp; Organization</strong>
        <br />
        <sub>Tasks, subtasks, <code>#tags</code>, priorities, reminders, recurring schedules, Smart Quick Capture, Sticky Notes, and file/folder/URL attachments.</sub>
      </td>
    </tr>
    <tr>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/focus-mode.webp" alt="Dewdrop Focus timer session" width="240" />
        <br />
        <strong>Focus, Time &amp; Insights</strong>
        <br />
        <sub>25/5/15 Focus timer, per-task stopwatch, local Productivity Insights charts, and CSV/Markdown/JSON backups.</sub>
      </td>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/library.webp" alt="Dewdrop Personalization Library" width="240" />
        <br />
        <strong>Personalization &amp; Image Studio</strong>
        <br />
        <sub>12 curated backgrounds, Image Studio (PNG/JPG/JPEG/WebP), Personalization Library, and portable <code>.dewtheme</code> sharing.</sub>
      </td>
    </tr>
  </table>
</div>

### Core Capabilities

- **Desktop Workspace:** Independent per-list widgets (`Inbox`, `Work`, `Personal`, custom lists), `Today`/`Upcoming`/`Overdue`/`Completed` Smart Views, [Desktop Mode](./docs/desktop-mode.md), and [Click-through Mode](./docs/click-through.md).
- **Tasks & Notes:** One-level subtasks, `#tags`, `!high`/`!med`/`!low` priority shortcuts, due dates, recurring tasks, local reminders, [Sticky Notes](./docs/sticky-notes.md), and reference-only [Task Attachments](./docs/task-attachments.md).
- **Focus & Insights:** Crash-safe [Focus Mode](./docs/focus-mode.md), [Time Tracking](./docs/time-tracking.md) with estimates, and [Productivity Insights](./docs/productivity-insights.md).
- **Personalization & Recovery:** [Custom Backgrounds & Image Studio](./docs/custom-backgrounds.md), [Personalization Library](./docs/personalization-library.md), [`.dewtheme` Sharing](./docs/theme-sharing.md), and [Local Backups & Recovery](./docs/data-storage.md).

## Installation

Download **Dewdrop v0.4.0** (pre-release) from [GitHub Releases](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.4.0) for Windows 10 and Windows 11 (x64):

| Asset                         | Purpose                             | Size     | Link                                                                                                       |
| ----------------------------- | ----------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `Dewdrop_0.4.0_x64-setup.exe` | Recommended NSIS installer          | 2.86 MiB | [Download EXE](https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64-setup.exe) |
| `Dewdrop_0.4.0_x64_en-US.msi` | Alternative Windows Installer (MSI) | 3.84 MiB | [Download MSI](https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64_en-US.msi) |
| `checksums.txt`               | SHA-256 verification checksums      | —        | [View Checksums](https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/checksums.txt)             |

Verify the installer checksum in PowerShell before running:

```powershell
Get-FileHash .\Dewdrop_0.4.0_x64-setup.exe -Algorithm SHA256
```

> **Pre-release & SmartScreen Notice:** `v0.4.0` installers are unsigned pre-release builds, so Windows SmartScreen may show an unknown-publisher prompt. Always verify the SHA-256 hash against `checksums.txt`, and export a JSON backup in **Settings → Data** before upgrading. See [docs/installation.md](./docs/installation.md) for upgrade details.

## Keyboard Shortcuts

| Shortcut              | Action                                          |
| --------------------- | ----------------------------------------------- |
| `Ctrl+Shift+Space`    | Toggle main Dewdrop widget                      |
| `Ctrl+Shift+A`        | Open global Quick Capture                       |
| `Ctrl+Shift+N`        | Create a new Sticky Note (when enabled)         |
| `Ctrl+Shift+L`        | Emergency Click-through recovery (when enabled) |
| `Ctrl+N` / `Ctrl+F`   | Focus new task input / cross-list search        |
| `Ctrl+,`              | Open Settings                                   |
| `Alt+Up` / `Alt+Down` | Reorder focused task                            |

## Privacy & Local-First Architecture

Dewdrop is **local-first and offline-first** by design:

- Zero accounts, zero telemetry, zero ads, and zero background network calls.
- All tasks, Sticky Notes, focus sessions, attachments, and managed background assets stay on your PC inside `%APPDATA%\app.dewdrop.desktop\`.
- Read [PRIVACY.md](./PRIVACY.md) and [docs/data-storage.md](./docs/data-storage.md) for full details.

## Technology Stack

- **Desktop & Backend:** Tauri v2, Rust, `rusqlite` (bundled SQLite), `serde`, `thiserror`
- **Frontend:** React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, Lucide React, Zustand
- **Website:** Astro, Three.js, TypeScript, Playwright + Axe Accessibility

## Development & Contributing

```bash
pnpm install
pnpm dev:app     # Launch isolated Dev desktop app (app.dewdrop.desktop.dev)
pnpm check       # Prettier, ESLint, TypeScript, Vitest, and Rust cargo test
pnpm qa:build    # Build isolated QA release binary (src-tauri/target/qa/dewdrop-qa.exe)
```

Always use `pnpm dev:app`, `pnpm qa:dev`, or `pnpm qa:build` for development and QA so your production database (`app.dewdrop.desktop`) stays isolated. Read [CONTRIBUTING.md](./CONTRIBUTING.md), [docs/development.md](./docs/development.md), and [AGENTS.md](./AGENTS.md) before opening a pull request.

## Community, Support & License

- **Support & Troubleshooting:** Check [docs/troubleshooting.md](./docs/troubleshooting.md), [docs/faq.md](./docs/faq.md), or [SUPPORT.md](./SUPPORT.md).
- **Community & Security:** Join [GitHub Discussions](https://github.com/MohitXCode/Dewdrop/discussions), open an issue on [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues), or report security issues privately via [SECURITY.md](./SECURITY.md).
- **License:** Licensed under the [MIT License](./LICENSE). Copyright (c) 2026 MohitXCode.
