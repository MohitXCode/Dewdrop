export const SITE = {
  name: "Dewdrop",
  tagline: "A little clarity for your day.",
  description:
    "Dewdrop is a calm, local-first desktop to-do widget for Windows 10 and Windows 11. Built with Tauri, Rust, React, and SQLite.",
  url: "https://mohitxcode.github.io/Dewdrop/",
  repoUrl: "https://github.com/MohitXCode/Dewdrop",
  issuesUrl: "https://github.com/MohitXCode/Dewdrop/issues",
  contributingUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/CONTRIBUTING.md",
  securityUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/SECURITY.md",
  licenseUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/LICENSE",
  docsUrl: "https://github.com/MohitXCode/Dewdrop/tree/main/docs",
  releaseDownloadUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.2.0/Dewdrop_0.2.0_x64-setup.exe" as
      string | null,
  releaseExeUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.2.0/Dewdrop_0.2.0_x64-setup.exe" as
      string | null,
  releaseMsiUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.2.0/Dewdrop_0.2.0_x64_en-US.msi" as
      string | null,
  releaseNotesUrl: "https://github.com/MohitXCode/Dewdrop/releases/tag/v0.2.0" as string | null,
  releaseChecksumsUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.2.0/checksums.txt" as string | null,
  releaseExeSize: "2.11 MiB",
  releaseMsiSize: "2.82 MiB",
  creator: "MohitXCode",
  version: "0.2.0",
} as const;

export interface ThemeSpec {
  id: string;
  name: string;
  swatch: string;
  light: {
    canvas: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    contrast: string;
  };
  dark: {
    canvas: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    contrast: string;
  };
}

