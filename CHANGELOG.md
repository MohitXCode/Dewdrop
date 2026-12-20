# Changelog

All notable changes to Dewdrop will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial Tauri v2 desktop application shell with frameless translucent widget window and system tray integration.
- Native Windows Acrylic/Blur backdrop support (`EffectsBuilder`) with CSS translucency fallback.
- SQLite-backed task persistence (`list`, `create`, `update`, `delete`, `restore`, `clear_completed`, `reorder`) with embedded schema migrations.
- Local preferences storage for editable list title, theme mode (`system`, `light`, `dark`), accent color presets (`sage`, `sky`, `sand`, `slate`), background opacity, always-on-top state, opt-in launch at startup (`tauri-plugin-autostart`), window position/size memory toggles, and completed task display rules.
- React + TypeScript widget interface (`320 x 420` default) with drag-and-drop and keyboard (`Alt+Up`/`Alt+Down`) reordering, undo delete toast, clear completed action, subtle CSS animations, and reduced-motion/high-contrast support.
- Vitest, React Testing Library, and Rust unit/integration test suites.
- Single-instance enforcement (`tauri-plugin-single-instance`), disconnected-monitor window recovery, and debounced window bounds persistence.
- GitHub Actions CI, build, and draft release workflows, plus repository documentation under `docs/`.
