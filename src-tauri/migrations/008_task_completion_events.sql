CREATE TABLE IF NOT EXISTS task_completion_events (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    task_title_snapshot TEXT NOT NULL,
    list_id TEXT,
    list_name_snapshot TEXT,
    recurrence_series_id TEXT,
    source TEXT NOT NULL CHECK (source IN ('manual', 'auto')),
    completed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_completion_events_completed_at
    ON task_completion_events(completed_at);

CREATE INDEX IF NOT EXISTS idx_completion_events_task_id
    ON task_completion_events(task_id);

CREATE INDEX IF NOT EXISTS idx_completion_events_list_id
    ON task_completion_events(list_id);
