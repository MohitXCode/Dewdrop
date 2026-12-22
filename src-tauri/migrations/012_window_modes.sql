ALTER TABLE desktop_widgets
  ADD COLUMN window_mode TEXT NOT NULL DEFAULT 'normal'
  CHECK (window_mode IN ('normal', 'always_on_top', 'desktop'));

UPDATE desktop_widgets
  SET window_mode = CASE WHEN always_on_top = 1 THEN 'always_on_top' ELSE 'normal' END;

ALTER TABLE sticky_notes
  ADD COLUMN window_mode TEXT NOT NULL DEFAULT 'normal'
  CHECK (window_mode IN ('normal', 'always_on_top', 'desktop'));

UPDATE sticky_notes
  SET window_mode = CASE WHEN always_on_top = 1 THEN 'always_on_top' ELSE 'normal' END;
