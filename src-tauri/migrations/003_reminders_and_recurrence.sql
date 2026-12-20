ALTER TABLE tasks ADD COLUMN reminder_at INTEGER;
ALTER TABLE tasks ADD COLUMN reminder_fired_at INTEGER;
ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT;
ALTER TABLE tasks ADD COLUMN recurrence_series_id TEXT;

CREATE INDEX IF NOT EXISTS idx_tasks_reminder_pending
  ON tasks(reminder_at)
  WHERE reminder_at IS NOT NULL AND reminder_fired_at IS NULL AND completed = 0;

CREATE INDEX IF NOT EXISTS idx_tasks_recurrence_series
  ON tasks(recurrence_series_id)
  WHERE recurrence_series_id IS NOT NULL;
