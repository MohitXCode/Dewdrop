# Changelog

All notable changes to Dewdrop will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Moved website logo rendering to a worker on browsers with OffscreenCanvas support to keep the page responsive during WebGL startup.

- Reduced website startup work by deferring offscreen scenery, sharing wave gradients, preloading the main font and skipping the 3D bundle when WebGL is unavailable.

- Added opt-in Microsoft Clarity to the website with masked demos and separate Microsoft Store, EXE and MSI click counts. The desktop app remains telemetry-free.

- Clarified the website’s Windows app description, linked the official downloads in structured data and added a plain-text product guide for readers and crawlers.

- Added a static Google Search Console verification file to the website without adding visitor tracking.

- Removed decorative dots and floating bubbles from the website and softened the night sky and snow.

- Animated the website footer with moving water, reflections that follow the waves and interactive splashes. Reduced motion shows a still version.

- Linked six website features with scroll-driven chapter transitions and direct navigation, redesigned the searchable FAQ and added a wave animation to the homepage footer.

- Added a scroll-driven desktop tour, a fullscreen playground with movable notes and a live clock, a floating navigation dock, optional sound effects and a new download animation to the website.

- Removed the website highlights carousel so the interactive demo follows the hero directly.

- Redesigned the interactive website demo with eight live palettes, task progress, a lined notebook and a focus timer that keeps running across tabs.
- Corrected the Quick Capture shortcut to Ctrl+Shift+A in the website demo and added an editable, animated Inbox preview.

- Added an autoplaying workspace preview for task widgets, Sticky Notes and packing lists.

- Added a working focus and break countdown and a pausable, looping tour of local storage, offline use, backups and source code to the website.

- Reworked the website theme preview with a six-second tour, animated weather and reflections, a draggable glass widget, keyboard navigation, and local photo previews.

- Added a pausable, animated Tasks, Notes, and Focus preview to the website download section.

- The homepage now plays a muted, captioned preview once before showing the widgets. The expanded trailer includes feature shortcuts.

## [0.5.1] - Release candidate

### Added

- Choose fonts in onboarding and Settings with a live preview, including Georgia and Verdana.
- Restore all widgets from the tray, undo Desktop Mode or click-through within five seconds, and confirm click-through before activation. New profiles use Ctrl+Shift+L when available.
- Build and verify Microsoft Store packages with an optional submission workflow for stable releases.

### Fixed

- Quick Capture has a draggable grip and logo, a shorter hint, and transparent rounded corners.
- Task widgets and Sticky Notes no longer draw square native shadows around rounded surfaces. Frosted widgets use a tinted surface.
- Bring to front returns the selected desktop widget to Normal mode.
- Include target-size icons for Windows taskbar, Start and task switching.

### Website

- Watch the 15-second Dewdrop trailer with English captions from the website hero or GitHub README.

### Changed

- Combined the website’s focus and break previews into one compact timer.

- Rebuilt the website previews with animated tasks, sticky notes, focus sessions and theme changes. Added playback controls and a Microsoft Store link.

- **Onboarding Welcome 3D Logo (`#82`):** Replaced the settle-only onboarding mark and rounded-square fallback container with a continuously rotating, studio-lit Satin Sage Enamel 3D Dewdrop logo on a transparent canvas (`18s` Y-axis rotation, `6s` gentle float, staged `0.0–1.0s` intro choreography, Light/Dark theme adaptation, `visibilitychange` pause, GPU resource cleanup, and clean transparent SVG fallback for reduced motion or WebGL unavailability).
- **Procedural 3D Onboarding Steps 2–5:** Rebuilt Onboarding Steps 2–5 with a hybrid procedural Three.js + live React DOM architecture (`src/features/onboarding/procedural/`): **Make it yours** (3D rounded widget slab + interactive ceramic accent tokens), **Your first task** (3D task card + extruded checkmark + live smart-parsing typing & SVG strikethrough), **Capture anything** (parametric 3D mechanical keycaps with concave dishes + projected live Quick Capture / Sticky Note panel), and **You're all set** (3D widget, sticky note, Focus torus ring with tabular-nums timer, and miniature Dewdrop logo), plus spatial step transitions and programmatic SVG/HTML reduced-motion fallbacks.

## [0.5.0] - 2026-12-29

### Added

