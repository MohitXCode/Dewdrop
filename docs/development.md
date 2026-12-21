# Development Setup

Set up a local Dewdrop development environment from a clean checkout.

## Prerequisites

### All Platforms

- **Node.js** 22+ or 24+
- **pnpm** 10+ (repo uses pnpm v12)
- **Rust** toolchain 1.92+ (installed via `rustup`, including `rustfmt` and `clippy`)
- **Git**

### Windows 10 / 11

- **Microsoft Visual Studio C++ Build Tools** (Desktop development with C++ workload, MSVC + Windows SDK)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11)

### Linux (Future Target)

If compiling the Tauri shell on Linux, install Tauri v2's WebKitGTK and AppIndicator system libraries (`libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `build-essential`).

## Initial Setup

```bash
pnpm install
```

## Running in Development

Dewdrop isolates desktop identities so development and QA builds never touch your production database (`app.dewdrop.desktop`):

- **Production:** `app.dewdrop.desktop` (built only via `pnpm tauri build`)
- **Development:** `app.dewdrop.desktop.dev` (`src-tauri/tauri.dev.conf.json`)
- **QA:** `app.dewdrop.desktop.qa` (`src-tauri/tauri.qa.conf.json`)

```bash
# Run the isolated Development desktop application (Tauri + Vite HMR + Rust backend)
pnpm dev:app

# Run the isolated QA desktop application in dev mode
pnpm qa:dev

# Build and launch the isolated QA release binary (src-tauri/target/qa/dewdrop-qa.exe)
pnpm qa:build
pnpm qa:launch

# Or run only the frontend in a browser using the localStorage preview adapter
pnpm dev
```

> **Note:** On Windows, Tauri resolves `app_data_dir()` via `SHGetKnownFolderPath`, so overriding `$env:APPDATA` does **not** isolate the database. Always use `pnpm dev:app`, `pnpm qa:dev`, or `pnpm qa:build` / `pnpm qa:launch`. Non-production builds also refuse to open `app.dewdrop.desktop\dewdrop.db` and disable `launchAtStartup` registration.

## Verification Commands

```bash
pnpm check          # Format check, ESLint, TypeScript, Vitest, and Rust tests
pnpm lint:fix       # Auto-fix ESLint issues
pnpm format         # Format workspace files with Prettier
pnpm typecheck      # Run TypeScript compiler checks
pnpm test           # Run Vitest unit and integration tests
pnpm test:watch     # Run Vitest in watch mode
pnpm test:rust      # Run Rust unit tests
pnpm build          # Typecheck and build production frontend assets
pnpm tauri build    # Build desktop installers
```
