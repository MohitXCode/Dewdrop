# Testing Strategy

Dewdrop uses fast, isolated tests at each architectural boundary.

## Website performance checks

Run the production browser suite to verify the WebGL fallback and landscape startup. For the 3D logo, use `?d3review=1` to skip the trailer and compare main-thread long tasks with software WebGL enabled. Check that the canvas animates and that the SVG remains visible if WebGL is unavailable. Compare mobile and desktop PageSpeed reports on the deployed homepage, including blocking time and layout shift. Test the preview, skipped trailer, section links, reduced motion and scroll transitions before publishing.

## Test Layers

| Layer                   | Tooling                               | Location                       | Scope                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store & UI unit tests   | Vitest + React Testing Library        | `src/**/*.test.{ts,tsx}`       | Zustand store actions, loading/empty/error states, Hybrid Settings (`QuickSettingsPopover`, `SettingsApp`, search), lazy-loaded panels (`LazySettings`), visibility-aware `useSecondTicker`, Task Attachments panel, `WindowModeMenu`, Quick Capture, Notes, Widgets |
| Frontend workflow tests | Vitest + Testing Library + user-event | `tests/integration/*.test.tsx` | End-to-end UI interactions against the preview adapter                                                                                                                                                                                                               |
| Rust service & DB tests | `cargo test` + in-memory SQLite       | `src-tauri/src/services/*.rs`  | Schema migrations (`001`–`015`), validation (URL/path/reorder/window mode/click-through/background/image EXIF & SHA-256/`.dewtheme`), CRUD, portable backups, Focus Mode, time tracking, `TimerCoordinator`                                                          |

## Running Tests

```bash
# Run all JS unit and integration tests
pnpm test

# Watch mode during frontend development
pnpm test:watch

# Run Rust unit tests
pnpm test:rust

# Run full verification suite (format, lint, typecheck, JS tests, Rust tests)
pnpm check

# Run website Astro typecheck, production build, and Playwright + Axe suite
pnpm --dir website build && pnpm --dir website test:e2e
```

## Writing Guidelines

- **Rust tests** should use `Database::open_in_memory()` so tests run deterministically in milliseconds without touching the user's filesystem.
- **Frontend tests** should query elements by accessible roles, labels, and visible text rather than internal CSS classes or component internals.
- Keep new tests focused on behavior and edge cases (empty inputs, invalid payloads, boundary clamping).
- See [docs/qa/v0.4.0-performance-report.md](qa/v0.4.0-performance-report.md) for the Phase 34B isolated QA benchmark methodology, SQLite `EXPLAIN QUERY PLAN` results, and 15-minute idle stability measurements.
- See [docs/qa/v0.4.0-accessibility-and-visual-audit.md](qa/v0.4.0-accessibility-and-visual-audit.md) for the Phase 34C accessibility, forced-colors, and visual audit results.
