CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    task_title_snapshot TEXT,
    session_type TEXT NOT NULL,
    planned_duration_ms INTEGER NOT NULL,
    actual_focused_ms INTEGER NOT NULL DEFAULT 0,
    paused_duration_ms INTEGER NOT NULL DEFAULT 0,
    cycle_position INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    last_state_change_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_task_id
    ON focus_sessions(task_id);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_status
    ON focus_sessions(status);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_started_at
    ON focus_sessions(started_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_focus_sessions_single_active
    ON focus_sessions((1))
    WHERE status IN ('running', 'paused');