- **First-Time User Onboarding & Replayable Welcome Tour:**
  - Added a dedicated, singleton, resizable native **Onboarding** window (`?view=onboarding`, default `720×520`, minimum `640×480`, centered) with optional lazy-loaded Three.js satin-sage Dewdrop mark (`dewdrop3dLogo.ts`, stopping `requestAnimationFrame` on settle and disposing GPU resources on exit) and immediate official SVG fallback (`BrandMark`) for reduced motion or unavailable WebGL.
  - Added a 5-step interactive onboarding journey: **Welcome**, **Make it yours** (isolated draft appearance preview for System/Light/Dark, accents, and presets), **Your first task** (reusing `parseSmartTaskInput`, `parseHashtags`, and `PRIORITY_DISPLAY_META` on temporary demo data), **Capture anything** (live configured Quick Capture and Sticky Note shortcuts with conflict/disabled states), and **You're all set** (atomic completion persistence and main-window reveal).
  - Added reliable fresh-install vs existing-user migration detection (`017_onboarding_state.sql` + `onboarding_service.rs`), backup-restore protection (`ensure_backup_restore_onboarding_state_conn`), background-startup deferral (`--minimized` / `--autostart`), and a **Replay introduction** entry in **Settings → About Dewdrop** (`SettingsPanel.tsx`, `settingsRegistry.ts`) that preserves tasks, notes, completion history, and preferences unless explicitly applied.

- **Hybrid Quick Settings & Dedicated Full Settings Window:**
  - Added an in-widget **Quick Settings** popover (`QuickSettingsPopover`) triggered by the header gear icon with **Global vs This Widget** scope toggle, **System / Light / Dark** appearance mode, accent swatches, live-previewed background opacity slider with committed SQLite persistence, window mode switcher (**Normal / On Top / Desktop**), override reset, `Escape` focus restoration, and **Open Full Settings** launcher.
  - Added a dedicated, resizable, singleton native **Settings** window (`?view=settings`, default `960×680`, minimum `680×480`) with safe monitor-clamped bounds persistence, grouped sidebar navigation (**General**, **Workspace**, **Productivity**, **System**), local searchable preferences (`Ctrl+K` with keyboard navigation and scroll-to-highlight), interactive **Live Widget Preview** with per-widget context switching, flat **Backgrounds & Image Studio / Personalization Library** tabs, unified **Focus & Time**, and **Keyboard Shortcuts** view.

- **Feature Discoverability & UX Improvements:**
  - Redesigned the `TitleBar` `More actions` menu into a 4-group feature launcher (**Capture & Search**, **Productivity**, **Workspace**, **Help**) with Lucide icons, right-aligned dynamic shortcut hints, `ArrowUp`/`ArrowDown`/`Home`/`End`/`Escape` keyboard navigation, and direct launchers for `Search tasks`, `Quick Capture`, `New Sticky Note`, `Focus Mode`, `Time History`, `Productivity Insights`, `Manage Widgets`, `Manage Notes`, and `Keyboard Shortcuts`.
  - Added a searchable, categorized `KeyboardShortcutsPanel` reflecting live user shortcut preferences, a dismissible `Quick tips` card in the empty Inbox state, a one-time close-to-tray confirmation toast on first window close, an idle linked-task `<select>` in `FocusModeView`, and a backup path-reference note in **Settings → Data**.

- **Security, Privacy & Data Protection Documentation:**
  - Added [docs/security-architecture.md](./docs/security-architecture.md), [docs/data-protection.md](./docs/data-protection.md), [docs/backup-and-recovery.md](./docs/backup-and-recovery.md), and [docs/security-maintenance.md](./docs/security-maintenance.md) documenting trust boundaries, Tauri v2 per-window capabilities, local data retention/encryption status, backup/recovery guarantees, dependency audit baselines, and release hygiene controls.

### Changed

- **Startup & Background Resource Efficiency:**
  - **Lazy-loaded deferred panels in `App.tsx`:** Deferred `SettingsPanel`, `TaskAttachmentsPanel`, `TimeHistoryPanel`, `FocusModeView`, and `KeyboardShortcutsPanel` via `React.lazy` + `Suspense` with `DeferredPanelBoundary` error recovery, reducing `App` initial chunk from `140.43 KB` (`31.18 KB` gzip) to `106.85 KB` (`24.97 KB` gzip).
  - **Two-stage main-widget hide lifecycle:** When `"main"` is hidden to the system tray, Dewdrop sets `ICoreWebView2Controller::SetIsVisible(false)` and `ICoreWebView2_19::SetMemoryUsageTargetLevel(LOW)`, then schedules `ICoreWebView2_3::TrySuspend` after a 60-second inactivity delay, restoring cleanly on reveal with full state reconciliation.
  - **Quick Capture resource lifecycle:** On hide, `quick-capture` lowers its WebView2 memory target and schedules destruction after a 120-second inactivity grace period while preserving in-memory draft state and retry guards.
  - **Event-driven time checkpointing & shared 1s UI ticker:** Replaced unconditional 60-second polling in `dewdrop-time-checkpoint` with a `Condvar` that sleeps with zero wakeups when no stopwatch is running, and consolidated Focus/Stopwatch UI timers onto a shared visibility-aware `useSecondTicker` hook.

