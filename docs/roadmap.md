# Roadmap

Dewdrop evolves conservatively so the widget remains small, fast, and uncluttered. Items below describe planned capabilities without fixed delivery dates.

## MVP (In Progress)

Implemented in the current codebase:

- Create, complete, inline-edit, drag-and-drop/keyboard reorder, delete, undo-delete, and clear-completed tasks
- Editable list heading (`Today`) and remaining task counter
- Local SQLite persistence with automatic schema migrations
- Frameless translucent desktop widget (`320 x 420` default, `280 x 340` minimum)
- Native Windows Acrylic/Blur backdrop with CSS translucency fallback
- Adjustable background opacity and curated accent color presets
- Light, dark, and system appearance modes
- Always-on-top pin toggle, launch at startup (opt-in), and configurable window position/size persistence
- Task visibility, priority sorting, and smart date parsing preferences
- Local task reminders and Windows notifications (while running or minimized to tray) with quiet hours and privacy mode
- Recurring tasks (`daily`, `weekdays`, `weekly`, `monthly`, `yearly`, `custom`) with transactional next-occurrence generation
- `Ctrl+F` cross-list search/filtering and derived Smart Views (`All Tasks`, `Today`, `Upcoming`, `Overdue`, `Completed`)
- System tray show/hide and quit menu
- Keyboard shortcuts (`Ctrl+Shift+Space`, `Ctrl+N`, `Ctrl+F`, `Ctrl+,`, `Alt+Up`/`Alt+Down`, `Enter`, `Escape`)
- Windows MSI and NSIS installer generation

Remaining for the first MVP release:

- Tag and publish the initial signed/checksum-verified `v0.1.0` GitHub Release

## Next

- Global shortcut customization presets and multi-list drag-and-drop
- Dedicated Code of Conduct private reporting channel

## Future

- macOS and Linux packaged releases
- Background OS task scheduler integration when Dewdrop is fully exited

## Under Consideration

- Custom font selection
- Optional user-controlled local/peer folder synchronization (never mandatory cloud accounts)
