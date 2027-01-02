# Dewdrop Security Architecture

This document describes Dewdrop's defensive security architecture, trust boundaries, Tauri v2 capability model, and platform integration as audited in Phase 38H.1.

## Application Components & Responsibilities

Dewdrop is a local-first, offline-first desktop application built on **Tauri v2**:

- **Frontend (WebView2 / React 19 + TypeScript + Zustand):** Renders UI views (`main`, `widget-*`, `note-*`, `quick-capture`, `settings`, `insights`, `onboarding`), manages transient UI state, and invokes typed Tauri IPC commands via `@tauri-apps/api`. It has **no direct SQL, filesystem, or OS process access**.
- **Backend (Rust / `src-tauri`):** Owns all SQLite persistence (`rusqlite` bundled SQLite with `PRAGMA foreign_keys = ON` and `WAL`), input validation, image normalization, backup/restore transactions, `.dewtheme` import/export, background reminder/focus/time schedulers, Win32 window modes, and system tray menus.
- **Data & Asset Storage:** Local SQLite database (`dewdrop.db`), normalized background images (`backgrounds/`), and pre-replace recovery snapshots (`backups/`) under `%APPDATA%\<bundle-identifier>\`.

## Trust Boundaries & Data Flow

```mermaid
flowchart LR
  subgraph Untrusted["External / User-Supplied Inputs"]
    UI["WebView2 Frontend (React)"]
    Files["User Files: .json Backups, .dewtheme, Images"]
    Links["Task Attachments (URLs, Local Paths)"]
  end

  subgraph Boundary["Tauri v2 IPC & Capability Boundary"]
    Caps["Per-Window Capabilities (src-tauri/capabilities/*.json)"]
    CSP["CSP: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"]
  end

  subgraph Trusted["Rust Backend (src-tauri)"]
    Cmds["commands/* (Deserialize + Delegate)"]
    Svcs["services/* (Validation, Transactions, Image Decode)"]
    DB[("SQLite (dewdrop.db) + backgrounds/")]
    OS["OS Shell: explorer.exe, Notifications, Autostart, Tray"]
  end

  UI -->|"Typed invoke()"| Caps --> Cmds --> Svcs --> DB
  Files -->|"Native Dialog Picker"| Svcs
  Links -->|"Scheme / Extension / UNC Checks"| OS
  CSP --- UI
```

### Key Boundary Protections

1. **No Raw SQL in Frontend:** All database operations execute through parameterized `rusqlite` queries in `src-tauri/src/services/`.
2. **Attachment & URL Validation (`attachment_service.rs`, `commands/attachments.rs`):**
   - Web links are restricted to `http://` and `https://` with valid hosts and no embedded credentials, whitespace, or control characters.
   - Local paths reject UNC shares (`\\server\share`), device paths (`\\?\`), relative paths, and control characters.
   - Opening attachments uses `explorer.exe` directly (never `cmd.exe`), and `BLOCKED_OPEN_EXTENSIONS` (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.msi`, `.lnk`, `.reg`, `.hta`, `.dll`, etc.) are revealed in Explorer instead of executed.
3. **Managed Background Image Processing (`background_asset_service.rs`):**
   - Enforces 15 MB input file limit, 12,000 px max source dimension, 128 MB decoded memory limit, and 1,920 px max stored dimension.
   - Re-encodes images (WebP/PNG) to strip EXIF/GPS metadata and normalize orientation, deduplicating by SHA-256.
4. **External Network Connections:**
   - The desktop app makes **zero** outbound network requests during normal operation (no telemetry, crash reporting, cloud sync, or auto-update checks).
   - Only the production website can load Microsoft Clarity after opt-in. Mask editable demo surfaces, keep user-entered text out of HTML attributes, and send only fixed download event names.
   - Google Search Console ownership for the website uses a public HTML file under `website/public/`. Preserve its name and contents across deployments. It runs no scripts and collects no visitor data.
   - The static product website (`website/`) is hosted separately on GitHub Pages; releases are distributed manually via GitHub Releases.

## Tauri Configuration & Per-Window Capabilities

- **Content Security Policy (`src-tauri/tauri.conf.json`):** `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:` — blocks remote scripts, remote frames, and external network fetches from the WebView.
- **Production DevTools:** Not enabled in `tauri.conf.json` or Rust setup (`open_devtools` is absent from `src-tauri/src/`).
- **Profile Separation:**
  - Production: `app.dewdrop.desktop` (`tauri.conf.json`)
  - Development: `app.dewdrop.desktop.dev` (`tauri.dev.conf.json`)
  - Isolated QA: `app.dewdrop.desktop.qa` (`tauri.qa.conf.json`, `qa-fault-injection` feature gated off in release builds)

| Window Label(s) | Capability File      | Granted Permissions                                                                                                    | Purpose                                      |
| --------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `main`          | `default.json`       | `core:default`, window drag/hide/show/minimize/focus/always-on-top/bounds, `notification:default`                      | Primary task widget                          |
| `widget-*`      | `widgets.json`       | Same as `default.json`                                                                                                 | Secondary desktop widgets                    |
| `note-*`        | `notes.json`         | `core:default`, window hide/show/close/focus/drag/always-on-top/title, `core:event:default`, `core:event:allow-listen` | Sticky notes                                 |
| `quick-capture` | `quick-capture.json` | `core:default`, window hide/show/focus/size/position                                                                   | Global Quick Capture                         |
| `settings`      | `settings.json`      | `core:default`, window focus/close/show/size/position, `dialog:allow-save`, `dialog:allow-open`                        | Settings, backups, `.dewtheme`, image studio |
| `insights`      | `insights.json`      | `core:default`, window focus/close/show/size/position, `dialog:allow-save`                                             | Productivity Insights & CSV/JSON export      |
| `onboarding`    | `onboarding.json`    | `core:default`, window focus/close/show                                                                                | First-run onboarding tour                    |

- **Backend-Only Plugins:** `tauri-plugin-autostart`, `tauri-plugin-global-shortcut`, and `tauri-plugin-single-instance` are managed in Rust without granting frontend capability permissions.
- **System Tray & Startup:** Tray menus expose widget/note/focus/tracking controls; note titles in the tray are hidden by default (`showNoteTitlesInTrayMenu = false`). Autostart is opt-in and never enabled by backup imports.