- **Task Rendering, Search & Multi-Widget Optimization:**
  - **Window-scoped task loading:** Added optional `list_id` filtering to `list_tasks` so secondary widgets load only their assigned list on startup and external data changes, hydrating all tasks on-demand for Search/Smart Views and re-scoping on close.
  - **Async hydration & scope hardening:** Added `getDesiredTaskScopeListId`, `listSelectSeq`, `refreshRev.tasks` versioning, in-flight `ensureAllTasksLoaded` deduplication, parallelized `list_attachment_counts` into startup `Promise.all`, and bounded per-renderer background asset caches.
  - **Render-pure bucket memoization & pre-indexed search:** Replaced module-level `TaskList` caches with `useMemo` + `areTaskItemPropsEqual`, pre-indexed lowercase titles/subtasks/tags for fast search, fixed `#tag`-only search, and added `useLayoutEffect` anchor scroll and focus restoration on search close.

- **Backup, Security & Dependency Maintenance:**
  - Enforced opaque import tokens (`PendingBackupSelectionState`) and atomic, bounded recovery snapshots (`MAX_RECOVERY_SNAPSHOTS = 5`) during backup imports (`#77`).
  - Updated `zbus` to `5.19.1`/`6.9.0`, added `cargo-deny` policy (`#78`), and overrode transitive `domutils` to `>=4.1.0` in the website workspace (`#76`).

### Fixed

- **Responsive UI Consistency Across Compact Windows:**
  - Kept `TitleBar` single-row at `280px` with compact header spacing, full-title tooltips, and automatic overflow of the standalone `Settings` button into `More actions` below `305px`.
  - Reserved non-overlapping `shrink-0` flex space for `TaskItem` hover/focus actions, added `@container/note` responsive formatting overflow below `250px` on Sticky Notes, replaced multi-row Settings pill wrapping below `400px` with a compact category selector, improved Quick Capture translucent surface contrast, and added viewport-aware flipping/clamping to `TaskContextMenu` and `WindowModeMenu`.
  - Fixed `SearchBar` keyboard and accessible control regression coverage (`#63`, contributed by `@Thisismeyassine`).

## [0.4.0] - 2026-12-25

**Dewdrop v0.4.0 — The Desktop Workspace Update** (Pre-release).

### Added

- **Multiple Desktop Widgets (`009_desktop_widgets.sql`):** Independent desktop widget windows sharing one Dewdrop process and local SQLite database, with per-widget list assignment, isolated list creation/deletion, independent pinning and window modes, logical bounds persistence, visibility & startup restoration controls, **Settings → Widgets** management, live system tray **Widgets** submenu, and cross-window synchronization.
- **Sticky Notes (`010_sticky_notes.sql`):** Independent local-first desktop sticky notes (`note-*` windows) with versioned structured formatting (bold, italic, underline, strikethrough, bulleted/numbered lists, interactive checklists), 10 light/dark color presets, IME-safe autosave with flush-on-close, **Convert to task** sheet (with date selection and cross-window task navigation), searchable **Settings → Notes** manager (including Archive and Recently Deleted), and system tray **Notes** submenu (titles only).
- **Task Links & Attachments (`011_task_attachments.sql`):** Reference-only website links (`http://`/`https://`), local files, and local folders attached to tasks via non-blocking native pickers, with file-type icons, inline rename, open, reveal in Windows Explorer, missing-path detection and relink, and atomic task delete/undo preservation.
- **Desktop Mode & Window Modes (`012_window_modes.sql`):** Three mutually exclusive per-widget and per-Sticky-Note window modes (**Normal**, **Always on Top**, **Desktop Mode** backed by Win32 `SetWindowPos`/`SetWindowSubclass` with `HWND_BOTTOM`), plus tray **Reset all window modes to Normal** and **Recover off-screen windows**.
- **Click-through Mode (`013_click_through.sql`):** Independent per-widget and per-Sticky-Note cursor pass-through (`set_ignore_cursor_events`) with first-time confirmation, Settings lockout guard, IME-safe Sticky Note flush before activation, optional `restoreClickThroughOnStartup` (disabled by default), configurable emergency global shortcut, and tray recovery actions.
- **Custom Widget Backgrounds & Image Studio (`014_widget_backgrounds.sql`):** Adaptive **Settings → Appearance → Background** editor with live preview, 12 curated WCAG AA background themes, **Default / Solid / Gradient / Glass / Image** modes, and the dedicated **Image Studio** (PNG/JPG/JPEG/WebP up to 15 MB, EXIF orientation normalization & metadata stripping, SHA-256 deduplication, drag-to-reposition framing, color adjustments, Auto Readability scrim analysis, and storage cleanup).
- **Personalization Library & Portable `.dewtheme` Sharing (`015_personalization_library.sql`):** **Settings → Appearance → Library** with miniature previews across **All Themes**, **Favorites**, **Recent**, and **Workspaces** (6 starter collections + user snapshots with **Restore Previous**), appearance-only Copy/Paste, multi-target apply, and `.dewtheme` v1 export/import with conflict resolution.
- **Windows Notification Diagnostics (`Settings → Reminders`):** Read-only Win32 registry inspection paired with notification permission state distinguishing confirmed disabled, available, and unknown states, with **Open Windows Settings**, **Send Test Notification**, and **Refresh status**.

