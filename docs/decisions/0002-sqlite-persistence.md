# 0002: SQLite Persistence via Rust (`rusqlite`)

## Status

Accepted

## Context

Dewdrop requires reliable, offline-first local storage for tasks and preferences, with schema migrations and strict input validation.

## Decision

Manage SQLite directly inside the Rust backend using **`rusqlite`** (with the `bundled` feature) and expose typed, domain-specific Tauri commands to the React frontend.

## Alternatives Considered

- **`tauri-plugin-sql`:** Enables executing SQL queries directly from TypeScript, which reduces initial boilerplate but couples UI code to SQL syntax and widens the WebView security surface if frontend code is ever compromised.
- **JSON flat files:** Simple to read and write, but fragile under concurrent writes or crashes and lacks transactional schema migrations.

## Consequences

- The WebView cannot execute arbitrary SQL; all mutations go through validated Rust service functions with parameterized queries.
- `rusqlite` unit tests run directly against fast in-memory SQLite databases (`Database::open_in_memory()`) with `cargo test`.
- Bundling SQLite avoids relying on system-installed `sqlite3` libraries across Windows, macOS, and Linux.
