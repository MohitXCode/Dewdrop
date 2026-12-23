-- Phase 33C: Personalization Library, Favorites, Recents, and Workspace Themes

CREATE TABLE IF NOT EXISTS appearance_presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    author TEXT,
    source TEXT NOT NULL DEFAULT 'custom',
    theme TEXT NOT NULL DEFAULT 'system',
    accent_color TEXT NOT NULL DEFAULT 'sage',
    custom_accent_hex TEXT,
    opacity REAL NOT NULL DEFAULT 0.92,
    background_config_json TEXT NOT NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appearance_presets_fav_updated
    ON appearance_presets (is_favorite DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS favorite_appearances (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    fingerprint TEXT NOT NULL UNIQUE,
    preset_id TEXT,
    theme TEXT NOT NULL DEFAULT 'system',
    accent_color TEXT NOT NULL DEFAULT 'sage',
    custom_accent_hex TEXT,
    opacity REAL NOT NULL DEFAULT 0.92,
    background_config_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_appearances (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    fingerprint TEXT NOT NULL UNIQUE,
    theme TEXT NOT NULL DEFAULT 'system',
    accent_color TEXT NOT NULL DEFAULT 'sage',
    custom_accent_hex TEXT,
    opacity REAL NOT NULL DEFAULT 0.92,
    background_config_json TEXT NOT NULL,
    applied_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recent_appearances_applied_at
    ON recent_appearances (applied_at DESC);

CREATE TABLE IF NOT EXISTS workspace_themes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    is_starter INTEGER NOT NULL DEFAULT 0,
    global_snapshot_json TEXT NOT NULL,
    widget_snapshots_json TEXT NOT NULL DEFAULT '[]',
    note_snapshots_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
