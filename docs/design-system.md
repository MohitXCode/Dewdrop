# Design System

Dewdrop's visual identity is built for calm, distraction-free utility on a desktop: compact proportions, muted sage and neutral tones, native translucent surfaces, and quiet micro-interactions.

## Design Principles

1. **Compact utility footprint:** Defaults to `320 x 420` (`280 x 340` minimum) with `10px` outer radius (aligned with Windows 11 DWM rounded corners), `16px` internal padding, and `6px` spacing between task rows.
2. **Legibility over varied wallpapers:** High-contrast primary and secondary text paired with native Windows Acrylic/Blur backdrop effects and CSS `backdrop-filter` fallback.
3. **Centralized tokens:** Colors, typography, spacing, radii, shadows, opacity, and animation durations live in [src/styles/tokens.css](../src/styles/tokens.css).
4. **Accessible by default:** Keyboard navigation (`Tab`, `Enter`, `Escape`, `Ctrl+N`, `Ctrl+,`, `Alt+ArrowUp`/`Alt+ArrowDown`), clear focus rings, `prefers-reduced-motion`, and `prefers-contrast`.

## Semantic Color Tokens

| Token                  | Light Mode                  | Dark Mode                    | Purpose                                 |
| ---------------------- | --------------------------- | ---------------------------- | --------------------------------------- |
| `--surface-canvas-rgb` | `251, 252, 253`             | `18, 20, 24`                 | Translucent widget shell base           |
| `--surface-elevated`   | `rgba(255, 255, 255, 0.62)` | `rgba(34, 37, 43, 0.66)`     | Task composer and settings cards        |
| `--surface-hover`      | `rgba(32, 33, 36, 0.045)`   | `rgba(244, 245, 246, 0.075)` | Row and button hover surfaces           |
| `--border-subtle`      | `rgba(32, 33, 36, 0.08)`    | `rgba(244, 245, 246, 0.10)`  | Translucent outer hairline and dividers |
| `--border-strong`      | `rgba(32, 33, 36, 0.20)`    | `rgba(244, 245, 246, 0.28)`  | Checkbox rings and scrollbar thumb      |
| `--text-primary`       | `#202124`                   | `#f4f5f6`                    | Task titles, headings, settings labels  |
| `--text-secondary`     | `#5c6066`                   | `#b4b9c2`                    | Secondary labels and counts             |
| `--text-muted`         | `#74777d`                   | `#9aa0aa`                    | Placeholders, subtle icons, captions    |
| `--text-completed`     | `#787d84`                   | `#9399a4`                    | Completed task text with strikethrough  |
| `--priority-low`       | `#4b7f9e`                   | `#8dbdd9`                    | Low priority indicator                  |
| `--priority-medium`    | `#9a7b4f`                   | `#d6b484`                    | Medium priority indicator               |
| `--priority-high`      | `#c2594e`                   | `#e88a80`                    | High priority & overdue indicator       |
| `--danger-text`        | `#b42318`                   | `#f97066`                    | Delete hover and error alerts           |

### Accent Presets (`data-accent`)

| Preset           | Light (`--accent-primary`) | Dark (`--accent-primary`) |
| ---------------- | -------------------------- | ------------------------- |
| `sage` (default) | `#638b80`                  | `#92c5b4`                 |
| `sky`            | `#4b7f9e`                  | `#8dbdd9`                 |
| `sand`           | `#8c704b`                  | `#d4b489`                 |
| `slate`          | `#596370`                  | `#a6b0bd`                 |

### Theme Presets (`data-preset`)

Dewdrop provides eight curated theme presets (`dewdrop`, `midnight`, `lavender`, `ocean`, `forest`, `rose`, `sand`, `graphite`) supporting Light, Dark, and System modes, plus a custom `#RRGGBB` accent color picker (`deriveCustomAccentTokens`) that clamps extreme luminance and derives accessible `--accent-contrast` foregrounds.

In addition, **Custom Widget Backgrounds** (`docs/custom-backgrounds.md`) adds 12 curated background themes (`Morning Dew` through `Cloud Glass`) plus Solid, 2/3-stop Linear/Radial Gradient, Glass, and **Image Studio** (local PNG/JPG/JPEG/WebP with drag-to-reposition, zoom, adjustments, tint, and Auto Readability) surfaces rendered via `BackgroundLayer` with separated background, readability overlay, and foreground layers so text and icons remain crisp.

