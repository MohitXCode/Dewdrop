ALTER TABLE desktop_widgets
  ADD COLUMN click_through INTEGER NOT NULL DEFAULT 0
  CHECK (click_through IN (0, 1));

ALTER TABLE sticky_notes
  ADD COLUMN click_through INTEGER NOT NULL DEFAULT 0
  CHECK (click_through IN (0, 1));
