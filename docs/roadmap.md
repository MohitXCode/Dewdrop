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
- Task visibility preferences (`showCompleted`, `moveCompletedToBottom`)
- System tray show/hide and quit menu
- Keyboard shortcuts (`Ctrl+N`, `Ctrl+,`, `Alt+Up`/`Alt+Down`, `Enter`, `Escape`)
- Windows MSI and NSIS installer generation

Remaining for the first MVP release:

- Tag and publish the initial signed/checksum-verified `v0.1.0` GitHub Release

## Next

- Global hotkey to summon or hide the widget
- Dedicated Code of Conduct private reporting channel

## Future

- Multiple task lists
- Due dates and lightweight reminders
- Recurring tasks
- JSON/Markdown import, export, and local backup/restore
- macOS and Linux packaged releases

## Under Consideration

- Custom font selection
- Optional user-controlled local/peer folder synchronization (never mandatory cloud accounts)