### Improved

- **Inbox Default List & Smart View Clarity (`016_rename_default_list_to_inbox.sql`):** Renamed the default list from `Today` to `Inbox` (preserving user-renamed lists and existing `Inbox` collisions), organized the list selector into **Smart views** vs **Lists** with **Open in new widget**, and aligned undated task creation defaults.
- **Universal Smart Priority Parsing & Single-Enter Quick Capture:** Added `!high`/`!h`/`!1`, `!medium`/`!med`/`!m`/`!2`, `!low`/`!l`/`!3`, and `!none`/`!0` shortcuts across Quick Capture, Task Composer, and Sticky Note task conversion, with `\!high` escaping, URL/path false-positive protection, and single-`Enter` submission when hashtag autocomplete is open without arrow navigation.
- **Synchronized Native Window Titles:** Synchronized OS window titles (`<Subject> — Dewdrop`) across list/Smart View switches, renames, widgets, and Sticky Note title autosaves.

### Fixed

- **Live Tracked-Time Synchronization & Duration Precision:** Fixed stale task-row and Insights totals after Focus completions, skips, ends, and atomic timer switches, and preserved `1m 30s`-style sub-10-minute precision in `formatDurationCompact`.
- **Sticky Note Recovery & Validation:** Added strict versioned document validation and non-destructive plain-text/legacy recovery (`parseNoteDocumentWithRecovery`, `recoverLegacyProseMirrorDoc`) without silently discarding malformed blocks.
- **Data Settings Error Visibility & Attachment Undo:** Surfaced backup errors directly inside **Settings → Data**, extracted structured Tauri error messages in `TaskAttachmentsPanel`, and restored `task_attachments` atomically on task delete + Undo.

### Accessibility

- Added `@media (forced-colors: active)` Windows High Contrast system-color rules and expanded `@media (prefers-reduced-motion: reduce)` in `tokens.css` and `global.css`.
- Darkened light-mode `--accent-primary` tokens (`default`, `ocean`, `forest`, `rose`, `sand`) to maintain `>= 4.5:1` contrast over translucent canvases.
- Enabled responsive `flex-wrap` in `TitleBar` for `200%` text scaling, applied `.dewdrop-focus` `:focus-visible` indicators across interactive inputs, replaced hardcoded `text-white`/`bg-white/*` classes with semantic tokens, and isolated header menu state to prevent overlapping menus.

### Performance

- Added bounded incremental task-list DOM rendering (`120`-item batches with scroll and **Show more** expansion, cutting 5,000-task WebView2 Private Bytes by `55.9%` in controlled benchmarks).
- Added draft-safe hidden secondary widget WebView cleanup (`WidgetDirtyRegistry` + `WidgetLifecycleLock`), a 48-entry LRU `readabilityCache`, exact event-scope token matching, and `150 ms` max-wait event coalescing.

### Reliability