### Background Materials, Radii, Typography & Density

- **Materials (`data-material`):** `frosted` (native Windows Acrylic/Blur + CSS `backdrop-filter`), `translucent` (translucent surface without heavy blur), and `solid` (opaque surface).
- **Corner Radius (`data-radius`):** `sharp` (`8px`), `rounded` (`14px`), `pill` (`22px`).
- **Typography (`data-font`, `data-font-size`):** `system`, `segoeUi`, `segoeUiVariable`, `inter`, `mono` across `small` (`12.5px`), `default` (`13.5px`), `large` (`15px`), and `extraLarge` (`16.5px`).
- **Density (`data-density`):** `compact` (`3px` row padding/gap), `comfortable` (`6px`), and `spacious` (`9px` / `10px`).

## Typography, Spacing, and Radii

- **Font stack:** `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif`
- **Scale:** `14px` header title, `13.5px` task composer and task rows (`1.45` line height), `12.5px` settings controls, `11px`–`12px` section headers, counts, and toast actions.
- **Tokens:** `--widget-padding: 16px`, `--task-gap: 6px`, `--radius-widget: 10px`, `--radius-md: 10px`, `--radius-sm: 7px`.

## Transparency and Native Backdrop

- On Windows, `src-tauri/src/lib.rs` applies `EffectsBuilder` with `[Effect::Acrylic, Effect::Blur]` in `EffectState::Active` and falls back gracefully if unsupported.
- The CSS shell renders `rgba(var(--surface-canvas-rgb), var(--dewdrop-opacity))` paired with `backdrop-filter: blur(22px) saturate(135%)`. Users adjust `--dewdrop-opacity` between `0.45` and `1.0`.

## Motion and Accessibility

- **Timing tokens:** `--motion-hover: 120ms`, `--motion-standard: 180ms`, `--motion-panel: 220ms`, `--motion-ease: cubic-bezier(0.22, 1, 0.36, 1)`.
- **Animations:** CSS-only transitions for checkbox completion, row insertion (`dewdrop-task-in`), panel switches (`dewdrop-panel-in`), theme updates, and drag targets—no continuous background loops.
- **Accessibility media queries:** `@media (prefers-reduced-motion: reduce)` clamps all animation and transition durations; `@media (prefers-contrast: more)` raises border opacity; `@media (forced-colors: active)` maps surfaces, text, borders, disabled states, and focus rings to Windows system colors (`Canvas`, `CanvasText`, `ButtonText`, `GrayText`, `Highlight`, `HighlightText`) while suppressing custom image/gradient layers. See [docs/accessibility.md](accessibility.md).

## Responsive Layout & Compact Window Conventions

- **Single-Row Header (`TitleBar`):** Uses `flex-nowrap` with `min-w-0 flex-1 truncate` on the active list/Smart View heading (plus full-title `title` tooltip) so `280px` minimum-width widgets keep all header actions on one row without shrinking hit targets.
- **Non-Overlapping Row Actions (`TaskItem`):** Reserves a `shrink-0` flex slot for contextual `[⋯ 🗑]` actions on hover/focus (`group-hover` / `group-focus-within`) so task titles wrap cleanly without overlapping or jumping.
- **Sticky Note Compact Overflow (`@container/note`):** At `220×200`, the note title truncates cleanly with ellipsis, secondary formatting controls (`Underline`, `Strikethrough`, `Numbered list`) collapse into a `More formatting` menu below `250px`, and `Convert to task` resets scroll top with `space-y-1.5` label clearance so focus rings never clip.
- **Compact Settings Strip (`.dewdrop-scroll-x`):** The 10-section Settings `tablist` stays on a single horizontally scrollable row (`flex-nowrap overflow-x-auto`) with `scrollIntoView` on selection.
- **Viewport-Aware Menus:** `TaskContextMenu`, `WindowModeMenu`, and the `TitleBar` list selector clamp to viewport bounds (`max-h-[calc(100vh-16px)]`, `max-w-[calc(100vw-16px)]`), flip above triggers when bottom space is constrained, and scroll focused items into view.
