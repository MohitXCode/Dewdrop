# Changelog

All notable changes to Dewdrop will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Custom Image Backgrounds & Image Studio (`Phase 33B`):** Managed local image backgrounds (**PNG / JPG / JPEG / WebP**) under **Settings → Appearance → Background → Image** and Sticky Notes, featuring the dedicated **Image Studio** on an elevated theme-aware controls surface (`Choose / Replace`, interactive drag-to-reposition + keyboard nudge + `Center` / `Reset framing`, **Framing** (`Cover` / `Contain` / `Stretch` / `Tile`, `Zoom 100%–250%`, `Horizontal` / `Vertical`), **Adjustments** (`Brightness`, `Contrast`, `Saturation`, `Background blur 0–24px`, `Image opacity`, tint color & opacity, `Reset all adjustments`), and **Readability** (`Auto Readability` offscreen canvas analysis accounting for aspect ratio, fit mode, color adjustments, tint, opacity, blur, and underlying surface, readability scrim `0%–70%`, estimated minimum contrast & warning), Rust-side validation (magic bytes, `15 MB` input / `12,000 px` / `128 MB` decoded limits, `1920 px` Lanczos3 downscale, pure-Rust EXIF orientation normalization & metadata stripping, SHA-256 deduplication, atomic `.tmp-<uuid>` staging, `backgrounds/` managed storage), shared cross-window `BackgroundDraftRegistry` protecting active drafts and cleaning cancelled/replaced/closed-window uncommitted imports, **Background Images Storage** manager with `72px` thumbnails, bounded LRU image cache, reference counts, and orphan cleanup, plus opt-in portable **Include background images** JSON backup export/restore (`48 MB` payload cap, SHA-256 verification, Merge deduplication, missing-asset fallback).
- **Custom Widget Backgrounds (`014_widget_backgrounds.sql`):** Adaptive **Settings → Appearance → Background** editor with compact live preview, 12 curated WCAG AA themes (`Morning Dew`, `Forest Mist`, `Midnight Sky`, `Lavender Bloom`, `Ocean Breeze`, `Rose Quartz`, `Warm Sand`, `Arctic Frost`, `Matcha`, `Sunset Glow`, `Graphite`, `Cloud Glass`), **Default / Solid / Gradient / Glass** modes (2–3 stops, linear/radial, angle, reverse, internal CSS blur, readability overlay, background-only opacity), draft `Apply` / `Cancel` / `Reset` / `Apply to all` confirmation, layered `BackgroundLayer` rendering keeping text crisp, independent per-widget & Sticky Note overrides, duplication preservation, and JSON backup roundtrip with invalid-config fallback.
- **Click-through Mode (`013_click_through.sql`):** Independent per-widget and per-Sticky-Note cursor pass-through flag backed by Tauri v2's `set_ignore_cursor_events` API with safe UI-thread dispatch (`apply_click_through_checked`), separate `click_through_generations` stale-dispatch guard, bidirectional DB rollback on native failure, `restoreClickThroughOnStartup` opt-in (default `false`, gated on tray availability), backup import reset (`click_through = 0`), optional configurable emergency global shortcut (`Ctrl+Shift+L` default, disabled by default) with conflict detection and retry, first-time confirmation dialog in `WindowModeMenu` and **Settings → Widgets**, Settings lockout guard, Sticky Note IME-safe `flushSave` protection before activation, and system tray recovery (**Disable click-through for all windows**, **Open interactive Settings**, and individual **Restore interaction** items preserving hidden window visibility).
- **Desktop Mode & Window Modes (`012_window_modes.sql`):** Three mutually exclusive per-widget and per-Sticky-Note window modes (**Normal**, **Always on Top**, **Desktop Mode**) backed by officially supported Win32 APIs (`SetWindowPos` with `HWND_BOTTOM`, UI-thread `SetWindowSubclass` guarding `WM_WINDOWPOSCHANGING`, zero `WorkerW` embedding, zero polling, automatic cleanup on `WM_NCDESTROY`), compact `WindowModeMenu` header dropdown, 3-way selector in **Settings → Widgets**, Sticky Notes integration, legacy `always_on_top` synchronization, graceful fallback to `Normal`, and system tray recovery actions (**Reset all window modes to Normal**, **Recover off-screen windows**).
- **Task Links & Attachments (`011_task_attachments.sql`):** Reference-only website links (`http://`/`https://` validated via the `url` crate), local files, and local folders attached to tasks via non-blocking async native pickers (**Links & Files** context menu item and clickable paperclip count badge on tasks), with file-type icons, compact overflow menus, inline rename, copy-success feedback, open, reveal in Windows Explorer, missing-path detection and relink, strict transactional `reorder_attachments` validation, UNC/device/network path blocking, file-vs-folder type checks, executable/script launch protection (reveals in Explorer instead), graceful panel close on task deletion, cross-widget `dewdrop://data-changed` sync, and backward-compatible `taskAttachments` JSON backup export/restore.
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

- Embed the official multi-resolution Dewdrop `icon.ico` into the Windows NSIS setup EXE (`bundle.windows.nsis.installerIcon`) and uninstaller (`bundle.windows.nsis.uninstallerIcon`).
- Add Dewdrop-branded native NSIS wizard header (`150×57` BMP) and sidebar (`164×314` BMP) artwork.
- Add `32×32` PNG favicon fallback and `180×180` Apple touch icon to the official website.
- Add automated PE `RT_ICON` branding verification and `v0.1.1 → v0.1.2` upgrade smoke tests in GitHub Actions.

## [0.1.1] - 2026-12-21

Maintenance pre-release focused on high-DPI window sizing, Light-mode and custom accent contrast, and global shortcut conflict reporting.

### Fixed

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

- Compact task row layout at 280px–320px widths so task titles use full row width with metadata below and overlay hover/focus actions.
- Context menu max-height scrolling so bottom actions stay accessible at compact widget heights.
