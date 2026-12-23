-- Rename the system-created default list ('default') from 'Today' to 'Inbox'
-- only when it still has the original default name and no separate 'Inbox' list exists.
UPDATE lists
SET name = 'Inbox'
WHERE id = 'default'
  AND name = 'Today'
  AND NOT EXISTS (
    SELECT 1
    FROM lists AS existing_inbox
    WHERE existing_inbox.id != 'default'
      AND LOWER(TRIM(existing_inbox.name)) = 'inbox'
  );

-- Update the main desktop widget's display name if it still uses the legacy default 'Today'
-- while pointing at the 'default' list (now 'Inbox').
UPDATE desktop_widgets
SET name = 'Inbox'
WHERE id = 'main'
  AND list_id = 'default'
  AND name = 'Today'
  AND EXISTS (
    SELECT 1 FROM lists WHERE id = 'default' AND name = 'Inbox'
  );
