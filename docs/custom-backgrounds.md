# Custom Widget Backgrounds (Phase 33A & 33B)

Dewdrop supports customizable widget and Sticky Note backgrounds under **Settings → Appearance → Background**, using an adaptive personalization interface with a compact live preview, 12 curated themes, and the dedicated **Image Studio**.

## Background Types

- **Default:** Preserves Dewdrop's standard Light, Dark, or System surface.
- **Solid:** Custom `#RRGGBB` color picker, validated HEX input, 8 curated swatches, and background-only opacity (`25%–100%`).
- **Gradient:** Linear (`0°–360°`) or radial gradients with 2 or 3 color stops, stop reversal, and background-only opacity (`25%–100%`).
- **Glass:** Translucent tinted surface with adjustable surface opacity (`25%–96%`), internal CSS `backdrop-filter` blur (`0–24px`), and a readability overlay (`0%–65%`).
- **Image:** Local **PNG, JPG, JPEG, or WebP** backgrounds imported through an async native file picker into Dewdrop's managed `backgrounds/` store and edited in the **Image Studio** (`Framing`, `Adjustments`, and `Readability` tabs). Sticky Notes also support choosing, replacing, and resetting image backgrounds from the Note Appearance popover.

> **Note:** Glass mode uses translucent CSS surfaces and internal CSS `backdrop-filter` blur—not undocumented Windows desktop composition hacks.

## Image Studio & Managed Storage (Phase 33B)

- **Validation & Normalization:** Rust validates magic bytes, enforces `15 MB` file / `12,000 px` dimension / `128 MB` decoded-pixel limits, normalizes EXIF orientation (`1–8`), downscales oversized images (`> 1920 px` max edge via Lanczos3), re-encodes clean WebP/PNG copies (stripping EXIF/GPS metadata), and never modifies or deletes original user files.
- **Deduplication & Storage Manager:** Identical images are deduplicated by SHA-256 hash. **Background Images Storage** displays `72px` thumbnails, dimensions, file sizes, active reference counts, **Remove unused** cleanup, and individual deletion (refusing deletion while referenced or in an active draft in any window). A shared `BackgroundDraftRegistry` tracks per-window active/uncommitted drafts so cancelling, replacing, or closing Settings/windows automatically cleans up uncommitted newly imported images without ever deleting deduplicated or cross-window-previewed assets.
- **Framing & Adjustments:** Interactive drag-to-reposition preview with keyboard nudge arrows, `Center`, `Reset framing`, `Cover` / `Contain` / `Stretch` / `Tile` fit modes, `Zoom` (`100%–250%`), `Brightness`, `Contrast`, `Saturation`, `Background blur` (`0–24px`), `Image opacity`, and optional color tint on an elevated theme-aware controls surface.
- **Auto Readability:** Samples a representative rendered widget frame locally via an offscreen `<canvas>` (accounting for widget aspect ratio, fit mode, zoom/position, brightness, contrast, saturation, tint, opacity, blur, and underlying surface color) to choose high-contrast light/dark foreground text polarity, recommend a readability scrim (`0%–70%`), and surface an estimated minimum contrast warning when needed.
- **Missing-Asset Recovery:** If a managed image file is missing on disk, Dewdrop falls back to the Default surface cleanly without crashing and offers **Choose / Replace** or **Reset**.

## 12 Curated Themes

`Morning Dew`, `Forest Mist`, `Midnight Sky`, `Lavender Bloom`, `Ocean Breeze`, `Rose Quartz`, `Warm Sand`, `Arctic Frost`, `Matcha`, `Sunset Glow`, `Graphite`, and `Cloud Glass`.

All 12 presets are verified with WCAG AA (`>= 4.5:1`) primary text contrast against their effective background surfaces.

## Layered Rendering & Draft Safety

- `BackgroundLayer` renders separate `pointer-events-none` background and readability overlay layers behind a `z-10` foreground layer so text, icons, and controls never inherit background opacity.
- Draft changes preview live in Settings and on the active widget without writing to SQLite until **Apply** is clicked. **Cancel** or closing Settings restores the committed appearance.
- **Apply to all** requires explicit confirmation and updates the global default while clearing per-widget overrides so all widgets stay synchronized.
- Changing backgrounds never alters window position, visibility, Desktop Mode, or Click-through state.

## Persistence & Backups (`014_widget_backgrounds.sql`)

Versioned `BackgroundConfig` (`version: 1`) is stored in `preferences` (global default), `desktop_widgets.background_config_json`, and `sticky_notes.background_config_json`, and round-trips through JSON backups with safe fallback to `Default` if missing or invalid.
