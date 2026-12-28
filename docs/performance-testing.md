# Performance Testing & Profiling Guide

This guide explains how contributors can reproduce Dewdrop's performance benchmarks, run deterministic regression checks, and profile the application safely without touching production user data.

> **Safety Invariant:** Always run desktop benchmarks against the isolated QA profile (`app.dewdrop.desktop.qa` / `pnpm qa:build`) or Dev profile (`app.dewdrop.desktop.dev`). Never run automated benchmarks or seeders against `app.dewdrop.desktop`.

## 1. Automated Deterministic Regression Checks

Run the standard test suite to verify structural performance invariants (DOM row bounds, lazy loading, async scope isolation, and scroll-anchor restoration):

```powershell
pnpm.cmd test -- src/features/tasks/TaskListPerformance.test.tsx src/features/widgets/widgetStoreIsolation.test.ts src/features/settings/LazySettings.test.tsx
```

These tests do **not** rely on fragile wall-clock timing assertions that flake on shared CI runners; instead, they verify:

- Initial `TaskList` render is bounded to 120 rows (`TaskListPerformance.test.tsx`).
- Scroll position is restored via stable `data-task-id` anchor on Search close (`TaskListPerformance.test.tsx`).
- `SettingsPanel` is deferred until opened (`LazySettings.test.tsx`).
- Secondary widgets scope tasks to their assigned list, deduplicate `ensureAllTasksLoaded()`, and handle async races (`widgetStoreIsolation.test.ts`).

## 2. Isolated Native QA Benchmarks

1. Build the isolated QA binary:

   ```powershell
   pnpm.cmd qa:build
   ```

2. Run the native process/memory benchmark matrix (handles, threads, Rust & WebView2 private working set, CPU %, and startup time):

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/benchmarks/run_benchmarks.ps1 -Format json
   ```

3. Run the standalone SQLite query-plan and latency benchmark against a seeded 5,000-task QA database:

   ```powershell
   python scripts/benchmarks/sqlite_bench.py --runs 25
   ```

See [scripts/benchmarks/README.md](../scripts/benchmarks/README.md) for additional scenario flags.

## 3. Profiling Instructions for Contributors

- **Frontend (React / Vite):**
  - Run `pnpm.cmd dev` and open Chrome/Edge DevTools **Performance** and **Memory** tabs on `http://localhost:1420`.
  - Inspect bundle chunk sizes with `pnpm.cmd build` and check `dist/assets/` to ensure heavy modules (`three.module`, `SettingsPanel`) remain code-split.
- **Backend (Rust / SQLite):**
  - Use `EXPLAIN QUERY PLAN` in SQLite to verify new queries hit existing indexes (see `src-tauri/migrations/`).
  - Run `cargo test --manifest-path src-tauri/Cargo.toml` to execute Rust service benchmarks (`benchmarks_500_tasks_with_time_entries`, `benchmarks_1000_tasks_10000_entries_5000_focus_across_one_year`).
- **Windows Native / WebView2:**
  - Use Windows Performance Recorder (WPR) / Windows Performance Analyzer (WPA) or `Win32_PerfRawData_PerfProc_Process` (`WorkingSetPrivate`) targeting `dewdrop-qa.exe` and its child `msedgewebview2.exe` process tree.
