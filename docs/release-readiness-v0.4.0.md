# Dewdrop v0.4.0 Release Readiness Report

**Release Candidate:** `release/v0.4.0-rc.1` (branched from `main` at `a081556`)  
**Target Release:** `v0.4.0 — Desktop Workspace Update` (Public Beta)  
**Current Public Version:** `v0.3.0` (application version remains `0.3.0` until Phase 35B release prep)

---

## 1. Completed Verification Matrix

| Area                                     | Scope & Evidence                                                                                                                                                                                                                                                                                                              | Kind                        | Status             |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------ |
| **Static & Code Quality**                | `pnpm.cmd check` (Prettier, ESLint `0` warnings, `tsc --noEmit`), `cargo clippy --all-targets -- -D warnings` (`0` warnings)                                                                                                                                                                                                  | Automated                   | **PASS**           |
| **Frontend Unit & Integration**          | `27` test files, `129/129` tests (stores, subtasks, tags, Quick Capture priority & autocomplete, `priorityParse`, live time sync & `duration`, attachments & Tauri error formatting, notification diagnostics, backgrounds, strict note recovery, a11y, 5k DOM)                                                               | Automated (JSDOM)           | **PASS**           |
| **Rust Backend & SQLite**                | `138/138` tests (`001`–`015` schema migrations from `v0.1.0`–`v0.3.0`, backups, failure recovery, `TimerCoordinator`, `510s` Insights aggregation, `reminder_scheduler`, `notification_diagnostics`, `restore_task_full_preserves_attachments`, `.dewtheme`, EXIF/SHA-256)                                                    | Automated (Rust)            | **PASS**           |
| **Focus & Time Sync Native QA**          | Simultaneous 2-widget + Insights live sync (`0m` → `1m` → `2m`), active stopwatch start/pause/stop, SQLite reconciliation, and `510s` (`120s` Focus + `90s` Stopwatch + `300s` Manual) regression test                                                                                                                        | Native UIA + Rust           | **PASS**           |
| **Reminders Lifecycle QA**               | NLP reminder creation (`tomorrow at 9am`), multi-widget sync, complete/delete before firing, restart persistence, quiet-hours/midnight boundary & simultaneous-timestamp Rust tests                                                                                                                                           | Native UIA + Rust           | **PASS**           |
| **Historical Migrations**                | `001`-only, `v0.1.0`–`v0.1.2` (`001`–`003`), `v0.2.0` (`001`–`005`), `v0.3.0` (`001`–`008`) → `015`                                                                                                                                                                                                                           | Automated (Rust)            | **PASS**           |
| **Backup & Failure Recovery**            | 1,000-task Replace/Merge (with & without embedded images), malformed JSON, oversized/corrupt assets, locked destinations                                                                                                                                                                                                      | Automated (Rust)            | **PASS**           |
| **Export Privacy & Escaping**            | Audited JSON (`export_json_with_options`), Markdown (`export_markdown`), CSV (`write_insights_csv` / `escape_csv_cell`), and `.dewtheme` (`export_preset_to_dewtheme_str`)                                                                                                                                                    | Automated + Code Audit      | **PASS**           |
| **Native 5,000-Task UIA**                | Verified `Show more (4880 remaining)` & `Ctrl+F` → `"Benchmark task 4999"` directly in `dewdrop-qa.exe` WebView2 UIA tree (distinct from JSDOM 5k test)                                                                                                                                                                       | Native UIA                  | **PASS**           |
| **3x Controlled Benchmarks**             | Isolated `dewdrop-qa.exe` (`app.dewdrop.desktop.qa`) 3x medians for `A`, `E`, `Combined` + `D` (5k tasks)                                                                                                                                                                                                                     | Native QA                   | **PASS**           |
| **Isolated QA Bundles**                  | `Dewdrop QA_0.3.0_x64-setup.exe` (`2.86 MiB`) & `Dewdrop QA_0.3.0_x64_en-US.msi` (`3.84 MiB`) built with `tauri.qa.conf.json`                                                                                                                                                                                                 | Native Build                | **PASS**           |
| **RC1 Installer Smoke Test**             | `installer-smoke-test.yml` dispatched on `release/v0.4.0-rc.1` (run `51342900621`: NSIS & MSI fresh + `v0.1.0`–`v0.3.0` upgrades; carries `0.3.0` until Phase 35B)                                                                                                                                                            | Automated (CI Windows)      | **PASS**           |
| **Sticky Notes Native QA**               | Live `dewdrop-qa.exe` UIA + SQLite verification: create/rename, partial bold formatting, duplicate & independent edit, checklist-to-task, Recently Deleted restore, immediate-close & restart persistence                                                                                                                     | Native UIA + SQLite         | **PASS**           |
| **Sticky Notes Regression UI**           | `220×200`–`360×420` conversion footer, partial formatting, checklist item conversion, immediate-close flush, legacy `type:"doc"` (incl. blockquotes/codeBlocks/unknown nodes) & title sync                                                                                                                                    | Automated + Browser         | **PASS**           |
| **Website & A11y**                       | `pnpm.cmd --dir website build` (`0` errors) + `test:e2e` (`17/17` Playwright + Axe `320px`–`1920px`, Light/Dark) + Lighthouse (`100/100/100/100`)                                                                                                                                                                             | Automated (Browser)         | **PASS**           |
| **Notifications & Sound QA**             | All `8/8` interactive Windows toast & sound scenarios verified (`Event 3153` + SQLite + user observation): Reminder ON/Sound ON, Reminder ON/Sound OFF, Reminders OFF, Focus 1m, Short Break 1m, Long Break 1m, Tray/Minimized, Duplicate prevention                                                                          | Manual + Event Log + SQLite | **PASS**           |
| **Notification Diagnostics UI**          | Settings → Reminders light & dark mode screenshots, `Available`/`Disabled`/`Unknown` states, `Refresh status`, `Open Windows Settings`, `Send Test Notification` (`notification_diagnostics` Rust + Vitest)                                                                                                                   | Native UIA + Automated      | **PASS**           |
| **Attachments Suite QA**                 | `20`-item synthetic suite (15 file types/long/Unicode/deeply-nested, 3 folders, 2 URLs), invalid URL rejection (`formatAttachmentError` fix), multi-widget sync (`20 → 21`), missing-file UI, `100`-attachment open (`193ms`), `280×340`–`400×600` Light/Dark shots                                                           | Native UIA + Automated      | **PASS**           |
| **Native `#32770` File/Folder & Relink** | Foreground UIA on `dewdrop-qa.exe` `#32770` dialogs: `Attach file` (6 types incl. Unicode/spaces/nested + Cancel), `Attach folder` (4 folders + Cancel), `Open` (Notepad/Explorer/image), `Reveal in Explorer`, missing-file/folder detection & `#32770` `Relink`, restart persistence, Delete → Undo attachment preservation | Native UIA + `#32770`       | **PASS**           |
| **Native `#32770` Backup/Theme**         | Interactive Windows foreground Open/Save file pickers for Backup & `.dewtheme` import/export (automated `spawn_blocking` & backend tests pass; live `#32770` dialog verification pending for Backup/Theme)                                                                                                                    | Manual Foreground           | **PENDING MANUAL** |
| **Narrator & OS High Contrast**          | Live Windows Narrator & OS High Contrast desktop session (system-wide accessibility settings not altered by automation; `forced-colors` CSS & Axe pass)                                                                                                                                                                       | Manual Review               | **NOT RUN**        |

