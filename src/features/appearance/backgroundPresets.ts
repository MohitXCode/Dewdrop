import type { BackgroundConfig, CuratedBackgroundPreset } from "@/types/background";
import { deriveCustomAccentTokens, normalizeHexColor } from "@/utils/theme";

export const CURATED_BACKGROUND_PRESETS: CuratedBackgroundPreset[] = [
  {
    id: "morning-dew",
    label: "Morning Dew",
    tone: "light",
    accentHex: "#467A6B",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "morning-dew",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#F2F7F5", position: 0 },
        { color: "#E4EFEA", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "forest-mist",
    label: "Forest Mist",
    tone: "dark",
    accentHex: "#76A396",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "forest-mist",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#141F1C", position: 0 },
        { color: "#1E322C", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0.04,
    },
  },
  {
    id: "midnight-sky",
    label: "Midnight Sky",
    tone: "dark",
    accentHex: "#6FA8DC",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "midnight-sky",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#0F1624", position: 0 },
        { color: "#1B2740", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0.06,
    },
  },
  {
    id: "lavender-bloom",
    label: "Lavender Bloom",
    tone: "light",
    accentHex: "#7E57C2",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "lavender-bloom",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#F5F2FA", position: 0 },
        { color: "#EAE3F5", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "ocean-breeze",
    label: "Ocean Breeze",
    tone: "light",
    accentHex: "#2B7A9B",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "ocean-breeze",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#EFF7FA", position: 0 },
        { color: "#DCEEF5", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "rose-quartz",
    label: "Rose Quartz",
    tone: "light",
    accentHex: "#B85C6F",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "rose-quartz",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#FBF3F4", position: 0 },
        { color: "#F4E2E5", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "warm-sand",
    label: "Warm Sand",
    tone: "light",
    accentHex: "#A67546",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "warm-sand",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#FBF7F0", position: 0 },
        { color: "#F2E9D8", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "arctic-frost",
    label: "Arctic Frost",
    tone: "light",
    accentHex: "#3B7CA5",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "arctic-frost",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#F3F8FC", position: 0 },
        { color: "#E3EEF7", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "matcha",
    label: "Matcha",
    tone: "light",
    accentHex: "#557A46",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "matcha",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#F4F7EE", position: 0 },
        { color: "#E5ECD9", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0,
    },
  },
  {
    id: "sunset-glow",
    label: "Sunset Glow",
    tone: "dark",
    accentHex: "#E08B67",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "sunset-glow",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#24171C", position: 0 },
        { color: "#3A2125", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0.06,
    },
  },
  {
    id: "graphite",
    label: "Graphite",
    tone: "dark",
    accentHex: "#8FA3B0",
    config: {
      version: 1,
      mode: "gradient",
      presetId: "graphite",
      gradientKind: "linear",
      gradientAngle: 155,
      gradientStops: [
        { color: "#181A1E", position: 0 },
        { color: "#22262C", position: 100 },
      ],
      opacity: 0.96,
      readabilityOverlay: 0.04,
    },
  },
  {
    id: "cloud-glass",
    label: "Cloud Glass",
    tone: "light",
    accentHex: "#467A6B",
    config: {
      version: 1,
      mode: "glass",
      presetId: "cloud-glass",
      glassTint: "#F4F8F6",
      glassBlurPx: 14,
      opacity: 0.84,
      readabilityOverlay: 0.16,
    },
  },
];

export const CURATED_SOLID_SWATCHES = [
  "#F8FAF9",
  "#EAF1EE",
  "#FBF7F0",
  "#F3F0F9",
  "#EFF6FA",
  "#181B20",
  "#14201C",
  "#141C2B",
];

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex) ?? "#FFFFFF";
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0);
}

export function measureWcagContrast(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function blendHexOver(fgHex: string, bgHex: string, alpha: number): string {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  const a = Math.max(0, Math.min(1, alpha));
  const r = Math.round(fg.r * a + bg.r * (1 - a));
  const g = Math.round(fg.g * a + bg.g * (1 - a));
  const b = Math.round(fg.b * a + bg.b * (1 - a));
  return `#${[r, g, b]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

export function getPresetById(id?: string | null): CuratedBackgroundPreset | undefined {
  if (!id) return undefined;
  return CURATED_BACKGROUND_PRESETS.find((p) => p.id === id);
}

export function resolveRepresentativeHex(
  config: BackgroundConfig,
  resolvedTheme: "light" | "dark",
): string {
  if (config.mode === "solid") {
    return (
      normalizeHexColor(config.solidColor ?? "") ??
      (resolvedTheme === "dark" ? "#181A1E" : "#F8FAF9")
    );
  }
  if (config.mode === "gradient" && config.gradientStops && config.gradientStops.length >= 2) {
    return normalizeHexColor(config.gradientStops[0]?.color ?? "") ?? "#F2F7F5";
  }
  if (config.mode === "glass") {
    return (
      normalizeHexColor(config.glassTint ?? "") ??
      (resolvedTheme === "dark" ? "#1B2026" : "#F4F8F6")
    );
  }
  return resolvedTheme === "dark" ? "#121418" : "#FBFCFD";
}

export interface ResolvedBackgroundSurface {
  isCustom: boolean;
  isImage: boolean;
  tone: "light" | "dark";
  backgroundStyle: Record<string, string | number | undefined>;
  tintColor: string;
  overlayColor: string;
  cssVars: Record<string, string>;
}

export function resolveBackgroundSurface(
  config: BackgroundConfig | null | undefined,
  resolvedTheme: "light" | "dark",
  imageToneOverride?: "light" | "dark",
): ResolvedBackgroundSurface {
  if (!config || config.mode === "default") {
    return {
      isCustom: false,
      isImage: false,
      tone: resolvedTheme,
      backgroundStyle: {},
      tintColor: "transparent",
      overlayColor: "transparent",
      cssVars: {},
    };
  }

  const preset = getPresetById(config.presetId);
  const repHex = resolveRepresentativeHex(config, resolvedTheme);
  const lum = relativeLuminance(repHex);
  const tone: "light" | "dark" =
    config.mode === "image"
      ? (imageToneOverride ?? "dark")
      : (preset?.tone ?? (lum < 0.35 ? "dark" : "light"));

  const opacity = Math.max(0.25, Math.min(1, config.opacity));
  const overlayAlpha = Math.max(0, Math.min(0.75, config.readabilityOverlay));

  let backgroundStyle: Record<string, string | number | undefined> = {};
  let tintColor = "transparent";

  if (config.mode === "image") {
    const posX = Math.max(0, Math.min(100, config.imagePosX ?? 50));
    const posY = Math.max(0, Math.min(100, config.imagePosY ?? 50));
    const zoom = Math.max(1, Math.min(2.5, config.imageZoom ?? 1));
    const blur = Math.max(0, Math.min(24, config.imageBlurPx ?? 0));
    const brightness = Math.max(0.5, Math.min(1.5, config.imageBrightness ?? 1));
    const contrast = Math.max(0.5, Math.min(1.5, config.imageContrast ?? 1));
    const saturation = Math.max(0, Math.min(1.5, config.imageSaturation ?? 1));
    const fit = config.imageFit ?? "cover";

    const filterParts: string[] = [];
    if (blur > 0) filterParts.push(`blur(${blur}px)`);
    if (brightness !== 1) filterParts.push(`brightness(${brightness})`);
    if (contrast !== 1) filterParts.push(`contrast(${contrast})`);
    if (saturation !== 1) filterParts.push(`saturate(${saturation})`);

    backgroundStyle = {
      backgroundPosition: `${posX}% ${posY}%`,
      backgroundRepeat: fit === "tile" ? "repeat" : "no-repeat",
      backgroundSize:
        fit === "contain"
          ? "contain"
          : fit === "stretch"
            ? "100% 100%"
            : fit === "tile"
              ? `${Math.round(260 / zoom)}px`
              : "cover",
      transform:
        fit === "cover" && zoom > 1
          ? `scale(${zoom})`
          : fit === "cover" && blur > 0
            ? "scale(1.06)"
            : undefined,
      transformOrigin: `${posX}% ${posY}%`,
      filter: filterParts.length > 0 ? filterParts.join(" ") : undefined,
      opacity,
    };

    const tintHex = normalizeHexColor(config.imageTint ?? "");
    const tintAlpha = Math.max(0, Math.min(0.65, config.imageTintOpacity ?? 0));
    if (tintHex && tintAlpha > 0) {
      const rgb = hexToRgb(tintHex);
      tintColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${tintAlpha})`;
    }
  } else if (config.mode === "solid") {
    const rgb = hexToRgb(repHex);
    backgroundStyle = {
      backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`,
    };
  } else if (config.mode === "gradient") {
    const stops = (
      config.gradientStops ?? [
        { color: "#F2F7F5", position: 0 },
        { color: "#E4EFEA", position: 100 },
      ]
    )
      .map((s) => {
        const rgb = hexToRgb(s.color);
        return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity}) ${s.position}%`;
      })
      .join(", ");
    const angle = config.gradientAngle ?? 155;
    const bgImage =
      config.gradientKind === "radial"
        ? `radial-gradient(circle at 30% 25%, ${stops})`
        : `linear-gradient(${angle}deg, ${stops})`;
    backgroundStyle = { backgroundImage: bgImage };
  } else if (config.mode === "glass") {
    const rgb = hexToRgb(repHex);
    const blurPx = Math.max(0, Math.min(24, config.glassBlurPx ?? 14));
    backgroundStyle = {
      backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`,
      backdropFilter: blurPx > 0 ? `blur(${blurPx}px) saturate(135%)` : undefined,
      WebkitBackdropFilter: blurPx > 0 ? `blur(${blurPx}px) saturate(135%)` : undefined,
    };
  }

  const overlayBase = tone === "dark" ? "10, 13, 18" : "255, 255, 255";
  const overlayColor = overlayAlpha > 0 ? `rgba(${overlayBase}, ${overlayAlpha})` : "transparent";

  const cssVars: Record<string, string> =
    tone === "dark"
      ? {
          "--text-primary": "#F2F5F8",
          "--text-secondary": "#C5CDD8",
          "--text-muted": "#A3AEBC",
          "--text-completed": "#96A2B2",
          "--surface-row": "rgba(255, 255, 255, 0.08)",
          "--surface-elevated": "rgba(24, 28, 35, 0.84)",
          "--surface-hover": "rgba(255, 255, 255, 0.11)",
          "--border-subtle": "rgba(255, 255, 255, 0.14)",
          "--border-strong": "rgba(255, 255, 255, 0.28)",
        }
      : {
          "--text-primary": "#161B1D",
          "--text-secondary": "#434B52",
          "--text-muted": "#505860",
          "--text-completed": "#565E66",
          "--surface-row": "rgba(22, 27, 29, 0.055)",
          "--surface-elevated": "rgba(255, 255, 255, 0.82)",
          "--surface-hover": "rgba(22, 27, 29, 0.08)",
          "--border-subtle": "rgba(22, 27, 29, 0.11)",
          "--border-strong": "rgba(22, 27, 29, 0.24)",
        };

  if (preset) {
    const accent = deriveCustomAccentTokens(preset.accentHex, tone);
    if (accent) {
      cssVars["--accent-primary"] = accent.primary;
      cssVars["--accent-primary-hover"] = accent.hover;
      cssVars["--accent-soft"] = accent.soft;
      cssVars["--accent-contrast"] = accent.contrast;
    }
  }

  return {
    isCustom: true,
    isImage: config.mode === "image",
    tone,
    backgroundStyle,
    tintColor,
    overlayColor,
    cssVars,
  };
}

export function createDefaultImageConfig(assetId: string): BackgroundConfig {
  return {
    version: 1,
    mode: "image",
    imageAssetId: assetId,
    imageFit: "cover",
    imagePosX: 50,
    imagePosY: 50,
    imageZoom: 1,
    imageBlurPx: 0,
    imageBrightness: 1,
    imageContrast: 1,
    imageSaturation: 1,
    imageTint: null,
    imageTintOpacity: 0,
    autoReadability: true,
    opacity: 1,
    readabilityOverlay: 0.25,
  };
}
