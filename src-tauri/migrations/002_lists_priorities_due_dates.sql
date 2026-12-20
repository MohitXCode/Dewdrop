CREATE TABLE IF NOT EXISTS lists (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    position INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lists_position
    ON lists (position ASC, created_at ASC);

INSERT OR IGNORE INTO lists (id, name, position, created_at, updated_at)
VALUES ('default', 'Today', 0, unixepoch() * 1000, unixepoch() * 1000);

CREATE TABLE tasks_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    list_id TEXT NOT NULL DEFAULT 'default',
    title TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    priority TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none', 'low', 'medium', 'high')),
    due_date TEXT NULL,
    position INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
);

INSERT INTO tasks_v2 (id, list_id, title, completed, priority, due_date, position, created_at, updated_at)
SELECT id, 'default', title, completed, 'none', NULL, position, created_at, updated_at
FROM tasks;

DROP TABLE tasks;
ALTER TABLE tasks_v2 RENAME TO tasks;

CREATE INDEX IF NOT EXISTS idx_tasks_list_position
    ON tasks (list_id, position ASC, created_at ASC);
