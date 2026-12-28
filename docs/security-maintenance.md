# Dewdrop Security Maintenance & Release Hygiene

This document defines Dewdrop's dependency maintenance workflow, release hygiene controls, and Phase 38H.1 baseline audit results.

## Dependency Audit Cadence

Run the following checks before releases and when triaging Dependabot alerts:

```powershell
# Frontend & website npm dependencies
pnpm.cmd audit
pnpm.cmd audit --prod
pnpm.cmd --dir website audit

# Rust dependencies (requires cargo-audit)
cargo audit --file src-tauri/Cargo.lock
```

Dependabot (`.github/dependabot.yml`) monitors root npm, `/website` npm, `/src-tauri` Cargo (weekly), and GitHub Actions (monthly).

## Phase 38H.1 Dependency Baseline

| Surface                          | Tool                               | Result                                | Notes                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------- | ---------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root Frontend (`package.json`)   | `pnpm audit` / `pnpm audit --prod` | **0 vulnerabilities**                 | Clean                                                                                                                                                                                                                                                                                                                                                |
| Website (`website/package.json`) | `pnpm --dir website audit`         | **6 advisories** (2 high, 4 moderate) | All 6 are transitive `domutils` (`<=4.0.2`, patched `>=4.1.0`) via `astro -> svgo -> css-select -> domutils`. Matches 6 open GitHub Dependabot alerts (#4–#9).                                                                                                                                                                                       |
| Rust (`src-tauri/Cargo.lock`)    | `cargo audit` (485 crates)         | **2 advisories + 5 warnings**         | Both advisories are `zbus` 5.19.0 / 6.8.0 (`RUSTSEC-2026-0724`, medium) — Linux-only D-Bus transitive crates **not compiled on Windows** (`cargo tree --target x86_64-pc-windows-msvc` empty). Warnings: `chrono 0.4.46` (direct, unmaintained), `zbus_names`/`zvariant`/`zvariant_derive` (Linux-only unmaintained), `field-offset 0.3.7` (yanked). |
| Rust Policy (`cargo-deny`)       | `cargo deny`                       | Not configured                        | No `deny.toml` present.                                                                                                                                                                                                                                                                                                                              |

## Repository & Release Hygiene Controls

- **Branch Protection:** `main` is protected by GitHub ruleset `Protect main` (ID `30091539`). Direct pushes, force-pushes, and deletions are blocked; required status checks (`Frontend Checks & Build`, `Rust Checks & Tests (Windows)`, `Build Windows Desktop Bundle`) must pass on PRs.
- **GitHub Actions Permissions:**
  - `ci.yml` and `build.yml` scope `permissions: contents: read`.
  - `release.yml` scopes `permissions: contents: write` and runs only on `v*.*.*` tags or `workflow_dispatch` (default `dry_run: true`), creating **draft** releases for manual maintainer review.
- **Artifact Integrity:** `release.yml` generates and independently verifies SHA-256 `checksums.txt` for both `.exe` (NSIS) and `.msi` installers.
- **Code Signing Status:** Windows Authenticode signing is **not yet enabled** (`v0.4.0` pre-release installers are unsigned). See [Release Process](./release-process.md#code-signing) for future signing setup using protected release environment secrets.
- **Vulnerability Disclosure:** [SECURITY.md](../SECURITY.md) directs reporters to private GitHub Security Advisories rather than public issues.
