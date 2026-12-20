# Design System

Dewdrop's visual identity is built around morning clarity: calm slate neutrals, soft sky-blue accents, subtle translucent surfaces, and zero visual noise.

## Design Principles

1. **Calm density:** Generous breathing room inside a compact widget footprint (`380 x 540` default, `320 x 380` minimum).
2. **Legibility first:** High text contrast against translucent backgrounds in both light and dark modes.
3. **Tokenized styling:** All colors, radii, shadows, and motion timings are defined in `src/styles/tokens.css`.
4. **Native respect:** Honors OS color scheme, `prefers-reduced-motion`, and `prefers-contrast`.

## Semantic Color Tokens

| Token                  | Light Mode                  | Dark Mode                   | Purpose                                      |
| ---------------------- | --------------------------- | --------------------------- | -------------------------------------------- |
| `--surface-canvas-rgb` | `248, 250, 252`             | `15, 23, 42`                | Translucent widget shell base                |
| `--surface-elevated`   | `rgba(255, 255, 255, 0.72)` | `rgba(30, 41, 59, 0.72)`    | Task composer and preference cards           |
| `--surface-hover`      | `rgba(15, 23, 42, 0.045)`   | `rgba(248, 250, 252, 0.06)` | Interactive hover background                 |
| `--border-subtle`      | `rgba(15, 23, 42, 0.09)`    | `rgba(248, 250, 252, 0.10)` | Card borders and dividers                    |
| `--border-strong`      | `rgba(15, 23, 42, 0.18)`    | `rgba(248, 250, 252, 0.22)` | Checkbox outlines and scrollbars             |
| `--text-primary`       | `#0f172a`                   | `#f1f5f9`                   | Task titles and headings                     |
| `--text-secondary`     | `#475569`                   | `#cbd5e1`                   | Labels and secondary controls                |
| `--text-muted`         | `#64748b`                   | `#94a3b8`                   | Placeholders, counts, hints                  |
| `--accent-primary`     | `#0284c7`                   | `#38bdf8`                   | Primary buttons, focus rings, active toggles |
| `--danger-text`        | `#b91c1c`                   | `#fca5a5`                   | Error alerts and destructive hover states    |

## Typography

- **Font stack:** `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif`
- **Scale:** Compact widget hierarchy (`14px` / `0.875rem` for task titles and headings, `12px` / `0.75rem` for settings labels and alerts, `11px` for badges and keyboard hints).

## Spacing, Radii, and Shadows

- **Shell radius (`--radius-widget`):** `18px`
- **Card / row radius (`--radius-md`):** `10px`
- **Button radius (`--radius-sm`):** `7px`
- **Shadow (`--shadow-widget`):** Soft ambient elevation paired with a `1px` subtle hairline border to keep edges crisp on any wallpaper.

## Transparency and Frosted Glass

- The widget shell sets `background-color: rgba(var(--surface-canvas-rgb), var(--dewdrop-opacity))` paired with `backdrop-filter: blur(18px) saturate(140%)`.
- Users can adjust `--dewdrop-opacity` between `0.45` and `1.0` in Settings.

## Iconography and Component States

- Icons come exclusively from `lucide-react` (`14px`–`20px` stroke icons) with `aria-hidden="true"` inside labeled controls.
- Every interactive control uses `.dewdrop-focus` for visible `2px` `--accent-primary` focus outlines on keyboard navigation.
- Task row action buttons reveal on hover and on `:focus-within` so keyboard users have full access to reorder, edit, and delete controls.

## Motion, Reduced Motion, and High Contrast

- Transitions use `--motion-fast` (`140ms`) and `--motion-ease` (`cubic-bezier(0.2, 0.8, 0.2, 1)`).
- `@media (prefers-reduced-motion: reduce)` sets `--motion-fast` to `0ms`.
- `@media (prefers-contrast: more)` strengthens `--border-subtle` and `--border-strong` opacity for clearer boundaries.
