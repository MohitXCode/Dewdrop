# Architecture

Dewdrop uses a two-layer local-first desktop architecture: a lightweight React + TypeScript UI running inside a Tauri v2 WebView, backed by a Rust core that owns all SQLite persistence and native window integration.

## High-Level Overview

```mermaid
flowchart LR
    UI["React UI (TypeScript + Tailwind)"] --> Store["Zustand Store (useAppStore)"]
    Store --> Adapter["DewdropAdapter (dewdropService.ts)"]
    Adapter -->|Tauri IPC invoke| Commands["Tauri Commands (commands/)"]
    Adapter -->|Browser dev fallback| LocalStorage["window.localStorage"]
    Commands --> Services["Rust Services (services/)"]
    Services --> DB["SQLite Database (database/mod.rs)"]
    DB --> File[("dewdrop.db")]
    Commands --> Window["Tauri Window & Tray API"]
```

## Frontend Architecture

The frontend lives in `src/` and is intentionally thin:

- **Components (`src/components/`, `src/features/`):** Presentational and feature components built with semantic HTML and centralized CSS tokens, including the in-widget `QuickSettingsPopover` and dedicated `SettingsApp` window (`?view=settings`).
- **State (`src/stores/useAppStore.ts`):** A single Zustand store holds `tasks`, `preferences`, `isLoading`, `error`, `isQuickSettingsOpen`, and `isSettingsOpen`, synchronized across windows via `dewdrop://data-changed`, `dewdrop://widgets-changed`, and `dewdrop://settings-context`. Components subscribe to minimal slices.
- **Service boundary (`src/services/dewdropService.ts`):** Abstracts Tauri `invoke` calls behind `DewdropAdapter`. When running outside Tauri (e.g., `pnpm dev` in a browser or Vitest), it switches automatically to a `localStorage` adapter so UI workflows remain testable without the native shell.

## Rust Backend Architecture

The backend lives in `src-tauri/src/` and follows a strict separation of concerns:

- **`commands/`:** Thin `#[tauri::command]` entry points (`lists.rs`, `tasks.rs`, `subtasks.rs`, `tags.rs`, `attachments.rs`, `focus.rs`, `time_tracking.rs`, `preferences.rs`, `backup.rs`, `window.rs`) that delegate to services and synchronize native window/shortcut state. Native attachment file/folder pickers run off the UI thread via `tauri::async_runtime::spawn_blocking`.
- **`services/`:** Pure business logic and validation (`list_service.rs`, `task_service.rs`, `subtask_service.rs`, `tag_service.rs`, `attachment_service.rs`, `focus_service.rs`, `time_tracking_service.rs`, `timer_coordinator.rs`, `preferences_service.rs`, `backup_service.rs`). Services accept `&Database` directly, enabling fast in-memory SQLite unit testing without launching a Tauri runtime.
- **`models/`:** Serializable structs (`Task`, `AppPreferences`) using `camelCase` JSON keys and a structured `AppError` enum powered by `thiserror`.
- **`database/mod.rs`:** Thread-safe `Mutex<Connection>` wrapper around `rusqlite` with WAL mode, foreign keys enabled, and embedded SQL migrations.
- **`lib.rs`:** Application bootstrap, database initialization in `app_data_dir`, `tauri-plugin-single-instance` (focuses existing window on duplicate launch), `tauri-plugin-autostart` registration, native Windows Acrylic/Blur backdrop application, disconnected-monitor window recovery, debounced window move/resize persistence, and system tray integration.

## IPC Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant R as React Component
    participant S as Zustand Store
    participant T as Tauri Command
    participant D as SQLite (rusqlite)

    U->>R: Submit new task
    R->>S: addTask(title)
    S->>T: invoke("create_task", { input })
    T->>D: Validate title & INSERT INTO tasks
    D-->>T: Persisted Task row
    T-->>S: Serialized Task JSON
    S-->>R: Update state & render item
