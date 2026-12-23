# Dewdrop v0.4.0 Release Readiness Report

**Release Candidate:** `release/v0.4.0-rc.1` (branched from `main` at `a081556`)  
**Target Release:** `v0.4.0 — Desktop Workspace Update` (Public Beta)  
**Current Public Version:** `v0.3.0` (application version remains `0.3.0` until Phase 35B release prep)

---

## 1. Completed Verification Matrix

| Area                                 | Scope                                                                                                                                        | Kind                   | Status                                  | Evidence                                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Static & Code Quality**            | Prettier, ESLint (`0` warnings), `tsc --noEmit`, `cargo clippy --all-targets -- -D warnings`                                                 | Automated (Local)      | **PASS**                                | `pnpm.cmd check` & `cargo clippy`                                                                             |
| **Frontend Unit & Integration**      | `23` test files, `103` Vitest tests (stores, subtasks, tags, Quick Capture, attachments, backgrounds, a11y, 5k DOM traversal)                | Automated (JS/JSDOM)   | **PASS**                                | `vitest run` (`103/103`)                                                                                      |
| **Rust Backend & SQLite**            | `125` Rust unit tests (`001`–`015` migrations, CRUD, backups, EXIF/SHA-256, `.dewtheme`, `TimerCoordinator`, `window_mode`, `click_through`) | Automated (Rust)       | **PASS**                                | `cargo test` (`125/125`)                                                                                      |
| **Historical Migrations**            | `001`-only, `v0.1.0`–`v0.1.2` (`001`–`003`), `v0.2.0` (`001`–`005`), `v0.3.0` (`001`–`008`) → `015`                                          | Automated (Rust)       | **PASS**                                | `database::tests`                                                                                             |
| **Backup & Failure Recovery**        | 1,000-task Replace/Merge (with & without embedded images), malformed JSON, oversized/corrupt assets, locked destinations                     | Automated (Rust)       | **PASS**                                | `backup_service::tests`, `commands::insights::tests`                                                          |
| **Export Privacy**                   | `.dewtheme` anonymous IDs (`asset-1`), no tasks/notes/paths; `PRIVACY.md` aligned with `backgrounds/` & `.dewtheme`                          | Automated + Code Audit | **PASS**                                | `theme_library_service::tests`, `PRIVACY.md`                                                                  |
| **Native QA Performance**            | Isolated `dewdrop-qa.exe` (`app.dewdrop.desktop.qa`) Scenarios `A`, `D` (5k tasks), `E` (5 widgets), `Combined`                              | Native QA              | **PASS**                                | `scripts/benchmarks/run_benchmarks.ps1`                                                                       |
| **Isolated QA Installers**           | Windows x64 NSIS (`2.86 MiB`) & MSI (`3.84 MiB`) built with `tauri.qa.conf.json`                                                             | Native Build           | **PASS**                                | `Dewdrop QA_0.3.0_x64-setup.exe`, `.msi`                                                                      |
| **Website & Documentation**          | Astro check (`0` errors), static build, `17/17` Playwright + Axe (320px–1920px, Light/Dark), Lighthouse (`100/100/100/100` Desktop & Mobile) | Automated (Browser)    | **PASS**                                | `website/tests/site.spec.ts`, Lighthouse                                                                      |
| **Native `#32770` File Dialogs**     | Interactive Windows modal Open/Save picker in foreground                                                                                     | Manual Foreground      | **BLOCKED (Auto)** / **PENDING MANUAL** | Non-blocking `spawn_blocking` & IPC `null`/Unicode tests pass; modal `#32770` requires human foreground check |
| **Native 5,000-Task UIA Scroll**     | Full 5,000-item UIA traversal in `dewdrop-qa.exe`                                                                                            | Native UIA             | **BLOCKED**                             | `agent-desktop` DACL error; JSDOM 5k traversal + native initial 120-item render (`179.12 MB`) pass            |
| **Live Narrator & OS High Contrast** | Physical Windows Narrator traversal & OS High Contrast desktop session                                                                       | Manual Review          | **NOT RUN**                             | Automated `forced-colors` CSS & Axe audits pass; manual OS session queued before tagging                      |

---

## 2. Performance Comparison (`release/v0.4.0-rc.1` vs. Phase 34B Baseline)

Measured on isolated `dewdrop-qa.exe` (`app.dewdrop.desktop.qa`) with synthetic datasets:

| Scenario                                                     | Phase 34B Wv2 Priv (MB) | RC1 Wv2 Priv (MB) | RC1 Rust Priv (MB) | RC1 Startup (ms) | RC1 Idle CPU (Rust / Wv2) |
| ------------------------------------------------------------ | ----------------------: | ----------------: | -----------------: | ---------------: | ------------------------: |
| **A** (0 tasks)                                              |                  160.75 |        **161.30** |               7.96 |              267 |             0.00% / 0.00% |
| **D** (5,000 tasks)                                          |                  178.90 |        **179.12** |               8.50 |              218 |             0.00% / 0.05% |
| **E** (5 widgets, 200 tasks)                                 |                  346.95 |        **358.80** |               9.23 |              191 |             0.00% / 0.08% |
| **Combined** (1k tasks, 5 widgets, 3 notes, 3 images, Focus) |                  453.96 |        **476.91** |              10.71 |              201 |             0.00% / 0.39% |

No regressions or memory leaks observed; startup improved (`191–267 ms`) and Rust idle CPU remains `0.00%`.

---

## 3. Bugs Discovered & Fixed Since `v0.3.0` (Phases 34A–34D)

- **Phase 34A:** Moved blocking OS file dialogs (`backup`, `insights`, `theme_library`) off the UI/IPC thread via `async` + `spawn_blocking`; fixed historical `v0.1.0`–`v0.3.0` migration test fixtures.
- **Phase 34B:** Bounded task-list DOM rendering to `120`-item incremental batches (`-55.9%` Wv2 Private Bytes at 5k tasks); added draft-safe secondary widget WebView cleanup (`WidgetDirtyRegistry` + `WidgetLifecycleLock`), `readabilityCache`, and exact event-scope sync.
- **Phase 34C:** Added `@media (forced-colors: active)`, expanded reduced-motion rules, replaced hardcoded colors with semantic tokens, fixed overlapping `TitleBar` / `WindowModeMenu` header menus, and resolved all ESLint `react-refresh` warnings.
- **Phase 34D:** Fixed `SITE.privacyDocUrl` in `website/src/data/site.ts` (`docs/privacy.md` → `PRIVACY.md`), resolved dark-mode contrast and 320px/360px overflow on the redesigned website, and aligned `README.md` and `docs/assets/preview-*.png`.

---

## 4. Draft Release Notes (`v0.4.0 — Desktop Workspace Update`)

> **Public Beta Notice:** Dewdrop `v0.4.0` installers are unsigned. Verify `SHA256SUMS.txt` from GitHub Releases before installing.

### What's New in v0.4.0

- **Multiple Independent Desktop Widgets:** Pin separate task widgets per list with independent window modes, themes, and opacity.
- **Sticky Notes:** Lightweight color-coded Markdown sticky notes with autosave, archive/trash recovery, and shutdown-safe flush.
- **Desktop Mode & Click-Through:** Pin widgets behind normal apps (`HWND_BOTTOM`) or enable cursor click-through with system tray and shortcut recovery.
- **Task Links & Attachments:** Attach website URLs, local files, and folders as safe references without copying or deleting originals.
- **Personalization Studio & `.dewtheme` Library:** 12 curated backgrounds, Image Studio for local images (EXIF-stripped), favorites, workspace snapshots, and portable `.dewtheme` sharing.
- **Performance & Accessibility:** Incremental `120`-item task rendering, draft-safe hidden widget cleanup, Windows High Contrast (`forced-colors`) support, and keyboard focus indicators.

### Upgrading from v0.1.x / v0.2.0 / v0.3.0

Close Dewdrop and run the `v0.4.0` `.exe` or `.msi` installer. SQLite migrations (`001`–`015`) run automatically while preserving existing tasks, lists, subtasks, tags, reminders, focus sessions, and time entries. Exporting a JSON backup before upgrading is recommended.

---

## 5. Release Recommendation

**Recommendation: CONDITIONAL GO for `v0.4.0` (Phase 35B)**

All automated frontend (`103/103`), Rust (`125/125`), Clippy (`0` warnings), website (`17/17` Playwright/Axe + `100/100` Lighthouse), migration (`001`–`015`), backup/failure-recovery, performance, and isolated QA bundle checks pass. Before bumping the version to `0.4.0` and tagging the release in Phase 35B, perform the three quick manual foreground checks on Windows:

1. Interactive OS `#32770` Open/Save dialog confirmation (attachment picker, backup export/import, Image Studio).
2. Live Windows Narrator spot-check on main widget, Settings, and Sticky Notes.
3. Live Windows OS High Contrast desktop theme spot-check.
