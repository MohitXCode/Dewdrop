# Privacy Policy

Dewdrop is designed to keep your tasks and preferences strictly on your own device.

## Data Stored Locally

Dewdrop stores the following information locally in a SQLite database (`dewdrop.db`) inside your operating system's application data directory:

- Task titles, completion state, display order, and creation/update timestamps.
- Application preferences, including theme selection, background opacity, always-on-top setting, and window position and dimensions.

When running the web-only development preview outside the desktop shell, data is stored in your browser's `localStorage` under `dewdrop.preview.*` keys.

## Data Sharing and Network Requests

- **No cloud sync:** Your data never leaves your device.
- **No network requests:** The desktop application enforces a strict Content Security Policy (`default-src 'self'`) and makes no outbound network requests.
- **No automatic update checks:** Dewdrop does not phone home to check for updates. New releases are distributed manually through GitHub Releases.
- **No analytics or telemetry:** Dewdrop collects no usage metrics, crash reports, identifiers, or behavioral telemetry.
- **No third-party integrations:** Dewdrop does not embed third-party SDKs, trackers, or advertising frameworks.

## Data Retention and Deletion

- Data persists on disk only for as long as you keep it.
- Deleting a task removes its row from the local SQLite database immediately.
- To delete all stored Dewdrop data, close the application and delete `dewdrop.db` (and any accompanying `-wal` / `-shm` SQLite files) from your local application data directory (`%APPDATA%\app.dewdrop.desktop\` on Windows).