```

## Error Handling

- Rust services return `AppResult<T>` (`Result<T, AppError>`). `AppError` implements `serde::Serialize` so structured error messages cross the Tauri IPC boundary cleanly.
- The frontend store captures rejected promises in `state.error` and displays a dismissible alert banner in `TaskList`.

## Scheduling & Reminders Architecture

- **Centralized Rust Scheduler (`reminder_scheduler.rs`):** A single background thread (`dewdrop-reminder-scheduler`) uses a `Condvar` to sleep until the next pending `reminder_at` (capped at 60 seconds for sleep/resume and DST resilience) and wakes immediately on task or preference mutations.
- **Delivery Scope:** Native Windows toast notifications (`tauri-plugin-notification`) are delivered while Dewdrop is open or minimized to the system tray. Dewdrop does not register a background OS service when fully exited; missed reminders are reconciled on next launch according to `missedReminderBehavior`.
- **Recurrence (`recurrence_service.rs`):** Completing a recurring task transactionally preserves the completed row and generates the next occurrence once (with month-end and Feb 29 leap-year clamping).

## Security Boundaries

- **No frontend SQL access:** The WebView cannot execute arbitrary SQL. It can only invoke strongly typed Rust commands that validate inputs and run parameterized queries.
- **Strict CSP:** `tauri.conf.json` restricts script and connection sources to `'self'`, blocking remote scripts and unintended outbound traffic.
- **Least-privilege capabilities:** `src-tauri/capabilities/default.json` grants only the window and notification permissions required for the main widget window, and `src-tauri/capabilities/quick-capture.json` grants only show/hide/focus/size/position permissions to the lazily created `quick-capture` window.
- **Global Quick Capture lifecycle:** `quick-capture` renders a dedicated lightweight `QuickCaptureApp` bundle (`index.html?view=quick-capture`) without mounting the main widget store or task list. Closing or destroying `quick-capture` never exits the app or overwrites `main` window bounds. Both windows synchronize via `dewdrop://data-changed` events emitted after SQLite commits, and independent global shortcuts (`Ctrl+Shift+Space` and `Ctrl+Shift+A`) are managed per-action without calling `unregister_all()`.
- **Draft & privacy behavior:** Unsaved Quick Capture drafts remain in memory only (never written to disk or logged) and are cleared only on successful persistence or explicit discard. On hide, Windows foreground focus is politely restored via `SetForegroundWindow` only when the saved `HWND` is still valid and belongs to another process.
- **Task attachments & drag-and-drop:** Reference-only `task_attachments` reject unsafe URL schemes, credentials, UNC/network shares, and device paths, and reveal executable/script extensions in Explorer instead of executing them. Task windows intentionally keep `dragDropEnabled: false` to preserve HTML5 task reordering on Windows WebView2; users attach files and folders via async native dialogs.
- **Desktop Mode (`src-tauri/src/platform/window_mode.rs`):** Implements mutually exclusive `normal`, `always_on_top`, and `desktop` modes using only officially supported Win32 APIs (`SetWindowPos` with `HWND_BOTTOM`, UI-thread `SetWindowSubclass` guarding `WM_WINDOWPOSCHANGING`, cleanup on `WM_NCDESTROY`, zero `WorkerW` embedding or polling). Fails safely back to `normal`.
- **Click-through Mode (`013_click_through.sql`):** Independent per-widget and per-Sticky-Note cursor pass-through (`set_ignore_cursor_events`) with separate `click_through_generations` stale-dispatch guards, bidirectional SQLite rollback on native failure, `restoreClickThroughOnStartup` opt-in (default `false`, gated on active system tray availability), backup import reset (`click_through = 0`), optional configurable emergency global shortcut (`Ctrl+Shift+L` default, enabled for new profiles), Settings lockout prevention, Sticky Note autosave flush protection, and system tray recovery actions.
- **Personalization Library & `.dewtheme` (`015_personalization_library.sql`):** `theme_library_service.rs` manages saved `appearance_presets`, fingerprint-deduplicated `favorite_appearances` and `recent_appearances` (12-entry cap), coordinated appearance-only `workspace_themes` (with 6 starter collections and pre-apply restore snapshots), and strict `#[serde(deny_unknown_fields)]` `.dewtheme` v1 export/import reusing `background_asset_service.rs`, while extending `collect_asset_reference_counts` across all library tables.
- **Custom Widget Backgrounds (`014_widget_backgrounds.sql`):** Layered `BackgroundLayer` rendering (non-interactive image/surface + tint + readability overlay + foreground content) driven by validated versioned `BackgroundConfig` JSON (`Default`, `Solid`, `Gradient`, `Glass`, `Image`) in `preferences`, `desktop_widgets`, and `sticky_notes`, backed by `background_asset_service.rs` (magic-byte/dimension validation, EXIF orientation normalization & metadata stripping, SHA-256 deduplication, atomic `.tmp-<uuid>` staging, `backgrounds/` managed assets) and bounded LRU-cached local canvas readability analysis (`backgroundAssetCache.ts`), preserving Desktop Mode and Click-through behavior.
- **Performance & Resource Lifecycle (`Phase 34B` & `Phase 38G.2A`):** `App.tsx` lazy-loads `SettingsPanel`, `KeyboardShortcutsPanel`, `FocusModeView`, `TimeHistoryPanel`, and `TaskAttachmentsPanel` behind an accessible `Suspense` fallback and error recovery boundary so ordinary widget startup avoids parsing deferred views. Secondary widget windows (`widget-*`) destroy their WebView2 instance when hidden (`hide_or_destroy_widget_window`) and recreate lazily from SQLite on show, while `"main"` hides to the tray to keep background services active. `quick-capture` lowers its WebView2 memory target (`MemoryUsageTargetLevel::Low`) immediately on hide and destroys after a 120-second idle grace period (`QuickCaptureLifecycleState` with generation-token cancellation, active-save/retry guards, and in-memory-only draft preservation for `quickCapturePreserveDraft`). `dewdrop-time-checkpoint` blocks on a `Condvar` when no stopwatch is running, and frontend Focus/Stopwatch UI tickers (`useSecondTicker.ts`) run at `1000ms` and pause when `document.hidden` is true. `TaskList.tsx` renders large task lists in `120`-item incremental batches; `App.tsx` coalesces `dewdrop://data-changed` bursts (`50ms`) and defers refreshes while `document.hidden`.
