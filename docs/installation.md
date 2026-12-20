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

> Note: Dewdrop is currently in initial development (`0.1.0` unreleased). Pre-built installers will be published on the repository's GitHub Releases page once the first release is tagged.

1. Download the Windows installer (`.exe` NSIS setup or `.msi`) from GitHub Releases.
2. Verify the downloaded file's SHA-256 checksum against the release `checksums.txt` file.
3. Run the installer and launch Dewdrop from the Start Menu.

## Building from Source

If you want to run Dewdrop before the first packaged release, see [Development Setup](./development.md) and run:

```bash
pnpm tauri build
```

Generated installers are written to `src-tauri/target/release/bundle/`.

## Uninstalling

- **Windows:** Uninstall **Dewdrop** from **Settings > Apps > Installed apps**.
- **User data:** Uninstalling the executable preserves your local database by default. To remove all tasks and preferences, delete `%APPDATA%\app.dewdrop.desktop\`.
