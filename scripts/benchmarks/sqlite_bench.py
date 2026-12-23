#!/usr/bin/env python3
"""SQLite EXPLAIN QUERY PLAN and query latency benchmark for the isolated QA DB."""

import argparse
import os
import sqlite3
import time
from pathlib import Path

QA_IDENTIFIER = "app.dewdrop.desktop.qa"


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark SQLite queries on the isolated QA DB.")
    parser.add_argument("--runs", type=int, default=25, help="Number of timed runs per query")
    args = parser.parse_args()

    db_path = Path(os.environ["APPDATA"]) / QA_IDENTIFIER / "dewdrop.db"
    if QA_IDENTIFIER not in str(db_path) or not db_path.exists():
        raise RuntimeError(f"Isolated QA DB not found: {db_path}")

    conn = sqlite3.connect(str(db_path))
    queries = [
        ("list_tasks_all", "SELECT id, title FROM tasks ORDER BY list_id ASC, position ASC, created_at ASC"),
        ("list_tasks_by_list", "SELECT id, title FROM tasks WHERE list_id = 'default' ORDER BY position ASC, created_at ASC"),
        ("search_like", "SELECT id, title FROM tasks WHERE title LIKE '%Benchmark task 499%'"),
        ("due_reminders", "SELECT id, reminder_at FROM tasks WHERE completed = 0 AND reminder_at IS NOT NULL AND reminder_fired_at IS NULL"),
        ("list_subtasks", "SELECT id, title FROM subtasks ORDER BY task_id ASC, position ASC, created_at ASC"),
    ]

    for name, sql in queries:
        plan = conn.execute(f"EXPLAIN QUERY PLAN {sql}").fetchall()
        samples = []
        for _ in range(args.runs):
            t0 = time.perf_counter()
            conn.execute(sql).fetchall()
            samples.append((time.perf_counter() - t0) * 1000.0)
        samples.sort()
        med = samples[len(samples) // 2]
        p95 = samples[int(len(samples) * 0.95)]
        print(f"{name}: median={med:.3f}ms p95={p95:.3f}ms plan={plan}")

    conn.close()


if __name__ == "__main__":
    main()
