import type { SettingsSection } from "@/stores/useAppStore";

export type SettingsNavGroupId = "general" | "workspace" | "productivity" | "system";

export interface SettingsNavCategory {
  id: SettingsSection;
  group: SettingsNavGroupId;
  label: string;
  description: string;
}

export interface SettingsSearchItem {
  id: string;
  section: SettingsSection;
  title: string;
  description: string;
  keywords: string[];
  anchorId: string;
}

export const SETTINGS_NAV_GROUPS: { id: SettingsNavGroupId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "workspace", label: "Workspace" },
  { id: "productivity", label: "Productivity" },
  { id: "system", label: "System" },
];

export const SETTINGS_CATEGORIES: SettingsNavCategory[] = [
  {
    id: "general",
    group: "general",
    label: "General",
    description: "Startup, window bounds, and widget placement behavior",
  },
  {
    id: "appearance",
    group: "general",
    label: "Appearance",
    description: "Theme mode, presets, accent colors, opacity, typography, and density",
  },
  {
    id: "backgrounds",
    group: "general",
    label: "Backgrounds & Themes",
    description: "Solid, gradient, glass, custom images, Image Studio, and theme library",
  },
  {
    id: "widgets",
    group: "workspace",
    label: "Widgets",
    description: "Create, rename, show/hide, and manage desktop widgets",
  },
  {
    id: "notes",
    group: "workspace",
    label: "Sticky Notes",
    description: "Manage sticky notes, defaults, archive, and recovery",
  },
  {
    id: "tasks",
    group: "workspace",
    label: "Tasks",
    description: "Smart parsing, tags, subtasks, sorting, and task list behavior",
  },
  {
    id: "focus",
    group: "productivity",
    label: "Focus & Time",
    description: "Pomodoro focus intervals, breaks, stopwatch, and time estimates",
  },
  {
    id: "reminders",
    group: "productivity",
    label: "Reminders",
    description: "Notifications, sounds, quiet hours, and Windows diagnostics",
  },
  {
    id: "shortcuts",
    group: "productivity",
    label: "Keyboard Shortcuts",
    description: "Global hotkeys, Quick Capture, click-through recovery, and reference",
  },
  {
    id: "data",
    group: "system",
    label: "Data & Backups",
    description: "Export JSON/Markdown/CSV backups and restore from files",
  },
  {
    id: "about",
    group: "system",
    label: "About Dewdrop",
    description: "Version details, local-first privacy, and documentation",
  },
];

