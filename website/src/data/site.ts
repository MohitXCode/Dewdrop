export const SITE = {
  name: "Dewdrop",
  tagline: "A little clarity for your day.",
  description:
    "A lightweight, local-first Windows desktop workspace for tasks, focus sessions, time tracking, and calm organization. Free, offline-first, and MIT licensed.",
  version: "0.3.0",
  versionLabel: "v0.3.0 Public Beta",
  upcomingVersion: "0.4.0",
  creator: "MohitXCode",
  license: "MIT",
  url: "https://mohitxcode.github.io/Dewdrop/",
  repoUrl: "https://github.com/MohitXCode/Dewdrop",
  issuesUrl: "https://github.com/MohitXCode/Dewdrop/issues",
  discussionsUrl: "https://github.com/MohitXCode/Dewdrop/discussions",
  releasesUrl: "https://github.com/MohitXCode/Dewdrop/releases",
  contributingUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/CONTRIBUTING.md",
  securityUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/SECURITY.md",
  licenseUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/LICENSE",
  docsUrl: "https://github.com/MohitXCode/Dewdrop/tree/main/docs",
  privacyDocUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/docs/privacy.md",
  releaseDownloadUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64-setup.exe",
  releaseExeUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64-setup.exe",
  releaseMsiUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64_en-US.msi",
  releaseNotesUrl: "https://github.com/MohitXCode/Dewdrop/releases/tag/v0.3.0",
  releaseChecksumsUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/SHA256SUMS.txt",
  releaseExeSize: "2.23 MiB",
  releaseMsiSize: "2.98 MiB",
} as const;

