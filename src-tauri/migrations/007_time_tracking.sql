ALTER TABLE tasks ADD COLUMN estimated_duration_ms INTEGER;

CREATE TABLE IF NOT EXISTS time_entries (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    task_title_snapshot TEXT,
    source TEXT NOT NULL CHECK (source IN ('stopwatch', 'manual')),
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    paused_duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (paused_duration_ms >= 0),
    status TEXT NOT NULL CHECK (status IN ('running', 'paused', 'completed')),
    notes TEXT,
    last_state_change_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_time_entries_task_id
    ON time_entries(task_id);

CREATE INDEX IF NOT EXISTS idx_time_entries_status
    ON time_entries(status);

CREATE INDEX IF NOT EXISTS idx_time_entries_started_at
    ON time_entries(started_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_time_entries_single_active
    ON time_entries((1))
    WHERE status IN ('running', 'paused');
