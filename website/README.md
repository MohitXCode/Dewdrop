# Dewdrop Website

Official static product website for [Dewdrop](https://github.com/MohitXCode/Dewdrop), built with [Astro](https://astro.build/).

## Local Development

From the repository root:

```bash
pnpm --dir website install
pnpm --dir website dev
```

Before starting `dev` or `build`, `scripts/sync-assets.mjs` copies the canonical brand artwork and product screenshots from `../assets/brand/`, `../public/favicon.svg`, and `../docs/assets/` into `website/public/brand/`.

## Verification

```bash
pnpm --dir website check
pnpm --dir website build
pnpm --dir website test:e2e
pnpm --dir website preview
```

## Deployment

Configured for GitHub Pages under `/Dewdrop/` (`https://mohitxcode.github.io/Dewdrop/`). The workflow in `.github/workflows/pages.yml` is triggered manually via `workflow_dispatch`.