- Converted native file/folder/save dialogs (`export_backup_json`, `export_backup_markdown`, `pick_and_preview_backup`, `export_insights_csv`, `export_theme_file`, `pick_and_preview_theme_file`) to non-blocking `async` Tauri commands using `spawn_blocking`.
- Verified `10×` and `25×` restart cycles, immediate tray-Quit flush, crash recovery (idle/Focus/stopwatch), malformed preferences/missing background/off-screen coordinate recovery, single-instance enforcement, and `v0.1.0`–`v0.3.0` → `016` schema migrations.

### Privacy and Data Handling

- All tasks, subtasks, notes, backgrounds, themes, Focus sessions, and time entries remain 100% local in SQLite (`%APPDATA%\app.dewdrop.desktop\dewdrop.db`) with zero outbound network requests, analytics, or telemetry.
- EXIF/GPS/camera metadata is stripped from imported background images; `.dewtheme` exports strip personal paths and task data; Insights CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).

### Known Limitations

- Windows installers are currently unsigned (`AuthenticodeStatus: NotSigned`) and may trigger a Windows SmartScreen prompt until code signing is active.
- Live Windows Narrator spoken output, live OS Windows Contrast Themes (`Aquatic`, `Desert`, `Dusk`, `Night sky`), physical multi-DPI monitor switching, and Windows sign-in autostart remain pending host-OS manual verification.
- **Sticky Notes (`010_sticky_notes.sql`):** Independent local-first desktop sticky notes (`note-*` windows, `src-tauri/capabilities/notes.json`) with versioned structured document storage (paragraphs, bold/italic/underline/strikethrough, bulleted/numbered lists, interactive checklists, Unicode/emoji), 10 coordinated light/dark color presets, IME-safe `350 ms` autosave with optimistic revision checking and flush-on-close, explicit **Convert to task** action, searchable **Settings → Notes** manager (All/Open/Pinned/Archived/Recently Deleted + Undo + permanent delete confirmation), live system tray **Notes** submenu (titles only, never body text), lazy window creation with keyed bounds debouncing, and backward-compatible `stickyNotes` JSON backup export/restore.
- **Multiple Desktop Widgets (`009_desktop_widgets.sql`):** Independent desktop widget windows sharing one Dewdrop process and local SQLite database, with per-widget list assignment (including isolated `createList`/`deleteList` selection routing), independent pinning (`togglePin`), strict `globalPreferences` vs effective widget preference separation, logical size/position persistence (including `main` widget bounds sync), visibility, `restore_on_startup`, `showCompleted`, opacity/theme/accent overrides, inline **Settings → Widgets** manager (rename, create new list inline, bring to front), live system tray **Widgets** submenu (**Show all / Hide all / New widget / Manage widgets...** + individual restore items with `(hidden)` state), cross-window synchronization for subtasks and time totals with stale-response rejection, recoverable secondary widget hydration errors, `widget-*` least-privilege capability (`src-tauri/capabilities/widgets.json`), `desktopWidgets` JSON backup compatibility, and `v0.3.0 -> current` installer upgrade matrix coverage.

## [0.3.0] - 2026-12-21

**Dewdrop v0.3.0 — Focus & Productivity Update** (Public Beta — Release Preparation).

### Added

