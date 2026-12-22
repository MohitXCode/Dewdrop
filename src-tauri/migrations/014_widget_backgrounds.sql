-- Phase 33A: Custom Widget Backgrounds & Personalization Engine
-- Nullable JSON columns: NULL preserves existing default appearance / global inheritance.

ALTER TABLE desktop_widgets
  ADD COLUMN background_config_json TEXT DEFAULT NULL;

ALTER TABLE sticky_notes
  ADD COLUMN background_config_json TEXT DEFAULT NULL;

-- Prepared metadata table for Phase 33B managed local image assets (unused in Phase 33A).
CREATE TABLE IF NOT EXISTS background_assets (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
