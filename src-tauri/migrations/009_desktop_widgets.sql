-- Migration 009: Multiple independent desktop widgets sharing the local SQLite database.

CREATE TABLE IF NOT EXISTS desktop_widgets (
    id TEXT PRIMARY KEY NOT NULL,
    window_label TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    list_id TEXT REFERENCES lists(id) ON DELETE SET NULL,
    pos_x INTEGER,
    pos_y INTEGER,
    logical_width INTEGER NOT NULL DEFAULT 320 CHECK (logical_width >= 280),
    logical_height INTEGER NOT NULL DEFAULT 420 CHECK (logical_height >= 340),
    always_on_top INTEGER NOT NULL DEFAULT 0 CHECK (always_on_top IN (0, 1)),
    visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
    restore_on_startup INTEGER NOT NULL DEFAULT 1 CHECK (restore_on_startup IN (0, 1)),
    theme_override TEXT,
    accent_override TEXT,
    opacity_override REAL CHECK (opacity_override IS NULL OR (opacity_override >= 0.45 AND opacity_override <= 1.0)),
    show_completed INTEGER NOT NULL DEFAULT 1 CHECK (show_completed IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_desktop_widgets_list_id
    ON desktop_widgets(list_id);

CREATE INDEX IF NOT EXISTS idx_desktop_widgets_sort_order
    ON desktop_widgets(sort_order ASC, created_at ASC);
