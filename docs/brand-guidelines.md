# Dewdrop Brand Guidelines

## Brand Identity

- **Product Name:** Dewdrop (capitalized `Dewdrop`)
- **Tagline:** _A little clarity for your day._
- **Creator:** MohitXCode
- **Personality:** Calm, lightweight, friendly, thoughtful, trustworthy, minimal, and modern.

## Official Logo & Approved Variants

Dewdrop's primary mark pairs a balanced geometric water droplet with an integrated negative-space checkmark (`64 × 64` viewBox, `<mask>` cutout so the checkmark remains transparent across all surfaces).

| Asset                                                                                                                  | Usage                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`assets/brand/logo.svg`](../assets/brand/logo.svg)                                                                    | Primary gradient mark (`#76A396` → `#467A6B` → `#29473F`) for app icon, installer, README, About panel, and social preview |
| [`assets/brand/logo-flat.svg`](../assets/brand/logo-flat.svg)                                                          | Flat Primary Sage (`#638B80`) mark for `16px`–`20px` icons, system tray, and compact widget header                         |
| [`assets/brand/logo-dark.svg`](../assets/brand/logo-dark.svg)                                                          | Light-mint gradient variant (`#B8D8CC` → `#92C5B4` → `#638B80`) for dark surfaces                                          |
| [`assets/brand/logo-monochrome-dark.svg`](../assets/brand/logo-monochrome-dark.svg)                                    | Single-color `#171B1A` mark for light monochrome contexts                                                                  |
| [`assets/brand/logo-monochrome-light.svg`](../assets/brand/logo-monochrome-light.svg)                                  | Single-color `#F6F9F8` mark for dark monochrome contexts                                                                   |
| [`assets/brand/wordmark.svg`](../assets/brand/wordmark.svg) / [`wordmark-dark.svg`](../assets/brand/wordmark-dark.svg) | Horizontal logo + `Dewdrop` wordmark lockup for light and dark backgrounds                                                 |
| [`assets/brand/wordmark-stacked.svg`](../assets/brand/wordmark-stacked.svg)                                            | Centered stacked logo + `Dewdrop` wordmark lockup                                                                          |

### Clear Space & Minimum Sizes

- Maintain at least **25% of the mark's width** as clear space on all sides.
- Minimum digital size: **`16 × 16` px** (use `logo-flat.svg` or monochrome variants below `24px`).

### Incorrect Usage

- Do not stretch, skew, or rotate the droplet mark.
- Do not add drop shadows, outer rings, or decorative reflection strokes to the flat or gradient marks.
- Do not fill the negative-space checkmark with an opaque color; keep it as true negative space.
- Do not place the primary dark-forest gradient directly on `#171B1A` without sufficient contrast; use `logo-dark.svg` or `logo-monochrome-light.svg` on dark surfaces.

## Brand Color Palette

Brand colors are distinct from user-selectable application theme presets:

| Role                  | Name         | Hex       |
| --------------------- | ------------ | --------- |
| Primary Gradient Top  | Sage Mist    | `#76A396` |
| Primary Brand         | Primary Sage | `#638B80` |
| Primary Gradient Mid  | Evergreen    | `#467A6B` |
| Primary Gradient Base | Deep Forest  | `#29473F` |
| Dark Surface Accent   | Fresh Mint   | `#92C5B4` |
| Soft Highlight        | Mist Mint    | `#B8D8CC` |
| Light Surface         | Off White    | `#F6F9F8` |
| Dark Surface / Ink    | Charcoal     | `#171B1A` |

## Typography

- **Wordmark & Marketing:** `Inter` SemiBold (`600`), tight tracking (`-0.025em`), with `Segoe UI Variable Display` / `Segoe UI` fallback.
- **Native Windows UI:** `Segoe UI Variable Text`, `Segoe UI`, `system-ui` (no external font CDN requests in the desktop app).
- **Code & Technical Identifiers:** `Cascadia Mono`, `Consolas`, `ui-monospace`.

## Asset & Icon Generation

The Windows setup EXE and uninstaller use `icons/icon.ico` through `bundle.windows.nsis.installerIcon` and `bundle.windows.nsis.uninstallerIcon` in `tauri.conf.json`, with branded `icons/nsis-header.bmp` (`150 × 57`) and `icons/nsis-sidebar.bmp` (`164 × 314`) wizard images. Verify the built setup EXE in File Explorer and via `scripts/verify-windows-branding.py` after changing any icon.

1. Edit [`assets/brand/logo.svg`](../assets/brand/logo.svg) or [`assets/brand/logo-flat.svg`](../assets/brand/logo-flat.svg) as the single vector source of truth.
2. Export a transparent `1024 × 1024` PNG (`assets/brand/logo.png`).
3. Run `pnpm tauri icon assets/brand/logo.png` to regenerate `src-tauri/icons/` PNGs and `.icns`, and pack multi-resolution `src-tauri/icons/icon.ico` (`16, 20, 24, 32, 40, 48, 64, 128, 256`).

## Third-Party Licensing

All Dewdrop brand artwork and SVGs are original works released under the repository's MIT License. The desktop application relies on system-installed fonts (`Segoe UI Variable`, `Segoe UI`) and does not redistribute proprietary font binaries.
