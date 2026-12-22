CREATE TABLE IF NOT EXISTS sticky_notes (
    id TEXT PRIMARY KEY,
    window_label TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    content_text TEXT NOT NULL DEFAULT '',
    content_format_version INTEGER NOT NULL DEFAULT 1,
    color_preset TEXT NOT NULL DEFAULT 'sage',
    theme_override TEXT,
    font_size TEXT NOT NULL DEFAULT 'md',
    opacity REAL NOT NULL DEFAULT 0.96,
    always_on_top INTEGER NOT NULL DEFAULT 0,
    pos_x INTEGER,
    pos_y INTEGER,
    logical_width INTEGER NOT NULL DEFAULT 280,
    logical_height INTEGER NOT NULL DEFAULT 300,
    visible INTEGER NOT NULL DEFAULT 1,
    restore_on_startup INTEGER NOT NULL DEFAULT 1,
    archived INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sticky_notes_active
    ON sticky_notes (deleted_at, archived, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sticky_notes_startup
    ON sticky_notes (visible, restore_on_startup, deleted_at, archived);