export interface ThemePreset {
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

export const DEWDROP_THEMES: ThemePreset[] = [
  {
    id: "dewdrop",
    name: "Dewdrop",
    swatch: "#467A6B",
    light: {
      canvas: "#F6F9F8",
      surface: "#FFFFFF",
      text: "#171B1A",
      muted: "#5D6B67",
      accent: "#467A6B",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#141A18",
      surface: "#1E2623",
      text: "#F6F9F8",
      muted: "#95A49F",
      accent: "#86BCA9",
      contrast: "#13221D",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    swatch: "#3B66B0",
    light: {
      canvas: "#F4F7FC",
      surface: "#FFFFFF",
      text: "#1C212B",
      muted: "#5A6273",
      accent: "#3B66B0",
      contrast: "#FFFFFF",
    },
    dark: {
      canvas: "#111622",
      surface: "#1C2436",
      text: "#F4F5F6",
      muted: "#96A1B8",
      accent: "#7AA5EB",
      contrast: "#111B2E",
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

export interface CuratedBackground {
  id: string;
  name: string;
  kind: "Gradient" | "Solid" | "Glass";
  accent: string;
  lightBg: string;
  lightSurface: string;
  lightText: string;
  lightMuted: string;
  darkBg: string;
  darkSurface: string;
  darkText: string;
  darkMuted: string;
  noteTint: string;
}

export const DEWDROP_BACKGROUNDS_12: CuratedBackground[] = [
  {
    id: "morning-dew",
    name: "Morning Dew",
    kind: "Gradient",
    accent: "#467A6B",
    lightBg: "linear-gradient(145deg, #EDF5F2 0%, #FAFDFC 100%)",
    lightSurface: "rgba(255, 255, 255, 0.88)",
    lightText: "#171B1A",
    lightMuted: "#55645F",
    darkBg: "linear-gradient(145deg, #16221E 0%, #101715 100%)",
    darkSurface: "rgba(28, 38, 35, 0.88)",
    darkText: "#F2F6F4",
    darkMuted: "#9DB0A9",
    noteTint: "#E8F2EE",
  },
  {
    id: "forest-mist",
    name: "Forest Mist",
    kind: "Gradient",
    accent: "#3F7A54",
    lightBg: "linear-gradient(145deg, #E6F2EA 0%, #F6FAF7 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#18221B",
    lightMuted: "#526357",
    darkBg: "linear-gradient(145deg, #122017 0%, #0D1510 100%)",
    darkSurface: "rgba(24, 38, 29, 0.9)",
    darkText: "#F2F7F4",
    darkMuted: "#98AD9F",
    noteTint: "#E5F1E9",
  },
  {
    id: "midnight-sky",
    name: "Midnight Sky",
    kind: "Gradient",
    accent: "#3B66B0",
    lightBg: "linear-gradient(145deg, #E8EEF9 0%, #F7F9FD 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#1A202C",
    lightMuted: "#556075",
    darkBg: "linear-gradient(145deg, #121A2B 0%, #0B101B 100%)",
    darkSurface: "rgba(24, 33, 52, 0.9)",
    darkText: "#F1F5FC",
    darkMuted: "#96A5C2",
    noteTint: "#E7EEFA",
  },
  {
    id: "lavender-bloom",
    name: "Lavender Bloom",
    kind: "Gradient",
    accent: "#7658A6",
    lightBg: "linear-gradient(145deg, #F0EBF9 0%, #FAF8FD 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#211C2B",
    lightMuted: "#605870",
    darkBg: "linear-gradient(145deg, #211930 0%, #14101E 100%)",
    darkSurface: "rgba(38, 30, 54, 0.9)",
    darkText: "#F6F4FB",
    darkMuted: "#A99EC0",
    noteTint: "#EFEAF9",
  },
  {
    id: "ocean-breeze",
    name: "Ocean Breeze",
    kind: "Gradient",
    accent: "#25788F",
    lightBg: "linear-gradient(145deg, #E4F4F8 0%, #F5FBFD 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#172327",
    lightMuted: "#51646A",
    darkBg: "linear-gradient(145deg, #102229 0%, #0B161B 100%)",
    darkSurface: "rgba(22, 41, 49, 0.9)",
    darkText: "#F1F8FA",
    darkMuted: "#95AEB6",
    noteTint: "#E5F3F7",
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    kind: "Gradient",
    accent: "#A84E68",
    lightBg: "linear-gradient(145deg, #F8EBEF 0%, #FDF8FA 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#261B1F",
    lightMuted: "#6A565D",
    darkBg: "linear-gradient(145deg, #28161C 0%, #180E12 100%)",
    darkSurface: "rgba(44, 26, 33, 0.9)",
    darkText: "#FBF3F6",
    darkMuted: "#B79BA4",
    noteTint: "#F7EAEF",
  },
  {
    id: "warm-sand",
    name: "Warm Sand",
    kind: "Solid",
    accent: "#8C6B3F",
    lightBg: "#F7F2E8",
    lightSurface: "#FFFFFF",
    lightText: "#242019",
    lightMuted: "#665E52",
    darkBg: "#1B1711",
    darkSurface: "#28221A",
    darkText: "#F8F5EF",
    darkMuted: "#ADA393",
    noteTint: "#F6EFE2",
  },
  {
    id: "arctic-frost",
    name: "Arctic Frost",
    kind: "Glass",
    accent: "#3A728E",
    lightBg: "linear-gradient(145deg, rgba(236, 245, 250, 0.92), rgba(249, 252, 254, 0.85))",
    lightSurface: "rgba(255, 255, 255, 0.78)",
    lightText: "#182228",
    lightMuted: "#53636D",
    darkBg: "linear-gradient(145deg, rgba(20, 31, 38, 0.92), rgba(14, 21, 26, 0.9))",
    darkSurface: "rgba(29, 43, 52, 0.78)",
    darkText: "#F2F7FA",
    darkMuted: "#98AAB5",
    noteTint: "#E8F2F7",
  },
  {
    id: "matcha",
    name: "Matcha",
    kind: "Solid",
    accent: "#5A7D43",
    lightBg: "#F1F5EB",
    lightSurface: "#FFFFFF",
    lightText: "#1E241A",
    lightMuted: "#5A6453",
    darkBg: "#161B12",
    darkSurface: "#22291C",
    darkText: "#F4F7F0",
    darkMuted: "#9FA996",
    noteTint: "#EFF4E7",
  },
  {
    id: "sunset-glow",
    name: "Sunset Glow",
    kind: "Gradient",
    accent: "#B3582B",
    lightBg: "linear-gradient(145deg, #FCECE4 0%, #FFF8F4 100%)",
    lightSurface: "rgba(255, 255, 255, 0.9)",
    lightText: "#291D18",
    lightMuted: "#6E5950",
    darkBg: "linear-gradient(145deg, #2A1912 0%, #19100C 100%)",
    darkSurface: "rgba(45, 28, 21, 0.9)",
    darkText: "#FCF5F2",
    darkMuted: "#B89E94",
    noteTint: "#FBEBE3",
  },
  {
    id: "graphite",
    name: "Graphite",
    kind: "Solid",
    accent: "#4C525C",
    lightBg: "#F2F3F5",
    lightSurface: "#FFFFFF",
    lightText: "#1E2024",
    lightMuted: "#5A5E66",
    darkBg: "#141518",
    darkSurface: "#202226",
    darkText: "#F4F5F7",
    darkMuted: "#9AA0AA",
    noteTint: "#EFEFF2",
  },
  {
    id: "cloud-glass",
    name: "Cloud Glass",
    kind: "Glass",
    accent: "#467A6B",
    lightBg: "linear-gradient(145deg, rgba(242, 246, 245, 0.9), rgba(255, 255, 255, 0.82))",
    lightSurface: "rgba(255, 255, 255, 0.76)",
    lightText: "#171B1A",
    lightMuted: "#5A6562",
    darkBg: "linear-gradient(145deg, rgba(24, 29, 28, 0.9), rgba(18, 22, 21, 0.88))",
    darkSurface: "rgba(33, 40, 38, 0.76)",
    darkText: "#F5F8F7",
    darkMuted: "#9BA7A3",
    noteTint: "#EDF3F1",
  },
];

export const HERO_ENVIRONMENTS = [
  {
    id: "morning-dew",
    name: "Morning Dew",
    accent: "#467A6B",
    backdrop: "linear-gradient(135deg, #DDECE6 0%, #EFF5F2 50%, #D4E6DF 100%)",
    glow: "rgba(118, 163, 150, 0.35)",
    mode: "light" as const,
  },
  {
    id: "midnight-focus",
    name: "Midnight Focus",
    accent: "#7AA5EB",
    backdrop: "linear-gradient(135deg, #0F1624 0%, #192438 52%, #111A2B 100%)",
    glow: "rgba(122, 165, 235, 0.28)",
    mode: "dark" as const,
  },
  {
    id: "lavender-dreams",
    name: "Lavender Dreams",
    accent: "#7658A6",
    backdrop: "linear-gradient(135deg, #E8E1F6 0%, #F5F1FC 55%, #DFD6F2 100%)",
    glow: "rgba(118, 88, 166, 0.24)",
    mode: "light" as const,
  },
  {
    id: "forest-retreat",
    name: "Forest Retreat",
    accent: "#82C499",
    backdrop: "linear-gradient(135deg, #122118 0%, #1B3023 55%, #101C15 100%)",
    glow: "rgba(130, 196, 153, 0.25)",
    mode: "dark" as const,
  },
];

export const FAQ_ITEMS = [
  {
    q: "Is Dewdrop free?",
    a: "Yes. Dewdrop is completely free to download and use, with no subscriptions, paid tiers, or advertisements.",
    tag: "General",
  },
  {
    q: "Is Dewdrop open source?",
    a: "Yes. Dewdrop is open source under the MIT License. You can inspect every line of the React frontend, Rust backend, and SQLite migrations on GitHub.",
    tag: "General",
  },
  {
    q: "Which Windows versions are supported?",
    a: "Dewdrop targets 64-bit Windows 10 and Windows 11 (x64) with the Microsoft Edge WebView2 runtime, which is included on Windows 11 and most updated Windows 10 systems.",
    tag: "Installation",
  },
  {
    q: "Does Dewdrop work offline?",
    a: "Yes. Dewdrop is local-first and offline-first. Creating tasks, running Pomodoro timers, tracking time, and viewing insights all work with zero internet connection.",
    tag: "Privacy",
  },
  {
    q: "Where is my data stored?",
    a: "Your tasks, lists, focus sessions, and preferences are stored in a local SQLite database inside your Windows local application data folder (%APPDATA%\\app.dewdrop.desktop\\). Nothing is uploaded to a server.",
    tag: "Privacy",
  },
  {
    q: "Can I back up my tasks?",
    a: "Yes. Open Settings -> Data to export a complete versioned JSON backup or a readable Markdown export. Restoring a backup previews its contents first and creates a local safety backup beforehand.",
    tag: "Data",
  },
  {
    q: "Why does Windows display a security warning?",
    a: "The current v0.3.0 public beta installers are unsigned, so Windows SmartScreen may show an 'Unknown publisher' prompt on first run. Verify the SHA-256 checksum from GitHub Releases before installing, and choose 'More info' -> 'Run anyway' only after verifying.",
    tag: "Installation",
  },
  {
    q: "Do reminders work when Dewdrop is closed?",
    a: "Closing the widget hides Dewdrop to the Windows system tray so scheduled task reminders and active timers continue working. Choosing Quit from the tray menu exits Dewdrop completely.",
    tag: "Behavior",
  },
  {
    q: "How do I recover a click-through widget? (v0.4.0 Preview)",
    a: "In the upcoming v0.4.0 Desktop Workspace update, you can restore interaction anytime from the Windows system tray menu or with the emergency shortcut, which turns click-through off before opening Settings.",
    tag: "v0.4.0 Preview",
  },
  {
    q: "Can I use my own background image? (v0.4.0 Preview)",
    a: "Yes, in the upcoming v0.4.0 release. Image Studio imports local PNG, JPG, or WebP images into Dewdrop's local app data folder with framing, blur/tint, and readability controls—keeping your original file untouched.",
    tag: "v0.4.0 Preview",
  },
  {
    q: "How do I report a bug?",
    a: "Open an issue in the Dewdrop GitHub repository using the bug report template, including your Windows version, Dewdrop version, and steps to reproduce.",
    tag: "Support",
  },
  {
    q: "How can I contribute?",
    a: "Read CONTRIBUTING.md in the repository, set up the isolated development build (pnpm dev:app), run pnpm check before opening a pull request, or join GitHub Discussions.",
    tag: "Support",
  },
] as const;
