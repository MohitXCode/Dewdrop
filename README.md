<div align="center">

<img src="./assets/brand/logo.svg" alt="Dewdrop logo" width="76" height="76" />

# Dewdrop

**A little clarity for your day.**

A lightweight, local-first Windows desktop workspace for tasks, focus sessions, time tracking, and calm organization. Built with Tauri v2, Rust, React, TypeScript, and SQLite.

[![CI](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml/badge.svg)](https://github.com/MohitXCode/Dewdrop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/release-v0.3.0%20beta-467A6B)](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0)
[![Platform](<https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20(x64)-29473F>)](./docs/getting-started.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-467A6B)](./LICENSE)

[Website](https://mohitxcode.github.io/Dewdrop/) · [Download v0.3.0 Beta](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0) · [Documentation](./docs/README.md) · [Discussions](https://github.com/MohitXCode/Dewdrop/discussions)

</div>

---

<div align="center">
  <table>
    <tr>
      <td align="center">
        <img src="./docs/assets/preview-light.png" alt="Dewdrop light task widget" width="310" />
        <br />
        <sub><strong>Light Theme</strong></sub>
      </td>
      <td align="center">
        <img src="./docs/assets/preview-dark.png" alt="Dewdrop dark task widget" width="310" />
        <br />
        <sub><strong>Dark Theme</strong></sub>
      </td>
    </tr>
  </table>
</div>

## Available in v0.3.0 (Public Beta)

- **Tasks, Lists & Subtasks:** Organize work across lists with priorities, due dates, inline `#tags`, one-level subtask checklists, and automatic parent progress tracking.
- **Global Quick Capture:** Summon a floating capture bar from any Windows app with `Ctrl+Shift+A`, or toggle the main widget with `Ctrl+Shift+Space`.
- **Pomodoro Focus Mode & Time Tracking:** Integrated 25/5/15 focus cycles, per-task stopwatch, atomic timer coordination, system tray controls, and crash-safe recovery.
- **Productivity Insights:** Local 7-day, 30-day, and 90-day completion and focus analytics with CSV, Markdown, and JSON backup/restore.
- **Reminders & Recurrence:** Local Windows notifications with optional lock-screen privacy mode and daily/weekly/monthly recurring tasks.

## Upcoming in v0.4.0 (Unreleased Desktop Workspace)

> Features below are implemented on `main` and currently undergoing release hardening for **v0.4.0**. The current public download remains **v0.3.0 Public Beta**.

- **Multiple Independent Desktop Widgets:** Pin separate task widgets per list with isolated window modes, themes, and opacity.
- **Sticky Notes:** Lightweight color-coded Markdown sticky notes with autosave and coordinated shutdown persistence.
- **Desktop Mode & Click-Through:** Pin widgets behind normal windows (`HWND_BOTTOM`) or enable click-through with tray and shortcut recovery.
- **Task Links & Attachments:** Attach local files, folders, and web URLs as safe references without copying or deleting originals.
- **Personalization Studio & Library:** 12 curated backgrounds, Image Studio for local images, and portable `.dewtheme` presets.
- **Universal Smart Priority Shortcuts & Single-Enter Quick Capture:** Type `!high`/`!h`/`!1`, `!medium`/`!med`/`!m`/`!2`, `!low`/`!l`/`!3`, or `!none`/`!0` (with backslash escaping `\\!high`, live preview, and manual override precedence) across task composers, Quick Capture, and Sticky Note conversion, plus single-`Enter` submission with `Tab`/`Arrow` hashtag autocomplete.

## Installation (v0.3.0 Public Beta)

Download the latest public beta from [GitHub Releases](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0):

| Installer                     | Architecture          | Size     | Notes                                     |
| ----------------------------- | --------------------- | -------- | ----------------------------------------- |
| `Dewdrop_0.3.0_x64-setup.exe` | Windows 10 / 11 (x64) | 2.23 MiB | Recommended NSIS installer                |
| `Dewdrop_0.3.0_x64_en-US.msi` | Windows 10 / 11 (x64) | 2.98 MiB | Alternative MSI package                   |
| `SHA256SUMS.txt`              | —                     | —        | Verify installer integrity before running |

> **Unsigned Beta Notice:** `v0.3.0` installers are currently unsigned, so Windows SmartScreen may show an unknown-publisher prompt. Always verify the published `SHA256SUMS.txt` checksums before running.

## Privacy

Dewdrop is **local-first and offline-first** by architecture:

- Zero user accounts, zero analytics, zero ads, and zero background network requests.
- Tasks, focus sessions, and preferences live in a local SQLite database inside `%APPDATA%\app.dewdrop.desktop\`.
- Read [PRIVACY.md](./PRIVACY.md) for full details.

## Technology Stack

- **Desktop & Backend:** Tauri v2, Rust, `rusqlite` (bundled SQLite), `serde`, `thiserror`
- **Frontend:** React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, Lucide React, Zustand
- **Website:** Astro, TypeScript, Playwright + Axe Accessibility

## Development Setup

```bash
pnpm install
pnpm dev:app   # Launch isolated dev desktop app (app.dewdrop.desktop.dev)
```

> **Important:** Always use `pnpm dev:app`, `pnpm qa:dev`, or `pnpm qa:build` for development and QA so your production database (`app.dewdrop.desktop`) remains untouched.

## Testing & Verification

```bash
pnpm check     # Prettier, ESLint, TypeScript, Vitest, and Rust cargo test
pnpm qa:build  # Build isolated QA release binary (src-tauri/target/qa/dewdrop-qa.exe)
```

## Documentation

Browse the documentation index at [docs/README.md](./docs/README.md):

- [Getting Started](./docs/getting-started.md) · [Architecture](./docs/architecture.md) · [Data Storage](./docs/data-storage.md)
- [Design System](./docs/design-system.md) · [Brand Guidelines](./docs/brand-guidelines.md) · [Testing](./docs/testing.md) · [Release Process](./docs/release-process.md)

## Contributing, Security & Community

- **Contributing:** Read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a pull request.
- **Security:** Report vulnerabilities privately via [SECURITY.md](./SECURITY.md).
- **Community:** Join [GitHub Discussions](https://github.com/MohitXCode/Dewdrop/discussions) or open an issue on [GitHub Issues](https://github.com/MohitXCode/Dewdrop/issues).

## License

Licensed under the [MIT License](./LICENSE). Copyright (c) 2026 MohitXCode.
