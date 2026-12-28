# Dewdrop Performance Architecture & Baselines

This document summarizes Dewdrop's performance architecture, measured baselines after Phase 38G, known platform limitations, and recommended regression thresholds.

## Architectural Optimizations (Phase 38G)

1. **Startup & Background Efficiency (PR #70)**
   - Lazy-loads `SettingsPanel`, `QuickSettingsPopover`, and Three.js (`three.module`) only when opened or when a 3D shader/preview is active, keeping startup core JavaScript at **480.7 KB** (out of 1.56 MB total JS).
   - Defers non-critical startup work and parallelizes initial Tauri IPC hydration (`Promise.all` for lists, tasks, subtasks, tags, preferences, focus/stopwatch snapshots, time totals, and attachment counts).
   - Skips global-only shortcut status IPCs (`get_global_shortcut_status`, `get_quick_capture_shortcut_status`, `get_click_through_shortcut_status`) on secondary widget windows.

2. **Hidden Window Resource Efficiency (PR #71)**
   - Suspends hidden WebView2 renderers (`TrySuspend` on Windows when windows are hidden to tray) and gates 1-second UI tickers (`useSecondTicker`) on document visibility.

3. **Task Rendering & Search (PR #72)**
   - Bounds initial DOM rendering in `TaskList` to **120 rows** with incremental `Show more` expansion.
   - Memoizes task row lookups and avoids full-list recomputation on unrelated subtask/time updates.
   - Preserves pre-search scroll position using a stable `data-task-id` anchor and relative viewport offset (`anchorOffset`).

4. **Multi-Widget Memory & IPC Efficiency (PR #73)**
   - Scopes secondary widget task hydration to the widget's assigned `listId` via `list_tasks(Some(list_id))` backed by `idx_tasks_list_position`.
   - Hydrates the full task dataset on demand when Search or a Smart View is opened (`ensureAllTasksLoaded()`), deduplicates overlapping hydration calls, and re-scopes secondary widgets back to their active list when Search/Smart View closes.
   - Enforces revision-guarded async state (`refreshRev`, `listSelectSeq`, `getDesiredTaskScopeListId`) so out-of-order IPC responses never leave Search incomplete or overwrite a newer list selection.

## Measured Baselines (Phase 38G.3 Audit)

Measured on Windows 11 Pro (Build 26300), Intel Core i7-12700K, 32 GB RAM, WebView2 `159.0.4402.78`, using the isolated QA binary (`dewdrop-qa.exe` / `app.dewdrop.desktop.qa`).

### Startup Latency (5 Trials, Median)

Measured via Win32 `EnumWindows` / `IsWindowVisible` (`FirstVisibleMs`, first visible native window with a non-empty title). **Window visibility is not equivalent to full WebView2/React hydration or interactive application readiness.**

| Scenario                             | Pre-38G (`0160e1e`) | Optimized (`main`) |
| ------------------------------------ | ------------------- | ------------------ |
| Fresh install (first visible window) | 40 ms               | 38 ms              |
| Returning user, 200 tasks (cold)     | 40 ms               | 36 ms              |
| Returning user, 200 tasks (warm)     | 34 ms               | 33 ms              |

### SQLite Query Latency (Standalone Python `sqlite3`, 25 Runs)

| Dataset                 | `listAllTasks` (Full Scan) | `listScopedTasks` (`idx_tasks_list_position`) | `PRAGMA integrity_check` |
| ----------------------- | -------------------------- | --------------------------------------------- | ------------------------ |
| 1,000 tasks (10 lists)  | 1.54 ms                    | 0.11 ms                                       | `ok` (0 FK violations)   |
| 5,000 tasks (10 lists)  | 8.05 ms                    | 0.63 ms                                       | `ok` (0 FK violations)   |
| 10,000 tasks (10 lists) | 14.08 ms                   | 1.12 ms                                       | `ok` (0 FK violations)   |
| 25,000 tasks (10 lists) | 47.06 ms                   | 4.18 ms                                       | `ok` (0 FK violations)   |

### Multi-Widget Memory Scaling (5 Widgets Across Distinct Lists, 3 Trials)

- **25,000 tasks / 10 lists (5 widgets):** WebView2 Private Working Set reduced from **449.36 MB** to **367.19 MB (-18.3%)**; **estimated** secondary widget JSON payload reduced by **-90.2%** (3,746 KB to 367 KB, computed via standalone Python `json.dumps()` over SQLite rows rather than live Tauri IPC wire capture).

### 60-Minute Stability & Measurement Caveats

- **Observed memory stability vs. leak proof:** Over a 60.14-minute unattended QA run (1,000 tasks, 3 widgets, 2 sticky notes, 58 samples), `dewdrop-qa.exe` recorded 0 crashes and `Wv2PrivWsMB` decreased from 225.19 MB to 52.51 MB (reflecting OS working-set trimming/idle paging), while `TotalCommitMB` remained ~371.8 MB and `TotalHandles` rose from 4,759 to 5,609. This demonstrates observed working-set stability without OOM or crash, **not** proof of the absence of memory leaks.
- **Automated keyboard commands vs. verified outcomes:** The Phase 38G.3 60-minute harness dispatched synthetic `SendKeys` inputs without asserting UI/DB outcomes (`VisibleWindows` rose from 6 to 7 on `SettingsOpenClose` at Cycle 3 and stayed 7). Future runs in the updated harness verify interaction outcomes explicitly.
- **Process termination vs. graceful shutdown:** The Phase 38G.3 60-minute run ended with `Stop-Process -Force` (forced termination), not graceful shutdown. The updated harness attempts graceful shutdown (`CloseMainWindow` / `WM_CLOSE`) first before forced cleanup and checks QA-owned WebView2 child processes by recorded `(ProcessId, CreationDate)`.

### Application & Bundle Sizes

- **QA Executable (`dewdrop-qa.exe`):** 8.28 MB decimal / 7.89 MiB (`main`) vs 8.23 MB decimal / 7.85 MiB (`0160e1e`)
- **v0.4.0 Installers:** 3.00 MB decimal / 2.86 MiB (NSIS `.exe`), 4.03 MB decimal / 3.84 MiB (MSI `.msi`)
- **Frontend `dist/`:** 1.63 MB decimal (1.55 MiB) total: 480.7 kB decimal (469.4 KiB) startup core JS, 1.15 MB decimal (1.09 MiB) deferred chunks including 753.0 kB (`735.3 KiB`) `three.module` and 163.9 kB (`160.1 KiB`) `SettingsPanel`

## Known Platform Limitations

- **Per-Window WebView2 Overhead:** Each visible Tauri window hosts an independent WebView2 renderer process (~30–40 MB private working set per additional visible window). Sharing a single renderer process (`--process-per-site`) is intentionally not used because `TrySuspend()` on a hidden `main` window would freeze visible secondary widgets.
- **Chromium Working Set Retention:** WebView2/V8 does not immediately return freed JS heap pages to the Windows OS after Search closes; full memory reclamation occurs on window close or renderer suspension.
- **Full-List Search:** Global Search (`Ctrl+F`) hydrates all tasks in memory when opened on a secondary widget, then releases non-list tasks when Search closes.

## Recommended Regression Thresholds

- **Startup DOM Row Cap:** `TaskList` initial render must remain bounded to `<= 120` task rows (verified deterministically in `TaskListPerformance.test.tsx`).
- **Secondary Widget Scope:** Secondary widgets must hydrate only `activeWidget.listId` on startup and re-scope on Search/Smart View close (verified in `widgetStoreIsolation.test.ts`).
- **SQLite Query Plan:** `list_tasks(Some(list_id))` must use `idx_tasks_list_position` (`SEARCH tasks USING INDEX idx_tasks_list_position`), never `SCAN tasks`.
- **Bundle Budget:** Startup core JS (`index` + `App` + `useAppStore` + `createLucideIcon`) should remain under 550 KB uncompressed; `three.module` and `SettingsPanel` must remain code-split/lazy-loaded.
