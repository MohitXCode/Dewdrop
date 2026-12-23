# Dewdrop Accessibility Guide

Dewdrop is designed to be keyboard-operable, readable across light, dark, and custom surfaces, and compatible with Windows accessibility preferences.

## Keyboard Navigation

- **Global & Widget Shortcuts:**
  - `Ctrl+N` / `Cmd+N`: Focus the task composer.
  - `Tab` / `Shift+Tab`: Navigate between header controls, task composer, task rows, and footer actions with visible `.dewdrop-focus` (`2px solid var(--accent-primary)`) focus rings.
  - `Escape`: Dismisses the topmost active dropdown, context menu, dialog, or Quick Capture window without losing unsaved drafts.
  - `Enter` / `Space`: Activates buttons, toggles checkboxes/switches, and submits task edits.

## Windows High Contrast (`forced-colors: active`)

- `src/styles/tokens.css` and `src/styles/global.css` implement `@media (forced-colors: active)` overrides mapping surfaces, text, borders, disabled states, and focus rings to standard system colors (`Canvas`, `CanvasText`, `ButtonText`, `GrayText`, `Highlight`, `HighlightText`).
- Custom image backgrounds, gradients, and translucent overlays are suppressed under `forced-colors: active` so task text and controls remain unobstructed.

## Reduced Motion (`prefers-reduced-motion: reduce`)

- Both `@media (prefers-reduced-motion: reduce)` and the in-app **Reduced Motion** preference (`data-motion="reduced"`) disable keyframe animations and clamp transition durations so motion-sensitive users experience immediate state changes.

## Known Manual Verification Boundaries

- Automated Vitest + React Testing Library tests verify ARIA attributes, focus rings, Escape dismissal, WCAG AA theme contrast (`CURATED_BACKGROUND_PRESETS`), and CSS media-query rules.
- Full Windows Narrator screen-reader traversal and native Windows High Contrast theme switching on a live desktop session remain manual release-prep verification items tracked in [docs/qa/v0.4.0-release-checklist.md](qa/v0.4.0-release-checklist.md).
