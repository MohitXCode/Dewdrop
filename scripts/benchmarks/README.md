# Dewdrop Isolated QA Benchmark Harness

This directory provides reproducible performance and memory benchmarks targeting the **isolated QA application** (`app.dewdrop.desktop.qa` / `src-tauri/target/qa/dewdrop-qa.exe`).

> **Safety Invariant:** All scripts enforce `app.dewdrop.desktop.qa` and refuse to seed, overwrite, or delete production user data (`app.dewdrop.desktop`).

## Prerequisites

1. Build the isolated QA binary:

   ```powershell
   pnpm.cmd qa:build
   ```

2. Ensure Python 3.10+ is available on `PATH`.

## Running the Benchmark Matrix

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/benchmarks/run_benchmarks.ps1 -Format json
```

To run specific scenarios or export CSV:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/benchmarks/run_benchmarks.ps1 -Scenarios A,C,D,combined -Format csv -OutputPath bench.csv
```

## Running SQLite Query Plan & Latency Checks

After seeding a 5,000-task QA database (`Scenario D`):

```powershell
python scripts/benchmarks/sqlite_bench.py --runs 25
```
