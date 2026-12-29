import { Color, MeshPhysicalMaterial } from "three";
import type { AccentColor, ThemePreset } from "@/types/preferences";
import type { StudioTheme } from "./studioLighting";

export interface ResolvedPalette {
  surfaceHex: string;
  elevatedHex: string;
  rowHex: string;
  borderHex: string;
  textHex: string;
  mutedHex: string;
  accentHex: string;
  accentSoftHex: string;
  accentContrastHex: string;
  isDarkSurface: boolean;
}

const ACCENT_MAP: Record<
  AccentColor,
  { light: string; dark: string; softLight: string; softDark: string }
> = {
  sage: { light: "#467a6b", dark: "#92c5b4", softLight: "#e3eee9", softDark: "#243832" },
  sky: { light: "#4b7f9e", dark: "#8dbdd9", softLight: "#e4eef4", softDark: "#1f323d" },
  sand: { light: "#8c704b", dark: "#d4b489", softLight: "#f1ebe1", softDark: "#362d20" },
  slate: { light: "#596370", dark: "#a6b0bd", softLight: "#e9ecf0", softDark: "#282c33" },
};

const PRESET_MAP: Record<
  ThemePreset,
  {
    lightBg: string;
    darkBg: string;
    lightRow: string;
    darkRow: string;
    lightText: string;
    darkText: string;
  }
> = {
  dewdrop: {
    lightBg: "#fbfcfd",
    darkBg: "#1e2421",
    lightRow: "#f3f6f5",
    darkRow: "#28302c",
    lightText: "#202124",
    darkText: "#eef2f0",
  },
  midnight: {
    lightBg: "#1e293b",
    darkBg: "#0f172a",
    lightRow: "#283549",
    darkRow: "#1a253d",
    lightText: "#f1f5f9",
    darkText: "#f1f5f9",
  },
  lavender: {
    lightBg: "#f5f3ff",
    darkBg: "#261f3b",
    lightRow: "#ebe7fb",
    darkRow: "#32294d",
    lightText: "#231c38",
    darkText: "#f2efff",
  },
  ocean: {
    lightBg: "#e8f3f7",
    darkBg: "#162a33",
    lightRow: "#dcebf0",
    darkRow: "#203945",
    lightText: "#133240",
    darkText: "#e5f2f7",
  },
  forest: {
    lightBg: "#1f332a",
    darkBg: "#16261f",
    lightRow: "#2a4237",
    darkRow: "#20352c",
    lightText: "#ecf5f0",
    darkText: "#ecf5f0",
  },
  rose: {
    lightBg: "#fff1f2",
    darkBg: "#331b21",
    lightRow: "#ffe4e7",
    darkRow: "#42242c",
    lightText: "#3b1720",
    darkText: "#ffeef0",
  },
  sand: {
    lightBg: "#faf5eb",
    darkBg: "#2c241b",
    lightRow: "#f1e8d9",
    darkRow: "#3a3025",
    lightText: "#2e2418",
    darkText: "#f7efe4",
  },
  graphite: {
    lightBg: "#f1f3f5",
    darkBg: "#202327",
    lightRow: "#e5e8ec",
    darkRow: "#2b2f35",
    lightText: "#1d2024",
    darkText: "#edf0f3",
  },
};

export function resolveOnboardingPalette(
  theme: StudioTheme,
  accent: AccentColor,
  preset: ThemePreset,
): ResolvedPalette {
  const p = PRESET_MAP[preset] ?? PRESET_MAP.dewdrop;
  const a = ACCENT_MAP[accent] ?? ACCENT_MAP.sage;
  const isDarkSurface = theme === "dark" || preset === "midnight" || preset === "forest";
  return {
    surfaceHex: theme === "dark" ? p.darkBg : p.lightBg,
    elevatedHex: isDarkSurface ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.85)",
    rowHex: theme === "dark" ? p.darkRow : p.lightRow,
    borderHex: isDarkSurface ? "rgba(255,255,255,0.14)" : "rgba(32,33,36,0.12)",
    textHex: theme === "dark" ? p.darkText : p.lightText,
    mutedHex: isDarkSurface ? "#a8b0ba" : "#5c626b",
    accentHex: isDarkSurface ? a.dark : a.light,
    accentSoftHex: isDarkSurface ? a.softDark : a.softLight,
    accentContrastHex: isDarkSurface ? "#14201c" : "#ffffff",
    isDarkSurface,
  };
}

/** Satin Sage Enamel material matching Product Polish #01. */
export function createSatinSageMaterial(theme: StudioTheme): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: new Color(theme === "dark" ? "#447C6B" : "#366758"),
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14,
    ior: 1.5,
    reflectivity: 0.78,
    sheen: 0.28,
    sheenRoughness: 0.4,
    sheenColor: new Color(theme === "dark" ? "#A8D5C6" : "#96c4b5"),
    envMapIntensity: theme === "dark" ? 0.62 : 0.72,
  });
}

/** Soft-touch ceramic / frosted body material for physical UI slabs. */
export function createCeramicSlabMaterial(colorHex: string, isDark: boolean): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: new Color(colorHex),
    roughness: isDark ? 0.36 : 0.3,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    ior: 1.48,
    reflectivity: 0.55,
    envMapIntensity: isDark ? 0.45 : 0.55,
  });
}

/** Soft-touch sculpted keycap material. */
export function createKeycapMaterial(
  isDark: boolean,
  isAccent = false,
  accentHex = "#467a6b",
): MeshPhysicalMaterial {
  const baseColor = isAccent ? accentHex : isDark ? "#282c34" : "#f3f4f6";
  return new MeshPhysicalMaterial({
    color: new Color(baseColor),
    roughness: isAccent ? 0.28 : 0.38,
    metalness: 0.03,
    clearcoat: isAccent ? 0.6 : 0.28,
    clearcoatRoughness: 0.24,
    ior: 1.48,
    envMapIntensity: isDark ? 0.5 : 0.6,
  });
}