- **Productivity Insights** (`008_task_completion_events.sql`) in a dedicated lazy secondary window (`900 × 680` default, `600 × 480` min, independent from `alwaysOnTop`) accessible from the header and system tray, with Overview/Focus/Time/Activity tabs, date range presets + Custom + period navigation, chronological zero-activity buckets, interactive stacked source chart with gridlines/Y-axis/keyboard navigation and `<details>` data-table alternative, focus-hour histogram, additive equal-allocation multi-tag breakdowns, task/list/source breakdowns with Show More expansion, grouped estimate accuracy (zero N+1 queries), 12w/26w/52w activity heatmap with month/weekday labels and Today indicator, full-history streaks (> 365 days), DST-aware local date bucketing (`chrono::Local`), unpaused cross-midnight session splitting (with honest start-day fallback for legacy paused records), live `dewdrop://data-changed` updates, durable `task_completion_events` backup support, and streaming date-filtered CSV export (`daily_summary`, `task_completions`, `time_entries`, `focus_sessions`) with zero arbitrary record limits and formula-injection protection.
- **Task Time Tracking** (`007_time_tracking.sql`) with `time_entries` table, nullable `tasks.estimated_duration_ms`, partial unique index `idx_time_entries_single_active`, authoritative Rust `TimeTrackingEngine` (monotonic `Instant` timing, restart recovery clamped to `[0, 12h]`), mutual exclusion with Focus Mode so Pomodoro and stopwatch timers never double-count, and `focus_sessions` remaining authoritative for Pomodoro time.
- Task stopwatch (`CompactTrackingBar`), task-level **Time & Estimate** panel (`TimeHistoryPanel` with manual historical date/start-time logging, Today/Yesterday shortcuts, overlap & future validation, edit/delete with undo toast, estimate editor with progress & over-estimate state, and read-only Pomodoro history rows), **Track Time** / **Time & Estimate** task context menu actions with keyboard scroll-into-view, subtle tracked-time indicator on task rows, **Settings → Time** preferences, tray tracking status label, and backward-compatible `timeEntries` JSON backup export/restore.
- Centralized `TimerCoordinator` (`src-tauri/src/services/timer_coordinator.rs`) executing cross-timer Focus ↔ Stopwatch transitions inside a single SQLite transaction (updating runtime anchors and emitting events only after commit), with failure-injection rollback tests, atomic auto-start conflict checks, dedicated Windows system tray stopwatch actions (**Open Tracked Task**, **Pause/Resume Tracking**, **Stop & Save Tracking**), and tray Focus routing through the coordinator.
- Durable 60-second background checkpoint worker (`dewdrop-time-checkpoint`, `WHERE status = 'running'`) plus graceful exit flush, ensuring confirmed elapsed time survives crashes without crediting unverified offline gaps (`> 2m` or backward clock shift recovers **paused** with an unverified-gap banner).
- **Pomodoro Focus Mode** (`006_focus_sessions.sql`) with authoritative Rust `FocusEngine` (monotonic `Instant` timing, restart recovery with backward-clock clamping, single active timer invariant, and `Condvar` completion worker with native Windows notifications and independent sound toggle).
- Focus Mode UI (`FocusModeView` circular SVG progress ring, `tabular-nums` countdown, cycle progress dots, end-session confirmation, `CompactFocusBar` when returning to tasks, `Timer` header toggle, **Start Focus** task context menu action, and **Settings → Focus** controls).
- System tray Focus status and `Start`/`Pause`/`Resume`/`End Focus Session` controls, plus backward-compatible `focusSessions` JSON backup export/restore (`task_id` set to `NULL` on task deletion while preserving `task_title_snapshot`).

### Fixed

- **Responsive UI Consistency Across Compact Windows:** Kept `TitleBar` single-row with smart list-title truncation at `280px`, reserved non-overlapping flex space for `TaskItem` hover/focus actions, added `@container/note` formatting overflow and `Convert to task` label/scroll clearance on Sticky Notes (`220×200` / `280×280`), switched Settings navigation to a single-row horizontally scrollable tab strip, improved custom HEX input and disabled `Apply` contrast, tightened Quick Capture `#tag` pill and autocomplete spacing, and added viewport-aware flipping/clamping to context and window-mode menus.

- Hardened Focus Mode reliability: partial unique index (`idx_focus_sessions_single_active`) enforcing a single active session in SQLite, atomic elapsed/paused duration preservation on session replacement/cancellation, bounded exponential backoff on timer worker DB errors, atomic `start_session_if_idle` for automatic transitions (completion and skip) so a newer manual session is never cancelled, long-break progression derived strictly from genuinely completed focus sessions (skipping focus sessions never advances toward a long break), restart cycle-progress recovery from completed focus sessions only, backup import active-session normalization, shared monotonic frontend countdown anchor across remounts, out-of-order push event rejection, same-task reopen, and replacement confirmation UI.
- Extended `.github/workflows/installer-smoke-test.yml` upgrade matrix to cover `v0.2.0 -> current` for both NSIS and MSI installers.

## [0.2.0] - 2026-12-21

**Dewdrop v0.2.0 — The Productivity Update** (Public Beta).

### Added

