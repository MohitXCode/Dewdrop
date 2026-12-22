# Task Links & Attachments

Dewdrop supports attaching reference-only resources to individual tasks (`011_task_attachments.sql`):

- **Website links** (`url`): strictly `http://` or `https://` (no `javascript:`, `data:`, `file:`, credentials, or whitespace).
- **Local files** (`file`): selected via the native Windows file picker (`pick_attachment_file`).
- **Local folders** (`folder`): selected via the native Windows folder picker (`pick_attachment_folder`).

## Reference-Only Storage

- Dewdrop never copies, moves, modifies, or deletes original files or folders.
- Removing an attachment removes only its database reference in `task_attachments`.
- Deleting a task cascades deletion of its attachment references (`ON DELETE CASCADE`).
- Local file/folder existence is checked outside the SQLite lock so missing or moved paths display a **Missing** badge with a **Relink** action.

## Security & Safe Opening

- Potentially executable, script, or shortcut extensions (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.msi`, `.scr`, `.lnk`, `.reg`, `.hta`, `.com`, `.pif`, `.cpl`, `.dll`) are flagged and never launched directly. Clicking **Reveal** opens their parent folder in Windows Explorer with the file selected.
- No remote favicons, page titles, or link previews are fetched. Dewdrop remains strictly offline-first.

## Multi-Widget Sync & Backups

- Every attachment mutation emits `dewdrop://data-changed` with scope `"tasks,attachments"`, keeping paperclip counts and open attachment panels synchronized across all desktop widgets.
- JSON backups include an optional `taskAttachments` array.
  - Legacy backups without `taskAttachments` explicitly preserve existing attachments during **Replace** restore (snapshotted before `DELETE FROM tasks` triggers cascade deletion).
  - Modern backups containing `taskAttachments: []` intentionally clear attachments on **Replace**.
  - **Merge** skips duplicate `(task_id, kind, target)` references and validates every entry before committing.
