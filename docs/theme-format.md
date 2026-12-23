# Portable `.dewtheme` Format Specification (v1)

Dewdrop uses the `.dewtheme` file extension for portable, declarative theme sharing.

## Security & Validation Rules

- **Strict Declarative Schema:** Parsed in Rust with `#[serde(deny_unknown_fields)]`. Unknown keys, scripts (`<script`, `javascript:`, `data:text/html`), and remote URLs (`http://`, `https://`) are rejected.
- **No Personal Metadata:** Exports never include email addresses, OS usernames, original local filenames, or filesystem paths.
- **Managed Image Assets:** Embedded images (if any) are verified by SHA-256 hash, magic bytes, `15 MB` file / `12,000 px` dimension / `128 MB` decoded-memory limits, EXIF-normalized, and stored inside Dewdrop's `backgrounds/` directory.

## Schema Fields

| Field              | Type     | Required | Description                                               |
| ------------------ | -------- | -------- | --------------------------------------------------------- |
| `schemaVersion`    | `number` | Yes      | Must be `1`                                               |
| `kind`             | `string` | Yes      | Must be `"dewdrop-theme"`                                 |
| `name`             | `string` | Yes      | Display name (`1–60` chars)                               |
| `description`      | `string` | No       | Optional description (`<= 200` chars)                     |
| `author`           | `string` | No       | Optional author display name (`<= 60` chars)              |
| `theme`            | `string` | Yes      | `"light"`, `"dark"`, or `"system"`                        |
| `accentColor`      | `string` | Yes      | `"sage"`, `"sky"`, `"sand"`, or `"slate"`                 |
| `customAccentHex`  | `string` | No       | Optional `#RRGGBB` accent override                        |
| `opacity`          | `number` | Yes      | `0.25–1.0`                                                |
| `backgroundConfig` | `object` | Yes      | Validated `BackgroundConfig` (`version: 1`)               |
| `embeddedAssets`   | `array`  | No       | Optional SHA-256 verified base64 PNG/JPEG/WebP asset list |

## Valid Example (`.dewtheme`)

```json
{
  "schemaVersion": 1,
  "kind": "dewdrop-theme",
  "name": "Emerald Studio",
  "description": "Warm sage gradient for daily planning",
  "author": "MohitXCode",
  "theme": "dark",
  "accentColor": "sage",
  "customAccentHex": "#467A6B",
  "opacity": 0.96,
  "backgroundConfig": {
    "version": 1,
    "mode": "gradient",
    "gradientKind": "linear",
    "gradientAngle": 150,
    "gradientStops": [
      { "color": "#142620", "position": 0 },
      { "color": "#234237", "position": 100 }
    ],
    "opacity": 0.96,
    "readabilityOverlay": 0.04
  },
  "embeddedAssets": []
}
```