- Environment isolation for desktop development and QA builds (`src-tauri/tauri.dev.conf.json` using `app.dewdrop.desktop.dev`, `src-tauri/tauri.qa.conf.json` using `app.dewdrop.desktop.qa`), `pnpm dev:app` / `pnpm qa:dev` / `pnpm qa:build` / `pnpm qa:launch` scripts, distinct tray tooltips, runtime guards preventing non-production builds from opening `app.dewdrop.desktop\dewdrop.db`, and disabled Windows autostart registration for Dev/QA builds.
- Global Quick Capture (`Ctrl+Shift+A` default, configurable independently from `Ctrl+Shift+Space`) as a dedicated lazily created frameless floating window (`quick-capture`) with smart date/reminder/recurrence/hashtag parsing, tag autocomplete, destination list and priority selectors, in-memory draft preservation, `Quick Add Task` tray menu entry, narrowly scoped `src-tauri/capabilities/quick-capture.json`, Windows foreground-focus restoration (`GetForegroundWindow` / `SetForegroundWindow`), and cross-window `dewdrop://data-changed` synchronization.
- Atomic transactional task and tag creation in `task_service::create_task` with normalized tag reuse and idempotent client `id` retry handling.
- Reusable tags and advanced filtering (migration `005_tags.sql`) with `tags` and `task_tags` tables, eight semantic tag colors (`sage`, `ocean`, `lavender`, `rose`, `amber`, `sky`, `slate`, `coral`), inline `#hashtag` recognition with escaping (`\#`) and removable preview chips, `#` autocomplete dropdown, clickable tag chips with `+N` overflow toggle, **Manage tags** task context menu picker, **Settings → Tasks → Tags** manager with delete confirmation, Any/All multi-tag + Untagged + Has subtasks filtering inside `Ctrl+F` search, recurring task tag inheritance, and JSON/Markdown backup export & restore (with normalized-name merge remapping).
- Subtasks and automatic progress tracking (migration `004_subtasks.sql`) with one-level checklist items, expandable/collapsible chevron toggle persisted in `expandedTaskIds`, `3.5px` accent progress bar (`completed/total`), inline creation (`Ctrl+Enter` or context menu **Add subtask**), inline editing, drag-and-drop and `Alt+ArrowUp`/`Alt+ArrowDown` reordering, undo deletion (for both individual subtasks and parent tasks with children), duplication, cross-list movement, subtask search matching with highlighting, recurring task subtask cloning (resetting child completion), optional parent auto-completion (`autoCompleteParentOnSubtasks`, default off), progress bar toggle (`showSubtaskProgress`, default on), and JSON/Markdown backup export & restore support.

## [0.1.2] - 2026-12-21

Maintenance pre-release fixing Windows installer/uninstaller icon embedding and completing brand asset consistency across Windows and the official website.

### Fixed

- **Responsive UI Consistency Across Compact Windows:** Kept `TitleBar` single-row with smart list-title truncation at `280px`, reserved non-overlapping flex space for `TaskItem` hover/focus actions, added `@container/note` formatting overflow and `Convert to task` label/scroll clearance on Sticky Notes (`220×200` / `280×280`), switched Settings navigation to a single-row horizontally scrollable tab strip, improved custom HEX input and disabled `Apply` contrast, tightened Quick Capture `#tag` pill and autocomplete spacing, and added viewport-aware flipping/clamping to context and window-mode menus.

- Embed the official multi-resolution Dewdrop `icon.ico` into the Windows NSIS setup EXE (`bundle.windows.nsis.installerIcon`) and uninstaller (`bundle.windows.nsis.uninstallerIcon`).
- Add Dewdrop-branded native NSIS wizard header (`150×57` BMP) and sidebar (`164×314` BMP) artwork.
- Add `32×32` PNG favicon fallback and `180×180` Apple touch icon to the official website.
- Add automated PE `RT_ICON` branding verification and `v0.1.1 → v0.1.2` upgrade smoke tests in GitHub Actions.

## [0.1.1] - 2026-12-21

Maintenance pre-release focused on high-DPI window sizing, Light-mode and custom accent contrast, and global shortcut conflict reporting.

### Fixed

- **Responsive UI Consistency Across Compact Windows:** Kept `TitleBar` single-row with smart list-title truncation at `280px`, reserved non-overlapping flex space for `TaskItem` hover/focus actions, added `@container/note` formatting overflow and `Convert to task` label/scroll clearance on Sticky Notes (`220×200` / `280×280`), switched Settings navigation to a single-row horizontally scrollable tab strip, improved custom HEX input and disabled `Apply` contrast, tightened Quick Capture `#tag` pill and autocomplete spacing, and added viewport-aware flipping/clamping to context and window-mode menus.

- Restore window dimensions in logical pixels (`LogicalSize`) with automatic scale-factor conversion from `v0.1.0` physical bounds, launch-monitor scale fallback when `rememberPosition` is disabled, and mixed-DPI / disconnected-monitor support.
- Improve Light theme contrast in `tokens.css` (`#467A6B` default Evergreen accent, `#5C626B` muted text, `#5E646D` completed text, and accessible priority colors) and ensure custom accent derivation (`deriveCustomAccentTokens`) maintains `>= 4.5:1` foreground contrast across all RGB and grayscale values with `#000000` fallback.
- Surface startup global-shortcut registration conflicts with a non-blocking banner and live status/retry controls in Settings → General.

