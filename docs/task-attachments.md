# Task Links & Attachments

Dewdrop supports attaching reference-only resources to individual tasks (`011_task_attachments.sql`):

- **Website links** (`url`): validated with the standards-compliant `url` crate (`http://` and `https://` only; rejects `javascript:`, `data:`, `file:`, embedded credentials, malformed ports, missing hosts, control characters, whitespace, and oversized URLs).
- **Local files** (`file`): selected via the async native Windows file picker (`pick_attachment_file` running off the UI thread via `tauri::async_runtime::spawn_blocking`).
- **Local folders** (`folder`): selected via the async native Windows folder picker (`pick_attachment_folder` running off the UI thread via `tauri::async_runtime::spawn_blocking`).

## Reference-Only Storage

- Dewdrop never copies, moves, modifies, or deletes original files or folders.
- Removing an attachment removes only its database reference in `task_attachments`.
- Deleting a task cascades deletion of its attachment references (`ON DELETE CASCADE`) and closes the attachment panel gracefully if open.
- Local file/folder existence is checked outside the SQLite lock so missing or moved paths display a **Missing — Relink** badge with a **Relink** action.
- Resource type validation ensures file attachments point to files and folder attachments point to folders when the path exists.

## Security & Safe Opening

- Network shares, UNC paths (`\\server\share`, `//server/share`), and Windows device/extended-length paths (`\\?\`, `\\.\`) are rejected during creation, relinking, backup import, and opening.
- Potentially executable, script, or shortcut extensions (`.exe`, `.bat`, `.cmd`, `.ps1`, `.psm1`, `.vbs`, `.vbe`, `.js`, `.jse`, `.wsf`, `.wsh`, `.msi`, `.msp`, `.scr`, `.lnk`, `.reg`, `.hta`, `.com`, `.pif`, `.cpl`, `.dll`) are flagged and never launched directly. Opening them reveals their parent folder in Windows Explorer with the file selected.
- Stored and imported attachments are treated as untrusted and re-validated before opening or revealing. Dewdrop never automatically opens imported resources.
- No remote favicons, page titles, or link previews are fetched. Dewdrop remains strictly offline-first.

## Ordering & Multi-Widget Sync

- `reorder_attachments` executes inside a SQLite transaction and verifies that submitted IDs belong to the target task, are unique, and represent the complete current attachment list. Stale or invalid requests are rejected without modifying order.
- Every attachment mutation emits `dewdrop://data-changed` with scope `"tasks,attachments"`, keeping paperclip counts and open attachment panels synchronized across all desktop widgets.

## Backups

- JSON backups include an optional `taskAttachments` array.
  - Legacy backups without `taskAttachments` explicitly preserve existing attachments during **Replace** restore (snapshotted before `DELETE FROM tasks` triggers cascade deletion).
  - Modern backups containing `taskAttachments: []` intentionally clear attachments on **Replace**.
  - **Merge** skips duplicate `(task_id, kind, target)` references, validates every entry (rejecting unsafe URLs and UNC/device paths), and preserves missing local paths so users can relink them later.

## Known Limitation: Drag-and-Drop

Native OS file drag-and-drop onto task rows is intentionally disabled (`dragDropEnabled: false` via `disable_drag_drop_handler()`) to preserve smooth HTML5 task reordering on Windows WebView2. Use the **Attach file** and **Attach folder** native picker dialogs instead.