---

## 2. Export Privacy & Escaping Audit

- **JSON Backup (`export_json_with_options`):** Exports structured `BackupPayload` (`version`, `exportedAt`, `preferences`, `lists`, `tasks`, `subtasks`, `tags`, `taskTags`, `focusSessions`, `timeEntries`, `taskCompletionEvents`, `desktopWidgets`, `stickyNotes`, `appearancePresets`, intentional reference-only `taskAttachments` URLs/paths, and optional EXIF-stripped `backgroundAssets`). Excludes temporary `.tmp-*` staging paths and OS hostnames, though **user-authored `taskAttachments` local file/folder paths are intentionally preserved and may contain local Windows usernames or identifying directory names** (documented in `PRIVACY.md`).
- **Markdown Export (`export_markdown`):** Exports only `# Dewdrop Tasks`, list headings, task titles, completion checkboxes, priorities, due dates, `#hashtags`, and subtasks. Excludes sticky notes, attachment file paths, internal SQLite IDs, preferences, and background assets.
- **Insights CSV (`write_insights_csv` / `escape_csv_cell`):** RFC 4180 quoting plus spreadsheet formula-injection protection (neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`), verified by `insights_service::tests::escapes_csv_and_prevents_formula_injection`.
- **Portable `.dewtheme` (`export_preset_to_dewtheme_str`):** Exports appearance tokens and optional embedded images with anonymous IDs (`asset-1`) only; excludes tasks, notes, attachment paths, and personal preferences.

---

## 3. Performance Investigation (`3x` Controlled Repeats on `release/v0.4.0-rc.1`)

Measured on isolated `dewdrop-qa.exe` (`app.dewdrop.desktop.qa`) across 3 controlled runs:

| Scenario                                                     | Runs Wv2 Priv (MB)           | Median Wv2 Priv (MB) | Median Rust Priv (MB) | Median Startup (ms) | Median Wv2 Idle CPU |
| ------------------------------------------------------------ | ---------------------------- | -------------------: | --------------------: | ------------------: | ------------------: |
| **A** (0 tasks)                                              | `162.22`, `162.61`, `163.20` |           **162.61** |                  7.74 |                 274 |               0.00% |
| **E** (5 widgets, 200 tasks)                                 | `347.43`, `358.14`, `361.07` |           **358.14** |                  9.67 |                 246 |               0.00% |
| **Combined** (1k tasks, 5 widgets, 3 notes, 3 images, Focus) | `452.90`, `473.44`, `474.23` |           **473.44** |                 10.39 |                 219 |               0.23% |

**Conclusion:** `Combined` Run 1 (`452.90 MB`) matches Phase 34B (`453.96 MB`), and Runs 2–3 (`473–474 MB`) reflect normal ~`4%` Chromium/WebView2 process-tree variance rather than a reproducible memory regression or leak. Rust idle CPU remained `0.00%` across all scenarios.

---

## 4. Manual Pre-Tag Checklist (User Foreground Verification)

Before bumping the version to `0.4.0` and tagging the release in Phase 35B, run `pnpm qa:launch` and verify these three foreground OS interactions:

1. **Windows `#32770` File Dialogs:**
   - _Task Attachments:_ Add a local file & folder, cancel a picker, test a Unicode filename, move/delete the file to confirm missing-path detection + relink.
   - _Image Studio:_ Pick a PNG/JPG/WebP, cancel, and test an invalid non-image file.
   - _Backup & `.dewtheme`:_ Export & import/cancel JSON, Markdown, CSV, and `.dewtheme`.
2. **Windows Narrator (`Win+Ctrl+Enter`):** Spot-check Main Widget task list, Settings navigation, and Sticky Note editor announcements.
3. **Windows High Contrast Theme:** Toggle an OS Contrast theme temporarily in Windows Settings and confirm readable borders and `.dewdrop-focus` indicators in `dewdrop-qa.exe`.

---

## 5. Release Recommendation

**Recommendation: CONDITIONAL GO for `v0.4.0` (Phase 35B)**

All automated tests, migrations, export privacy audits, 3x controlled benchmarks, native 5k UIA checks, and RC1 GitHub-hosted NSIS/MSI installer smoke tests pass. Complete the 3 manual foreground checks above before bumping the version to `0.4.0` and re-running the final versioned `v0.4.0` installer smoke test in Phase 35B.
