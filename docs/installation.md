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

> Note: The `v0.1.0` Public Beta is **unsigned** (no Windows Authenticode certificate). Windows SmartScreen may show an unrecognized-app prompt on first launch. Verify your download against `checksums.txt` before running.

1. Download the recommended [NSIS `.exe` installer](https://github.com/MohitXCode/Dewdrop/releases/download/v0.1.0/Dewdrop_0.1.0_x64-setup.exe) (`2.01 MiB`) or the alternative [`.msi` installer](https://github.com/MohitXCode/Dewdrop/releases/download/v0.1.0/Dewdrop_0.1.0_x64_en-US.msi) (`2.73 MiB`) from the [v0.1.0 Release page](https://github.com/MohitXCode/Dewdrop/releases/tag/v0.1.0).
2. Verify the downloaded file's SHA-256 checksum in PowerShell against [checksums.txt](https://github.com/MohitXCode/Dewdrop/releases/download/v0.1.0/checksums.txt):
   ```powershell
   Get-FileHash .\Dewdrop_0.1.0_x64-setup.exe -Algorithm SHA256
   ```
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
