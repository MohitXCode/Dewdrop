# Dewdrop Website

Official static product website for [Dewdrop](https://github.com/MohitXCode/Dewdrop), built with [Astro](https://astro.build/).

## Local Development

From the repository root:

```bash
pnpm --dir website install
pnpm --dir website dev
```

The asset sync step copies icons and link preview metadata. Live widgets use HTML, CSS and inline SVG. The optional Three.js mark loads separately. Use `?d3review=1` and `window.d3Motion.renderAt(2.5)` to inspect the eight-second loops, or `?nowebgl=1` for the vector mark.

## Verification

```bash
pnpm --dir website check
pnpm --dir website build
pnpm --dir website test:e2e
pnpm --dir website preview
```

## Deployment

Configured for GitHub Pages under `/Dewdrop/` (`https://mohitxcode.github.io/Dewdrop/`). The workflow in `.github/workflows/pages.yml` is triggered manually via `workflow_dispatch`.
