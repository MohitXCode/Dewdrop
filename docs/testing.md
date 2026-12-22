# Testing Strategy

Dewdrop uses fast, isolated tests at each architectural boundary.

## Test Layers

| Layer                   | Tooling                               | Location                       | Scope                                                                                                                                    |
| ----------------------- | ------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Store & UI unit tests   | Vitest + React Testing Library        | `src/**/*.test.{ts,tsx}`       | Zustand store actions, loading/empty/error states, Task Attachments panel, Quick Capture, Notes, Widgets                                         |
| Frontend workflow tests | Vitest + Testing Library + user-event | `tests/integration/*.test.tsx` | End-to-end UI interactions against the preview adapter                                                                                           |
| Rust service & DB tests | `cargo test` + in-memory SQLite       | `src-tauri/src/services/*.rs`  | Schema migrations, validation (URL/path/reorder), CRUD, backups, Focus Mode, time tracking, atomic `TimerCoordinator` rollback, checkpoints      |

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
```

## Writing Guidelines

- **Rust tests** should use `Database::open_in_memory()` so tests run deterministically in milliseconds without touching the user's filesystem.
- **Frontend tests** should query elements by accessible roles, labels, and visible text rather than internal CSS classes or component internals.
- Keep new tests focused on behavior and edge cases (empty inputs, invalid payloads, boundary clamping).