export const SETTINGS_SEARCH_ITEMS: SettingsSearchItem[] = [
  // General
  {
    id: "general-launch-startup",
    section: "general",
    title: "Launch at Windows startup",
    description: "Automatically start Dewdrop when you sign in to Windows",
    keywords: ["autostart", "boot", "login", "startup", "windows"],
    anchorId: "setting-launch-at-startup",
  },
  {
    id: "general-remember-position",
    section: "general",
    title: "Remember window position",
    description: "Restore widget placement across restarts",
    keywords: ["bounds", "location", "coordinates", "position"],
    anchorId: "setting-remember-position",
  },
  {
    id: "general-remember-size",
    section: "general",
    title: "Remember window size",
    description: "Restore widget width and height across restarts",
    keywords: ["dimensions", "width", "height", "resize"],
    anchorId: "setting-remember-position",
  },
  {
    id: "general-lock-position",
    section: "general",
    title: "Lock widget position & size",
    description: "Prevent accidental dragging or resizing of the widget",
    keywords: ["pin", "freeze", "lock", "drag", "resize"],
    anchorId: "setting-remember-position",
  },
  {
    id: "general-restore-click-through",
    section: "general",
    title: "Restore click-through on startup",
    description: "Re-enable click-through mode when Dewdrop launches",
    keywords: ["ghost", "transparent", "passthrough", "desktop"],
    anchorId: "setting-launch-at-startup",
  },
  {
    id: "general-reset-bounds",
    section: "general",
    title: "Reset widget size & position",
    description: "Return the main widget to its default 320×420 centered bounds",
    keywords: ["center", "offscreen", "monitor", "reset"],
    anchorId: "setting-launch-at-startup",
  },
  // Appearance
  {
    id: "appearance-scope",
    section: "appearance",
    title: "Appearance scope (Global vs Widget)",
    description: "Edit global defaults or override appearance for a single widget",
    keywords: ["override", "per-widget", "global", "inherit", "reset"],
    anchorId: "setting-appearance-scope",
  },
  {
    id: "appearance-theme-mode",
    section: "appearance",
    title: "Color mode (System, Light, Dark)",
    description: "Follow Windows theme or force Light or Dark appearance",
    keywords: ["dark mode", "light mode", "system", "theme"],
    anchorId: "setting-theme-mode",
  },
  {
    id: "appearance-theme-preset",
    section: "appearance",
    title: "Theme presets",
    description: "Choose from Dewdrop, Midnight, Lavender, Ocean, Forest, Rose, Sand, Graphite",
    keywords: ["palette", "preset", "color scheme"],
    anchorId: "setting-theme-preset",
  },
  {
    id: "appearance-accent",
    section: "appearance",
    title: "Accent color & Custom HEX",
    description: "Select a preset accent or enter a custom #RRGGBB color",
    keywords: ["hex", "color", "swatch", "sage", "sky", "sand", "slate"],
    anchorId: "setting-accent-color",
  },
  {
    id: "appearance-material",
    section: "appearance",
    title: "Surface material",
    description: "Frosted acrylic, translucent glass, or solid surface",
    keywords: ["acrylic", "blur", "glass", "frosted", "solid", "backdrop"],
    anchorId: "setting-surface-material",
  },
  {
    id: "appearance-opacity",
    section: "appearance",
    title: "Background opacity",
    description: "Adjust widget translucency from 45% to 100%",
    keywords: ["transparency", "alpha", "translucent", "opacity"],
    anchorId: "setting-opacity",
  },
  {
    id: "appearance-corner-radius",
    section: "appearance",
    title: "Corner radius",
    description: "Sharp, Rounded, or Pill corner style",
    keywords: ["border radius", "rounded", "sharp", "pill"],
    anchorId: "setting-corner-radius",
  },
  {
    id: "appearance-typography",
    section: "appearance",
    title: "Font family & size",
    description: "Customize font family and text scale (Small to XL)",
    keywords: ["font", "text", "typeface", "scale", "segoe", "inter", "mono"],
    anchorId: "setting-typography",
  },
  {
    id: "appearance-density",
    section: "appearance",
    title: "Task density",
    description: "Compact, Comfortable, or Spacious task row spacing",
    keywords: ["spacing", "compact", "comfortable", "spacious", "padding"],
    anchorId: "setting-typography",
  },
  {
    id: "appearance-reduce-motion",
    section: "appearance",
    title: "Reduce motion",
    description: "Minimize animations and transitions across Dewdrop",
    keywords: ["accessibility", "a11y", "animation", "motion"],
    anchorId: "setting-reduce-motion",
  },
  // Backgrounds & Themes
  {
    id: "backgrounds-gallery",
    section: "backgrounds",
    title: "Backgrounds (Solid, Gradient, Glass, Image)",
    description: "Configure custom widget backgrounds and readability scrims",
    keywords: ["wallpaper", "photo", "gradient", "scrim", "blur", "background"],
    anchorId: "setting-backgrounds-main",
  },
  {
    id: "backgrounds-image-studio",
    section: "backgrounds",
    title: "Image Studio",
    description: "Crop, position, blur, and adjust contrast on custom background images",
    keywords: ["crop", "zoom", "photo", "image", "studio", "readability"],
    anchorId: "setting-backgrounds-main",
  },
  {
    id: "backgrounds-library",
    section: "backgrounds",
    title: "Personalization Library & .dewtheme",
    description: "Saved themes, favorites, copy/paste appearance, and .dewtheme import/export",
    keywords: ["dewtheme", "import", "export", "library", "favorites", "copy"],
    anchorId: "setting-personalization-library",
  },
  // Widgets
  {
    id: "widgets-manager",
    section: "widgets",
    title: "Desktop widgets",
    description: "Create, rename, duplicate, show/hide, and change window modes",
    keywords: ["multi-widget", "window mode", "desktop mode", "always on top", "click-through"],
    anchorId: "setting-widgets-manager",
  },
  // Sticky Notes
  {
    id: "notes-manager",
    section: "notes",
    title: "Sticky Notes manager",
    description: "View active, hidden, archived, and recently deleted sticky notes",
    keywords: ["sticky", "note", "archive", "restore", "trash"],
    anchorId: "setting-notes-manager",
  },
  {
    id: "notes-defaults",
    section: "notes",
    title: "Default Sticky Note style & startup",
    description: "Default note color, theme, font size, opacity, always on top, and tray titles",
    keywords: ["note color", "note theme", "restore notes", "tray"],
    anchorId: "setting-notes-manager",
  },
  // Tasks
  {
    id: "tasks-behavior",
    section: "tasks",
    title: "Task list behavior & sorting",
    description:
      "Auto-focus composer, task count, show completed, move completed, sort by priority",
    keywords: ["completed", "priority", "sort", "composer", "count"],
    anchorId: "setting-tasks-behavior",
  },
  {
    id: "tasks-smart-parsing",
    section: "tasks",
    title: "Smart parsing & #hashtags",
    description: "Detect natural-language dates, priorities, and #tags while typing",
    keywords: ["nlp", "date", "hashtag", "tags", "subtasks", "auto-complete"],
    anchorId: "setting-tasks-behavior",
  },
  {
    id: "tasks-tags",
    section: "tasks",
    title: "Tag Manager",
    description: "Create, rename, recolor, and delete task tags",
    keywords: ["labels", "tags", "color"],
    anchorId: "setting-tasks-behavior",
  },
  // Focus & Time
  {
    id: "focus-intervals",
    section: "focus",
    title: "Focus & break durations",
    description: "Pomodoro focus minutes, short/long break, and sessions before long break",
    keywords: ["pomodoro", "timer", "break", "session", "auto-start"],
    anchorId: "setting-focus-intervals",
  },
  {
    id: "focus-time-tracking",
    section: "focus",
    title: "Time tracking & estimates",
    description: "Tracked time badges, estimates, progress bars, and timer switch confirmation",
    keywords: ["stopwatch", "estimate", "duration", "tracked", "time"],
    anchorId: "setting-time-tracking",
  },
  // Reminders
  {
    id: "reminders-notifications",
    section: "reminders",
    title: "Task reminders & sounds",
    description: "Enable reminders, sound, default time, quiet hours, and missed behavior",
    keywords: ["alarm", "notification", "notifications", "sound", "quiet hours", "privacy"],
    anchorId: "setting-reminders-main",
  },
  {
    id: "reminders-diagnostics",
    section: "reminders",
    title: "Windows Notification Diagnostics",
    description: "Check OS permission status, send test notification, or open Windows Settings",
    keywords: ["test notification", "toast", "windows settings", "permission"],
    anchorId: "setting-reminders-main",
  },
  // Shortcuts
  {
    id: "shortcuts-global",
    section: "general",
    title: "Global & Quick Capture hotkeys",
    description:
      "Customize Show/Hide, Quick Capture, New Note, and Click-Through recovery shortcuts",
    keywords: ["hotkey", "keybinding", "quick capture", "ctrl", "shift", "shortcut"],
    anchorId: "setting-launch-at-startup",
  },
  {
    id: "shortcuts-reference",
    section: "shortcuts",
    title: "In-app keyboard shortcuts reference",
    description: "List of keyboard shortcuts for tasks, search, focus, and navigation",
    keywords: ["cheat sheet", "reference", "keys", "ctrl+f", "ctrl+,"],
    anchorId: "setting-shortcuts-reference",
  },
  // Data
  {
    id: "data-backup",
    section: "data",
    title: "Export & restore backups",
    description: "Export JSON, Markdown, Time/Focus CSVs, or import a backup archive",
    keywords: ["export", "import", "json", "markdown", "csv", "restore", "backup"],
    anchorId: "setting-data-backup",
  },
  // About
  {
    id: "about-dewdrop",
    section: "about",
    title: "About Dewdrop & privacy",
    description: "Version info, local-first offline storage, and documentation",
    keywords: ["version", "privacy", "offline", "sqlite", "license"],
    anchorId: "setting-about-dewdrop",
  },
  {
    id: "replay-onboarding",
    section: "about",
    title: "Replay introduction",
    description: "Revisit the Dewdrop onboarding walkthrough without modifying existing data",
    keywords: ["onboarding", "welcome", "tour", "intro", "replay", "getting started"],
    anchorId: "setting-replay-onboarding",
  },
];

export function searchSettings(query: string): SettingsSearchItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const scored: { item: SettingsSearchItem; score: number }[] = [];

  for (const item of SETTINGS_SEARCH_ITEMS) {
    const title = item.title.toLowerCase();
    const desc = item.description.toLowerCase();
    const kw = item.keywords.join(" ").toLowerCase();
    const combined = `${title} ${desc} ${kw}`;

    if (!tokens.every((t) => combined.includes(t))) {
      continue;
    }

    let score = 0;
    if (title.startsWith(normalized)) score += 100;
    else if (title.includes(normalized)) score += 60;
    if (kw.includes(normalized)) score += 40;
    if (desc.includes(normalized)) score += 20;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.map((entry) => entry.item);
}
