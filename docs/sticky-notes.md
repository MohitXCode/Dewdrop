# Sticky Notes

Dewdrop supports independent, local-first sticky notes running inside the same application process and sharing the existing SQLite database (`010_sticky_notes.sql`).

## Architecture

- **Single shared backend:** One application instance, one SQLite database, one system tray icon, and one global lifecycle. Closed, archived, and deleted notes never spawn WebViews.
- **Window labels & least privilege:** Open notes use `note-<id>` windows governed by `src-tauri/capabilities/notes.json`, isolated from Quick Capture, Productivity Insights, and task widgets.
- **Versioned structured document model:** Note content is stored as structured JSON (`content_format_version = 1`) with inline formatting (`bold`, `italic`, `underline`, `strikethrough`), paragraphs, bulleted/numbered lists, and interactive checklists. No unsanitized HTML is stored or executed. A plain-text `content_text` column powers fast search and previews inside the Notes Manager.
- **10 coordinated color presets:** `sage`, `yellow`, `peach`, `blush`, `lavender`, `sky`, `mint`, `warm_gray`, `charcoal`, and `inherit` — each with complementary light and dark palettes.

## Autosave & Recovery

- Edits autosave after `350 ms` of inactivity using optimistic revision checking (`expectedRevision`). Stale writes are rejected cleanly.
- IME composition pauses autosave until composition finishes.
- Closing a note flushes pending edits before hiding the window and preserving its content.
- **Data loss window:** Unflushed edits in the `350 ms` debounce window could be lost only on sudden process termination (e.g., power loss). Saved edits are committed atomically to SQLite.

## Deletion, Archive & Backups

- Deleting a note performs a **soft delete** (`deleted_at` timestamp), moving it to **Recently Deleted** with immediate **Undo** and hiding it from startup restoration.
- Permanent deletion requires explicit confirmation in **Settings → Notes**.
- Archived notes remain searchable and recoverable, and never reopen automatically on startup.
- JSON backups include `stickyNotes` (including active, archived, and soft-deleted notes). Older backups without `stickyNotes` import cleanly. Exported backups are plain JSON and may contain private notes.

## Privacy

All note content stays strictly local — no telemetry, external requests, AI services, cloud sync, or note content in diagnostic logs or system tray labels.
