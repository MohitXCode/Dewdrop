# Changelog

All notable changes to Dewdrop will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial Tauri v2 desktop application shell with frameless translucent widget window and system tray integration.
- SQLite-backed task persistence (`list`, `create`, `update`, `delete`, `reorder`) with embedded schema migrations.
- Local preferences storage for theme mode (`system`, `light`, `dark`), background opacity, always-on-top state, and window position/dimensions.
- React + TypeScript widget interface with accessible keyboard controls, design tokens, and reduced-motion/high-contrast support.
- Vitest, React Testing Library, and Rust unit/integration test suites.
- GitHub Actions CI, build, and draft release workflows, plus repository documentation under `docs/`.
