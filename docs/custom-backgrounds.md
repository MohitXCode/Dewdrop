# Custom Widget Backgrounds (Phase 33A)

Dewdrop supports customizable widget and Sticky Note backgrounds under **Settings → Appearance → Background**, using an adaptive personalization interface with a compact live preview and 12 curated themes.

## Background Types

- **Default:** Preserves Dewdrop's standard Light, Dark, or System surface.
- **Solid:** Custom `#RRGGBB` color picker, validated HEX input, 8 curated swatches, and background-only opacity (`25%–100%`).
- **Gradient:** Linear (`0°–360°`) or radial gradients with 2 or 3 color stops, stop reversal, and background-only opacity (`25%–100%`).
- **Glass:** Translucent tinted surface with adjustable surface opacity (`25%–96%`), internal CSS `backdrop-filter` blur (`0–24px`), and a readability overlay (`0%–65%`).

> **Note:** Glass mode uses translucent CSS surfaces and internal CSS `backdrop-filter` blur—not undocumented Windows desktop composition hacks.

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
