# 0001: Desktop Framework Selection (Tauri v2)

## Status

Accepted

## Context

Dewdrop is a lightweight desktop to-do widget whose primary platform is Windows 10 and Windows 11, with planned expansion to macOS and Linux. Because the widget is intended to stay open alongside users' daily work, idle memory footprint, installer size, startup speed, and tight OS integration (frameless windows, system tray, local filesystem access) are critical.

## Decision

Use **Tauri v2** with a **Rust** backend and a **React + TypeScript + Vite** frontend.

## Alternatives Considered

- **Electron:** Mature cross-platform ecosystem, but ships a full Chromium runtime and Node.js process per app, increasing idle memory usage and installer size substantially for a single-window widget.
- **Native WinUI 3 / WPF:** Excellent Windows-native feel and low footprint, but makes future macOS and Linux support require separate UI codebases.
- **Flutter Desktop:** Single codebase across platforms, but heavier custom rendering pipeline and larger runtime binary than WebView2-backed Tauri on Windows.

## Consequences

- Uses the OS-provided WebView2 runtime on Windows, keeping installers small and memory overhead low.
- Enforces an explicit capability model (`src-tauri/capabilities/default.json`) between the WebView and native APIs.
- Contributors need both Node.js/pnpm and a Rust toolchain installed locally.
