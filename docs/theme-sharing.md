# Theme Sharing & Copy/Paste

Dewdrop lets you reuse and share appearances across widgets, Sticky Notes, and devices without exposing personal data.

## Copy & Paste Appearance

Use **Copy** and **Paste** in **Settings → Appearance → Library** or **Settings → Appearance → Background** to transfer appearance settings across widgets in real time via Dewdrop's synchronized internal clipboard.

- **Transferred:** `theme`, `accentColor`, `customAccentHex`, `opacity`, and `backgroundConfig` (including managed image references and adjustments).
- **Never Transferred:** Tasks, Sticky Note content, window coordinates, Desktop Mode, Click-through state, reminders, shortcuts, or personal identifiers.

## Importing & Exporting `.dewtheme` Files

- **Export:** Select **Export** on any saved preset in **Personalization Library**. If the theme uses a custom background image, Dewdrop displays a notice that the managed image copy (already EXIF-stripped) is embedded in the `.dewtheme` file.
- **Import Preview & Conflict Handling:** Importing a `.dewtheme` file always shows a live rendered preview first. If a preset with the same name already exists, choose **Keep Both** (`(Imported)` suffix), **Replace** (with explicit confirmation), or **Cancel**, and choose whether to import into your library only or **Import & Apply** immediately.
