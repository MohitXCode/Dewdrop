# Sticky Notes

Dewdrop supports independent, local-first sticky notes running inside the same application process and sharing the existing SQLite database (`010_sticky_notes.sql`).

## Architecture

- **Single shared backend:** One application instance, one SQLite database, one system tray icon, and one global lifecycle. Closed, archived, and deleted notes never spawn WebViews.
- **Window labels & least privilege:** Open notes use `note-<id>` windows governed by `src-tauri/capabilities/notes.json`, isolated from Quick Capture, Productivity Insights, and task widgets.
- **Versioned structured document model:** Note content is stored as structured JSON (`content_format_version = 1`) with inline formatting (`bold`, `italic`, `underline`, `strikethrough`), paragraphs, bulleted/numbered lists, and interactive checklists. No unsanitized HTML is stored or executed. A plain-text `content_text` column powers fast search and previews inside the Notes Manager.
- **10 coordinated color presets:** `sage`, `yellow`, `peach`, `blush`, `lavender`, `sky`, `mint`, `warm_gray`, `charcoal`, and `inherit` — each with complementary light and dark palettes.

## Autosave & Recovery

- Edits autosave through a serialized queue (`createNoteAutosaveController`, `350 ms` debounce) guaranteeing at most one save in flight per note with explicit edit/saved generation tracking and optimistic revision checking (`expectedRevision`).
- Newer edits made while a save is in flight keep the note dirty and are queued immediately after the in-flight save returns. `Saved` is never shown until the latest edit generation is persisted.
- IME composition pauses autosave until composition finishes.
- **Mixed rich text formatting:** Selection-aware span formatting (`Ctrl+B`, `Ctrl+I`, `Ctrl+U`, plus toolbar **Bold / Italic / Underline / Strikethrough**) applies strictly to the selected slice while preserving surrounding spans, caret, Undo/Redo, and multiline editing. Plain-text edits diff minimal prefix/suffix changes so unaffected spans keep their formatting.
- Closing (`X` or `Alt+F4` / `WM_CLOSE`), archiving, duplicating, or deleting waits for `flush()` to succeed and refuses to hide/discard the note if saving fails, keeping **Retry save** visible.
- **Coordinated tray quit:** Choosing **Quit** from the system tray emits `dewdrop://request-note-flush` to every open note window and waits for explicit native-identity acknowledgments (`2.5 s` bounded timeout). If any note reports a save failure or times out, shutdown is **aborted** and the unresponsive/failing note window is focused so unsaved edits are never silently discarded.
- **Data loss window:** Unflushed edits in the `350 ms` debounce window could be lost only on sudden forced termination (e.g., power loss). Saved edits are committed atomically to SQLite.

## Deletion, Archive & Backups

- Deleting a note performs a **soft delete** (`deleted_at` timestamp), moving it to **Recently Deleted** with immediate **Undo** and hiding it from startup restoration.
- Permanent deletion requires explicit confirmation in **Settings → Notes**.
- Archived notes remain searchable and recoverable, and never reopen automatically on startup.
- **Backup Merge:** Never deletes existing notes. Skips identical duplicates, preserves both versions on conflicting IDs (assigning a fresh UUID, unique full-UUID `note-<uuid>` window label, and `" (Imported)"` suffix), deduplicates repeated imports of the same conflicting content, and rejects corrupt/unsupported documents or reserved window labels (`main`, `widget-*`, `quick-capture`, `insights`).
- **Backup Replace:** Distinguishes legacy backups omitting `stickyNotes` (preserves existing notes) from modern backups containing an explicit `stickyNotes` array — including empty `[]` (restores zero notes after confirmation). Strictly validates every note before deleting rows inside a single transaction.
- Exported backups are plain JSON and may contain private notes.

## Privacy & Defaults

- All note content stays strictly local — no telemetry, external requests, AI services, cloud sync, or note content in diagnostic logs.
- **Settings → Notes → Defaults** configures default color, theme, font size, dimensions, opacity, always-on-top, **Restore open notes on startup**, opt-in global **New-note shortcut** (`Ctrl+Shift+N`, disabled by default), and **Show note titles in tray menu** (disabled by default for privacy).
- **Notes Manager** uses server-side pagination (`list_notes_page`, `50` items per page with exact `totalCount` and **Load more**) so collections of 2,000+ notes remain browsable and searchable without loading full document bodies.
- Closing a note persists pending edits and destroys its inactive WebView window so hidden notes consume zero renderer RAM while staying safely stored in SQLite.
