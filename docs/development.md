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

```bash
# Run the full desktop application (Tauri + Vite HMR + Rust backend)
pnpm tauri dev

# Or run only the frontend in a browser using the localStorage preview adapter
pnpm dev
```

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
