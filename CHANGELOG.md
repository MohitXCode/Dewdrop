# Changelog

All notable changes to Dewdrop will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial Tauri v2 desktop application shell with frameless translucent widget window, native Windows Acrylic/Blur backdrop, and system tray integration.
- Configurable global keyboard shortcut (`Ctrl+Shift+Space` default) via `tauri-plugin-global-shortcut` with conflict detection and composer focus.
- Multiple task lists (`lists` table in migration `002_lists_priorities_due_dates.sql`) with compact header dropdown switcher, list creation/renaming/deletion, per-list counts, and moving tasks between lists.
- Optional task priorities (`none`, `low`, `medium`, `high`) with accessible color/text badges and optional priority sorting.
- Optional local due dates (`YYYY-MM-DD`) with quick presets (`Today`, `Tomorrow`, `This weekend`, `Next week`), custom date picker, and overdue/relative labels.
- Keyboard-accessible and right-click task context menu (`Edit`, `Priority`, `Due date`, `Move to list`, `Duplicate`, `Delete`).
- Local JSON (`schemaVersion: 1`) and Markdown backup export, plus validated JSON import with preview, `merge` / `replace` modes, automatic recovery backups, and transactional rollback.
- Single-instance enforcement (`tauri-plugin-single-instance`), disconnected-monitor window recovery, debounced window bounds persistence, and opt-in launch at startup (`tauri-plugin-autostart`).
- Vitest, React Testing Library, and Rust unit/integration test suites covering migrations, backups, lists, priorities, and due dates.