export const DEWDROP_THEMES: ThemeSpec[] = [
  {
    id: "dewdrop",
    name: "Dewdrop",
    swatch: "#638B80",
    light: {
      canvas: "#FBFBFC",
      surface: "#FFFFFF",
      text: "#202124",
      muted: "#5C6066",
      accent: "#467A6B",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#121418",
      surface: "#22252B",
      text: "#F4F5F6",
      muted: "#9AA0AA",
      accent: "#92C5B4",
      contrast: "#162420",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    swatch: "#3B66B0",
    light: {
      canvas: "#F3F6FC",
      surface: "#FFFFFF",
      text: "#1E222B",
      muted: "#596070",
      accent: "#3B66B0",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#0E121C",
      surface: "#191F2E",
      text: "#F4F5F6",
      muted: "#9BA3B4",
      accent: "#7CA7F2",
      contrast: "#0C1526",
    },
  },
  {
    id: "lavender",
    name: "Lavender",
    swatch: "#7658A6",
    light: {
      canvas: "#F8F6FD",
      surface: "#FFFFFF",
      text: "#211E29",
      muted: "#615B6E",
      accent: "#7658A6",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#181422",
      surface: "#262034",
      text: "#F4F5F6",
      muted: "#A39BB3",
      accent: "#BCA2E8",
      contrast: "#1D152B",
    },
  },
  {
    id: "ocean",
    name: "Ocean",
    swatch: "#25788F",
    light: {
      canvas: "#F3FAFC",
      surface: "#FFFFFF",
      text: "#1C2426",
      muted: "#556469",
      accent: "#25788F",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#0E171C",
      surface: "#18262E",
      text: "#F4F5F6",
      muted: "#95A8B0",
      accent: "#6EC4D9",
      contrast: "#0C1E24",
    },
  },
  {
    id: "forest",
    name: "Forest",
    swatch: "#3F7A54",
    light: {
      canvas: "#F5FAF6",
      surface: "#FFFFFF",
      text: "#1D241F",
      muted: "#56635A",
      accent: "#3F7A54",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#101813",
      surface: "#1A261E",
      text: "#F4F5F6",
      muted: "#96A69B",
      accent: "#82C499",
      contrast: "#0E1E14",
    },
  },
  {
    id: "rose",
    name: "Rose",
    swatch: "#A84E68",
    light: {
      canvas: "#FDF6F8",
      surface: "#FFFFFF",
      text: "#261E21",
      muted: "#6B5A60",
      accent: "#A84E68",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#1C1216",
      surface: "#2C1D23",
      text: "#F4F5F6",
      muted: "#AE9BA2",
      accent: "#E394AA",
      contrast: "#261218",
    },
  },
  {
    id: "sand",
    name: "Sand",
    swatch: "#8C6B3F",
    light: {
      canvas: "#FCF9F3",
      surface: "#FFFFFF",
      text: "#24211C",
      muted: "#666056",
      accent: "#8C6B3F",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#1A1712",
      surface: "#2A251D",
      text: "#F4F5F6",
      muted: "#A69E91",
      accent: "#D9B582",
      contrast: "#241C11",
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    swatch: "#4C525C",
    light: {
      canvas: "#F7F7F8",
      surface: "#FFFFFF",
      text: "#202124",
      muted: "#5C6066",
      accent: "#4C525C",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#141518",
      surface: "#24262A",
      text: "#F4F5F6",
      muted: "#9AA0AA",
      accent: "#B2B8C2",
      contrast: "#141619",
    },
  },
];

export const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: "Is Dewdrop free?",
    a: "Yes. Dewdrop is completely free to use, with no subscriptions, paid tiers, or advertisements.",
  },
  {
    q: "Is Dewdrop open source?",
    a: "Yes. The full source code is published on GitHub under the permissive MIT License.",
  },
  {
    q: "Which operating systems are supported?",
    a: "Dewdrop currently targets Windows 10 and Windows 11 (64-bit). macOS and Linux support are planned on the roadmap.",
  },
  {
    q: "Does Dewdrop work offline?",
    a: "Yes. Dewdrop is local-first and offline-first by design. Every task, list, reminder, and preference stays on your computer.",
  },
  {
    q: "Where are my tasks stored?",
    a: "On Windows, tasks and preferences are stored locally in a SQLite database at %APPDATA%\\app.dewdrop.desktop\\dewdrop.db.",
  },
  {
    q: "Do I need an account?",
    a: "No. There is no sign-up, login, or cloud account required.",
  },
  {
    q: "Can I customize the appearance?",
    a: "Yes. Dewdrop includes 8 curated theme presets, Light/Dark/System modes, a custom HEX accent picker, Frosted/Glass/Solid materials, corner radius presets, typography options, and 3 task density modes.",
  },
  {
    q: "Can I back up my tasks?",
    a: "Yes. You can export versioned JSON backups or readable Markdown checklists at any time, and restore via Merge or Replace with automatic pre-replace recovery snapshots.",
  },
  {
    q: "Does Dewdrop support reminders?",
    a: "Yes. You can attach reminders to any task using quick presets or a custom date and time, with quiet hours and privacy masking options.",
  },
  {
    q: "Do reminders work when Dewdrop is closed?",
    a: "Reminders are evaluated locally and delivered as native Windows notifications while Dewdrop is open or minimized to the system tray. If Dewdrop is fully exited, missed reminders are reconciled on next launch according to your preference.",
  },
  {
    q: "How can I contribute?",
    a: "You can report bugs, suggest improvements, refine documentation, or submit pull requests on GitHub following CONTRIBUTING.md.",
  },
  {
    q: "What shortcuts are available?",
    a: "Press Ctrl+Shift+Space to show, focus, or hide the main widget, Ctrl+Shift+A to open Global Quick Capture from any app, and Ctrl+F inside Dewdrop to search and filter by tags or subtasks. Both global shortcuts can be customized or disabled in Settings.",
  },
  {
    q: "How do I install Dewdrop?",
    a: "Download the Windows NSIS (.exe) or MSI (.msi) installer from the Dewdrop v0.2.0 Beta release on GitHub, verify the SHA-256 checksum, and run the installer on Windows 10 or Windows 11. Existing v0.1.0, v0.1.1, or v0.1.2 users can run the matching installer directly over their existing installation.",
  },
];
