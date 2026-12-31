<div align="center">

<img src="./assets/brand/logo.svg" alt="Dewdrop logo" width="72" height="72" />

# Dewdrop

**A little clarity for your day.**

A local-first, offline-first Windows desktop workspace for tasks, rich Sticky Notes, Focus sessions, and customizable desktop widgets. Built with Tauri v2, Rust, React, TypeScript, and SQLite.

[![CI](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml/badge.svg)](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/MohitXCode/Dewdrop?label=release&color=467A6B)](https://github.com/MohitXCode/Dewdrop/releases/latest)
[![Platform](<https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20(x64)-29473F>)](./docs/installation.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-467A6B)](./LICENSE)

[**Download for Windows (v0.5.0)**](https://github.com/MohitXCode/Dewdrop/releases/download/v0.5.0/Dewdrop_0.5.0_x64-setup.exe) · [Website](https://mohitxcode.github.io/Dewdrop/) · [Release Notes](./docs/release-notes-v0.5.0.md) · [Documentation](./docs/README.md) · [Discussions](https://github.com/MohitXCode/Dewdrop/discussions)

<a href="https://mohitxcode.github.io/Dewdrop/trailer/"><img src="https://img.shields.io/badge/%E2%96%B6_Watch_trailer-15s_%C2%B7_English_CC-467A6B?style=for-the-badge" alt="Watch trailer (15 seconds, English captions)" /></a>

<img src="./docs/assets/readme-hero.png" alt="Dewdrop desktop workspace showing Focus Mode, Light and Dark Inbox task widgets, and a Sticky Note" width="880" />

</div>

## Desktop update in review

[Version 0.5.1](./docs/release-notes-v0.5.1.md) includes draggable Quick Capture, smoother window corners, widget recovery, font previews and updated Store icons. The download links below point to the published GitHub release.

## What's New in v0.5.0 — The Refinement Update

Dewdrop `v0.5.0` focuses on onboarding, redesigned settings, faster search and startup, lower background resource usage, and safer local backup and recovery:

- **First-Time Onboarding & Welcome Tour:** A 5-step interactive Welcome Tour introduces personalization, smart task parsing, and Quick Capture. Existing users skip onboarding automatically on upgrade and can replay it anytime from **Settings → About Dewdrop**.
- **Quick Settings Popover & Full Settings Window:** Adjust appearance, accent color, opacity, and window mode directly from the widget header, or open the resizable Full Settings window (`Ctrl+,`) with `Ctrl+K` preference search and a Live Widget Preview.
- **Faster Search & Lower Background Overhead:** Pre-indexed `Ctrl+F` search (including `#tag`-only queries), lazy-loaded heavy panels, tray/Quick Capture renderer suspension after inactivity, and event-driven Focus checkpointing.
- **Hardened Backup & Recovery:** Opaque import tokens and atomic, bounded recovery snapshots (up to 5 snapshots) protect your local SQLite database during backup imports.

## Feature Highlights

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/quick-settings.webp" alt="Dewdrop Quick Settings popover on Windows" width="240" />
        <br />
        <strong>Onboarding &amp; Hybrid Settings</strong>
        <br />
        <sub>5-step Welcome Tour, Quick Settings popover, and full Settings window (<code>Ctrl+,</code>) with live preview.</sub>
      </td>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/work-widget.webp" alt="Dewdrop Work list widget" width="240" />
        <br />
        <strong>Workspace &amp; Window Modes</strong>
        <br />
        <sub>Multiple independent widgets, Normal / Always on Top / Desktop Mode, and Click-through Mode with tray recovery.</sub>
      </td>
    </tr>
    <tr>
      <td align="center" width="50%">
        <img src="./docs/assets/showcase/focus-mode.webp" alt="Dewdrop Focus timer session" width="240" />
        <br />
        <strong>Focus, Notes &amp; Insights</strong>
        <br />
        <sub>25/5/15 Focus timer, per-task stopwatch, formatted Sticky Notes, local Insights charts, and JSON/Markdown backups.</sub>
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

Download **Dewdrop v0.5.0** from [GitHub Releases](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.5.0) for Windows 10 and Windows 11 (x64):

| Asset                         | Purpose                             | Size     | Link                                                                                                       |
| ----------------------------- | ----------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `Dewdrop_0.5.0_x64-setup.exe` | Recommended NSIS installer          | 3.10 MiB | [Download EXE](https://github.com/MohitXCode/Dewdrop/releases/download/v0.5.0/Dewdrop_0.5.0_x64-setup.exe) |
| `Dewdrop_0.5.0_x64_en-US.msi` | Alternative Windows Installer (MSI) | 4.09 MiB | [Download MSI](https://github.com/MohitXCode/Dewdrop/releases/download/v0.5.0/Dewdrop_0.5.0_x64_en-US.msi) |
| `checksums.txt`               | SHA-256 verification checksums      | —        | [View Checksums](https://github.com/MohitXCode/Dewdrop/releases/download/v0.5.0/checksums.txt)             |

Verify the installer checksum in PowerShell before running:

```powershell
Get-FileHash .\Dewdrop_0.5.0_x64-setup.exe -Algorithm SHA256
```

> **Unsigned Installer & SmartScreen Notice:** `v0.5.0` Windows installers are currently unsigned (`AuthenticodeStatus: NotSigned`), so Windows SmartScreen may show an unknown-publisher prompt. Always verify the SHA-256 hash against `checksums.txt`, and export a JSON backup in **Settings → Data** before upgrading. See [docs/installation.md](./docs/installation.md) for upgrade details.

## Keyboard Shortcuts

| Shortcut              | Action                                          |
| --------------------- | ----------------------------------------------- |
| `Ctrl+Shift+Space`    | Toggle main Dewdrop widget                      |
| `Ctrl+Shift+A`        | Open global Quick Capture                       |
| `Ctrl+Shift+N`        | Create a new Sticky Note (when enabled)         |
| `Ctrl+Shift+L`        | Restore all widgets and notes (when registered) |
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

## Community, Support & Contributors

- **Support & Troubleshooting:** Check [docs/troubleshooting.md](./docs/troubleshooting.md), [docs/faq.md](./docs/faq.md), or [SUPPORT.md](./SUPPORT.md).
- **Community & Security:** Join [GitHub Discussions](https://github.com/MohitXCode/Dewdrop/discussions), open an issue on [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues), or report security issues privately via [SECURITY.md](./SECURITY.md).
- **Contributors:** Thank you to [@Thisismeyassine](https://github.com/Thisismeyassine) for contributing `SearchBar` keyboard and accessibility regression tests (`#63`), and to everyone helping test and refine Dewdrop.
- **License:** Licensed under the [MIT License](./LICENSE). Copyright (c) 2026 MohitXCode.
