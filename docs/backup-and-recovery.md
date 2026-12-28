# Dewdrop Backup & Recovery Architecture

This document covers Dewdrop's backup format, import/restore guarantees, and Phase 38H.1 verification results.

## Backup Formats & Export

1. **JSON Backup (`export_backup_json`):**
   - Schema version `1` (`BACKUP_SCHEMA_VERSION`).
   - Exports lists, tasks, subtasks, tags, `task_tags`, `focus_sessions`, `time_entries`, `task_completion_events`, `desktop_widgets`, `sticky_notes`, `task_attachments`, `appearance_presets`, `favorite_appearances`, `recent_appearances`, `workspace_themes`, and `preferences`.
   - Optionally embeds managed background images (`includeBackgroundImages`, base64-encoded with SHA-256 checksums; 15 MB per-image / 48 MB total payload caps).
   - Written atomically via `write_file_atomically` to a user-selected path.
2. **Markdown Export (`export_backup_markdown`):**
   - Human-readable read-only export of lists and tasks written atomically to a user-selected `.md` file.

## Import & Restoration Guarantees

- **Pre-Import Preview (`pick_and_preview_backup`):** Parses and validates the JSON payload and reports counts (`lists`, `tasks`, `reminders`, `backgroundImages`) before any database mutation occurs.
- **Import Modes:**
  - `Merge`: Inserts non-conflicting records, preserves existing notes/data, and handles ID/title conflicts safely without wiping existing state.
  - `Replace`: Automatically writes a pre-replace recovery snapshot (`%APPDATA%\<id>\backups\dewdrop-recovery-<timestamp>.json`) before mutating the database.
- **Transactional Atomicity:** All database writes during import run inside a single `rusqlite` transaction (`conn.transaction()`). Any validation, foreign-key, or write failure rolls back the entire import cleanly, preserving existing user data.
- **Legacy Backup Compatibility:** Backups from earlier Dewdrop versions (e.g., Phase 5 / v0.1–v0.3) that omit `sticky_notes`, `task_attachments`, `desktop_widgets`, or `window_mode` are accepted cleanly; missing optional sections are handled without erasing existing attachments or failing on legacy `alwaysOnTop` flags.
- **Safety Guards on Restore:**
  - **Autostart:** Never enables OS autostart from imported preferences.
  - **Click-through:** Resets imported widgets/notes to interactive (`clickThrough = false`) to prevent accidental lockout.
  - **Reminders:** Imported reminders remain suppressed unless `activateReminders` is explicitly opted in.
  - **Missing Assets/Attachments:** Missing local attachment targets are marked `exists: false` for non-destructive relinking; invalid background configs fall back safely.

## Phase 38H.1 Verification Results

Verified via the 15 Rust `backup_service` tests (`cargo test --manifest-path src-tauri/Cargo.toml backup_service` — 15 passed, 0 failed) against isolated in-memory and temporary SQLite databases (no production data accessed):

- Valid JSON/Markdown export and `Replace` / `Merge` round-trips (including 1,000-task scale and portable background images).
- Legacy Phase 5 backup compatibility and `taskAttachments` preservation.
- Rejection of malformed JSON, unsupported schema versions, corrupt note documents, and tampered image SHA-256 checksums with full transaction rollback and zero data loss.
- Pre-replace recovery snapshot creation and SQLite `PRAGMA integrity_check` / `foreign_key_check` verification.
