# Installation

## Supported Platforms

| Platform            | Status                     |
| ------------------- | -------------------------- |
| Windows 10 (64-bit) | Primary supported platform |
| Windows 11 (64-bit) | Primary supported platform |
| macOS               | Planned                    |
| Linux               | Planned                    |

Dewdrop requires the Microsoft Edge WebView2 Runtime on Windows, which is pre-installed on Windows 11 and most Windows 10 systems.

## Installing from a Release

> Note: Dewdrop `v0.3.0` Beta is **unsigned** (no Windows Authenticode certificate). Windows SmartScreen may show an unrecognized-app prompt on first launch. Verify your download against `checksums.txt` before running.

1. Download the recommended [NSIS `.exe` installer](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64-setup.exe) (`2.23 MiB`) or the alternative [`.msi` installer](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64_en-US.msi) (`2.98 MiB`) from the [v0.3.0 Release page](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0).
2. Verify the downloaded file's SHA-256 checksum in PowerShell against [checksums.txt](https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/checksums.txt):
   ```powershell
   Get-FileHash .\Dewdrop_0.3.0_x64-setup.exe -Algorithm SHA256
   ```
3. Run the installer and launch Dewdrop from the Start Menu.

## Upgrading from v0.1.0, v0.1.1, or v0.1.2

1. Close Dewdrop if it is running (including from the system tray).
2. Optionally export a JSON backup from **Settings → Data → Export JSON Backup**.
3. Run the matching `v0.3.0` installer (`Dewdrop_0.3.0_x64-setup.exe` for NSIS or `Dewdrop_0.3.0_x64_en-US.msi` for MSI) directly over your existing installation without uninstalling first.
4. Forward-only SQLite migrations `004_subtasks` and `005_tags` run automatically on launch. Existing lists, tasks, priorities, due dates, reminders, recurrence rules, and preferences in `%APPDATA%\app.dewdrop.desktop\dewdrop.db` are preserved.

## Building from Source

If you want to run Dewdrop before the first packaged release, see [Development Setup](./development.md) and run:

```bash
pnpm tauri build
```

Generated installers are written to `src-tauri/target/release/bundle/`.

## Uninstalling

- **Windows:** Uninstall **Dewdrop** from **Settings > Apps > Installed apps**.
- **User data:** Uninstalling the executable preserves your local database by default. To remove all tasks and preferences, delete `%APPDATA%\app.dewdrop.desktop\`.
