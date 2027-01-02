# Privacy Policy

Dewdrop is designed to keep your tasks and preferences strictly on your own device.

## Optional website analytics

The separate [Dewdrop website](https://mohitxcode.github.io/Dewdrop/privacy/#website) loads Microsoft Clarity only after you opt in. Clarity uses analytics cookies for visits, approximate locations, referrers, heatmaps, session recordings and download clicks. The site masks interactive demo content and denies advertising storage. Your browser saves your choice locally. Select **Analytics settings** in the footer to change it. This does not affect the desktop application.

## Data Stored Locally

Dewdrop stores the following information locally in a SQLite database (`dewdrop.db`) inside your operating system's application data directory:

- Task titles, completion state, display order, priorities, due dates, reminder timestamps, recurrence rules, subtasks, tags, reference-only task attachments (URLs, local file/folder paths, display labels), focus/time history, desktop widgets, sticky notes (including formatted JSON content, appearance, archived/soft-deleted state), managed local background images (normalized WebP/PNG copies stored under `backgrounds/` with EXIF/GPS metadata stripped), and creation/update timestamps.
- Application preferences, including theme selection, background opacity, always-on-top setting, reminder preferences, note defaults, opt-in shortcuts, and window position and dimensions.
- **Sticky notes in the system tray:** By default, private note titles and content are never shown in system tray menus (`Show note titles in tray menu` is disabled by default).
- **Encryption status:** Local SQLite databases (`dewdrop.db`), recovery snapshots (`backups/`), exported JSON/Markdown backups, and `.dewtheme` files are **not encrypted at rest** by Dewdrop; they rely on your operating system's user-account file permissions and any host full-disk encryption (such as BitLocker).

When running the web-only development preview outside the desktop shell, data is stored in your browser's `localStorage` under `dewdrop.preview.*` keys.

- **Backup & theme confidentiality:** Exported JSON backups are unencrypted plaintext files and may contain private tasks, sticky notes, and reference-only `taskAttachments` local file/folder paths (which may include local Windows usernames or identifying folder names). Exported `.dewtheme` theme files contain only appearance tokens and optional embedded background images using anonymous IDs (`asset-1`), never tasks, notes, or local filesystem paths.

## Notifications and Reminders

- **Local scheduling only:** Reminders are evaluated locally by the Rust backend while Dewdrop is running or minimized to the system tray. Reminders do not fire while Dewdrop is completely exited. No push notification servers are used.
- **Notification privacy:** You can disable **Show task titles in notifications** in **Settings → Reminders** to hide task text from Windows toast previews.
- **Imported backups:** Importing a JSON backup never activates stored reminders automatically unless you explicitly opt in during import.

## Data Sharing and Network Requests

- **No cloud sync:** Your data never leaves your device.
- **No network requests:** The desktop application enforces a strict Content Security Policy (`default-src 'self'`) and makes no outbound network requests.
- **No automatic update checks:** Dewdrop does not phone home to check for updates. New releases are distributed manually through GitHub Releases.
- **No analytics or telemetry:** Dewdrop collects no usage metrics, crash reports, identifiers, or behavioral telemetry.
- **No third-party integrations:** Dewdrop does not embed third-party SDKs, trackers, or advertising frameworks.

## Data Retention and Deletion

- Data persists on disk only for as long as you keep it.
- Deleting a task removes its row from the local SQLite database immediately.
- **Uninstalling Dewdrop:** Uninstalling Dewdrop on Windows removes the application executable and shortcuts, while preserving `%APPDATA%\app.dewdrop.desktop\` (`dewdrop.db`, `backgrounds/`, `backups/`, and `EBWebView/`) so user data is not lost on upgrades.
- **Complete deletion:** To delete all stored Dewdrop data, close the application (including from the system tray) and delete `%APPDATA%\app.dewdrop.desktop\` (including `dewdrop.db`, `-wal`/`-shm` SQLite files, `backgrounds/`, `backups/`, and `EBWebView/`).
