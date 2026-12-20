# Configuration

Dewdrop stores preferences locally in SQLite and requires no manual configuration files or environment variables.

## User Preferences

| Setting                       | Options / Range             | Default           | Persistence                                         |
| ----------------------------- | --------------------------- | ----------------- | --------------------------------------------------- |
| `theme`                       | `system`, `light`, `dark`   | `system`          | Saved in `dewdrop.db` (`preferences` table)         |
| `opacity`                     | `0.45` to `1.00` (45%–100%) | `0.92`            | Clamped in Rust and applied via `--dewdrop-opacity` |
| `alwaysOnTop`                 | `true` / `false`            | `false`           | Applied immediately to the main window              |
| `windowX`, `windowY`          | Screen coordinates (pixels) | Centered (`null`) | Updated automatically when the window moves         |
| `windowWidth`, `windowHeight` | Min `320 x 380` (pixels)    | `380 x 540`       | Updated automatically when the window resizes       |

## Environment Variables

Dewdrop does not use `.env` files at runtime. The Vite dev server honors `TAURI_DEV_HOST` when set by the Tauri CLI for local development binding.