## [0.1.0] - 2026-12-20

Initial public beta release for Windows 10 and Windows 11 (x64).

### Added

- Initial Tauri v2 desktop application shell with frameless translucent widget window, native Windows Acrylic/Blur backdrop, and system tray integration.
- Configurable global keyboard shortcut (`Ctrl+Shift+Space` default) via `tauri-plugin-global-shortcut` with conflict detection and composer focus.
- Multiple task lists (`lists` table in migration `002_lists_priorities_due_dates.sql`) with compact header dropdown switcher, list creation/renaming/deletion, per-list counts, and moving tasks between lists.
- Optional task priorities (`none`, `low`, `medium`, `high`) with accessible color/text badges and optional priority sorting.
- Optional local due dates (`YYYY-MM-DD`) with quick presets (`Today`, `Tomorrow`, `This weekend`, `Next week`), custom date picker, and overdue/relative labels.
- Keyboard-accessible and right-click task context menu (`Edit`, `Priority`, `Due date`, `Move to list`, `Duplicate`, `Delete`).
- Local JSON (`schemaVersion: 1`) and Markdown backup export, plus validated JSON import with preview, `merge` / `replace` modes, automatic recovery backups, and transactional rollback.
- Single-instance enforcement (`tauri-plugin-single-instance`), disconnected-monitor window recovery, debounced window bounds persistence, and opt-in launch at startup (`tauri-plugin-autostart`).
- Local task reminder scheduling (`reminder_at`, `reminder_fired_at`) using a centralized Rust `Condvar` scheduler and native Windows notifications (`tauri-plugin-notification`) while Dewdrop is running or minimized to tray, with quiet hours, missed-reminder handling, and privacy preview masking.
- Recurring tasks (`daily`, `weekdays`, `weekly`, `monthly`, `yearly`, `custom` intervals, selected weekdays, optional end date and max occurrences) with leap-year/month-end clamping, transactional next-occurrence generation, and single vs. future-occurrence deletion.
- Local natural-language quick task entry (`smartParse.ts`) with removable preview chips and an opt-out preference.
- Lightweight `Ctrl+F` cross-list search and filter bar, plus derived Smart Views (`All Tasks`, `Today`, `Upcoming`, `Overdue`, `Completed`) in the header dropdown.
- Eight curated theme presets (`Dewdrop`, `Midnight`, `Lavender`, `Ocean`, `Forest`, `Rose`, `Sand`, `Graphite`) with Light/Dark/System support, background material selector (`Frosted`, `Glass`, `Solid`), corner radius presets (`Sharp`, `Rounded`, `Pill`), custom HEX accent picker with WCAG contrast derivation, typography presets (`System`, `Segoe UI`, `Segoe UI Variable`, `Inter`, `Monospace`), font size scaling, task density (`Compact`, `Comfortable`, `Spacious`), reduce-motion toggle, widget behavior locks (`lockPosition`, `lockSize`, `autoFocusComposer`, `showTaskCount`), and a tabbed Settings navigation.
- Brand identity refresh (`assets/brand/`): approved Dewdrop Check gradient mark, flat small-size mark, monochrome variants, wordmarks, `1280x640` social preview, multi-resolution Windows `.ico`/Tauri icons, in-app header/About/empty-state integration, and `docs/brand-guidelines.md`.
- Vitest, React Testing Library, and Rust unit/integration test suites covering migrations, backups, lists, priorities, due dates, reminders, recurrence, smart parsing, search, smart views, and theme utilities.

### Fixed

- **Responsive UI Consistency Across Compact Windows:** Kept `TitleBar` single-row with smart list-title truncation at `280px`, reserved non-overlapping flex space for `TaskItem` hover/focus actions, added `@container/note` formatting overflow and `Convert to task` label/scroll clearance on Sticky Notes (`220×200` / `280×280`), switched Settings navigation to a single-row horizontally scrollable tab strip, improved custom HEX input and disabled `Apply` contrast, tightened Quick Capture `#tag` pill and autocomplete spacing, and added viewport-aware flipping/clamping to context and window-mode menus.

- Compact task row layout at 280px–320px widths so task titles use full row width with metadata below and overlay hover/focus actions.
- Context menu max-height scrolling so bottom actions stay accessible at compact widget heights.
