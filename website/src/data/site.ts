export const SITE = {
  name: "Dewdrop",
  tagline: "A little clarity for your day.",
  description:
    "Tasks, sticky notes, focus sessions, and beautiful desktop widgets. Everything you need to organize your day, right on your Windows desktop.",
  version: "0.4.0",
  versionLabel: "v0.4.0 Pre-release",
  releaseTitle: "Dewdrop v0.4.0 — The Desktop Workspace Update",
  creator: "MohitXCode",
  license: "MIT",
  url: "https://mohitxcode.github.io/Dewdrop/",
  repoUrl: "https://github.com/MohitXCode/Dewdrop",
  issuesUrl: "https://github.com/MohitXCode/Dewdrop/issues",
  featureRequestUrl: "https://github.com/MohitXCode/Dewdrop/issues/new/choose",
  discussionsUrl: "https://github.com/MohitXCode/Dewdrop/discussions",
  releasesUrl: "https://github.com/MohitXCode/Dewdrop/releases",
  contributingUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/CONTRIBUTING.md",
  securityUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/SECURITY.md",
  licenseUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/LICENSE",
  docsUrl: "https://github.com/MohitXCode/Dewdrop/tree/main/docs",
  privacyDocUrl: "https://github.com/MohitXCode/Dewdrop/blob/main/PRIVACY.md",
  releaseDownloadUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64-setup.exe",
  releaseExeUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64-setup.exe",
  releaseMsiUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/Dewdrop_0.4.0_x64_en-US.msi",
  releaseNotesUrl: "https://github.com/MohitXCode/Dewdrop/releases/tag/v0.4.0",
  releaseChecksumsUrl:
    "https://github.com/MohitXCode/Dewdrop/releases/download/v0.4.0/checksums.txt",
  releaseExeSize: "2.86 MiB",
  releaseMsiSize: "3.84 MiB",
} as const;

export const WHATS_NEW_FEATURED = [
  {
    id: "widgets",
    eyebrow: "Workspace",
    title: "Multiple Desktop Widgets",
    summary:
      "Keep separate widgets open side by side for Inbox, Work, or Personal—each with its own size, position, window mode, and appearance.",
    image: "screenshots/work-widget.webp",
    alt: "Dewdrop Work list desktop widget showing weekly priorities and tasks",
    width: 318,
    height: 431,
  },
  {
    id: "notes",
    eyebrow: "Capture",
    title: "Sticky Notes",
    summary:
      "Jot down quick thoughts, formatted lists, and interactive checklists in 10 calm color presets. Your notes save automatically and convert into tasks in one click.",
    image: "screenshots/sticky-note.webp",
    alt: "Dewdrop Sticky Note titled Design inspiration with formatted text and checklist",
    width: 278,
    height: 241,
  },
  {
    id: "library",
    eyebrow: "Personalize",
    title: "Personalization & Image Studio",
    summary:
      "Browse 12 curated themes, save favorites, switch entire workspace looks, or import your own PNG, JPG, or WebP background with automatic readability adjustments.",
    image: "screenshots/library.webp",
    alt: "Dewdrop Personalization Library showing curated themes and saved workspaces",
    width: 318,
    height: 411,
  },
] as const;

export const WHATS_NEW_SUPPORTING = [
  {
    title: "Task Links & Attachments",
    summary:
      "Attach website links, local files, and folders by reference—your original files are never copied or moved.",
  },
  {
    title: "Desktop Mode",
    summary:
      "Keep widgets behind your open apps on your desktop wallpaper so they stay visible without getting in the way.",
  },
  {
    title: "Click-through Mode",
    summary:
      "Let mouse clicks pass straight through any widget or note, with instant recovery from the system tray or shortcut.",
  },
  {
    title: "Custom Backgrounds",
    summary:
      "Style any widget with Solid, Gradient, or Glass surfaces and background-only opacity so text stays crisp.",
  },
  {
    title: "Image Studio",
    summary:
      "Crop, pan, blur, and tint your own desktop images while automatically improving text readability.",
  },
  {
    title: "Portable Theme Sharing",
    summary:
      "Share your favorite look as a self-contained .dewtheme file—without sharing tasks or personal file paths.",
  },
] as const;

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
    q: "Is Dewdrop completely free?",
    a: "Yes. Dewdrop is completely free and open source under the MIT License, with no subscriptions, paid tiers, or advertisements.",
    tag: "General",
  },
  {
    q: "Does Dewdrop work offline?",
    a: "Yes. Dewdrop is local-first and offline-first. Managing tasks, Sticky Notes, Focus timers, time tracking, Insights, and themes all work with zero internet connection.",
    tag: "Privacy",
  },
  {
    q: "Where is my data stored?",
    a: "Your tasks, lists, Sticky Notes, focus sessions, and preferences are stored in a local SQLite database inside %APPDATA%\\app.dewdrop.desktop\\. Nothing is uploaded to any server.",
    tag: "Privacy",
  },
  {
    q: "Can I create multiple widgets?",
    a: "Yes. You can open multiple independent desktop widgets side by side, each assigned to its own list or Smart View with separate size, position, and appearance.",
    tag: "Workspace",
  },
  {
    q: "Can I use Sticky Notes?",
    a: "Yes. Dewdrop includes local-first desktop Sticky Notes with bold/italic/underline formatting, checklists, 10 color presets, autosave, and one-click conversion into tasks.",
    tag: "Workspace",
  },
  {
    q: "Can I customize widget backgrounds?",
    a: "Yes. Choose from 12 curated themes or customize Default, Solid, Gradient, Glass, and Image backgrounds via Image Studio—with background-only opacity so text stays readable.",
    tag: "Personalization",
  },
  {
    q: "What is Desktop Mode?",
    a: "Desktop Mode places a widget or Sticky Note at the bottom of the window stack (behind normal application windows) using supported Win32 APIs so it sits calmly on your wallpaper.",
    tag: "Workspace",
  },
  {
    q: "What is Click-through Mode?",
    a: "Click-through Mode lets mouse clicks pass straight through a widget or Sticky Note onto windows underneath, ideal for keeping a reference list visible while working.",
    tag: "Workspace",
  },
  {
    q: "How do I recover an unclickable widget?",
    a: "Use the Windows system tray icon menu (Disable click-through for all windows or Open interactive Settings) or press your configured emergency recovery shortcut.",
    tag: "Workspace",
  },
  {
    q: "Can I back up my tasks and notes?",
    a: "Yes. Open Settings -> Data to export a complete versioned JSON backup (optionally including imported background images) or a readable Markdown export.",
    tag: "Data",
  },
  {
    q: "Can I move my data to another computer?",
    a: "Yes. Export a JSON backup (with background images enabled if you use Image Studio) from Settings -> Data on your old PC and import it on your new Windows PC.",
    tag: "Data",
  },
  {
    q: "Why does Windows display a SmartScreen warning?",
    a: "Current v0.4.0 pre-release installers are unsigned, so Windows SmartScreen may show an unknown-publisher prompt. Verify the SHA-256 checksum from GitHub Releases before installing.",
    tag: "Installation",
  },
  {
    q: "How do I update Dewdrop?",
    a: "Export a safety backup from Settings -> Data, download the newer NSIS (.exe) or MSI (.msi) installer from GitHub Releases, and run it. Your local SQLite database migrates automatically.",
    tag: "Installation",
  },
  {
    q: "Does Dewdrop support macOS or Linux?",
    a: "Dewdrop currently targets 64-bit Windows 10 and Windows 11 (x64) with WebView2. Cross-platform support for macOS and Linux is planned for a future release.",
    tag: "General",
  },
] as const;
