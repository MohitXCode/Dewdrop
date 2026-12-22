import type { AccentColor, AppPreferences, ThemeMode } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";

export function resolveEffectivePreferences(
  global: AppPreferences,
  widget?: DesktopWidget | null,
): AppPreferences {
  if (!widget) return global;
  const theme: ThemeMode =
    widget.themeOverride === "light" ||
    widget.themeOverride === "dark" ||
    widget.themeOverride === "system"
      ? widget.themeOverride
      : global.theme;
  let accentColor = global.accentColor;
  let customAccentColor = global.customAccentColor;
  if (widget.accentOverride) {
    const trimmed = widget.accentOverride.trim();
    if (trimmed.startsWith("#")) {
      customAccentColor = trimmed.toUpperCase();
    } else if (["sage", "sky", "sand", "slate"].includes(trimmed.toLowerCase())) {
      accentColor = trimmed.toLowerCase() as AccentColor;
      customAccentColor = null;
    }
  }
  return {
    ...global,
    theme,
    accentColor,
    customAccentColor,
    opacity: widget.opacityOverride ?? global.opacity,
    alwaysOnTop: widget.alwaysOnTop,
    showCompleted: widget.showCompleted,
    selectedListId: widget.listId ?? global.selectedListId,
  };
}

export function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return null;
  }
  return trimmed.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

function contrastBetween(l1: number, l2: number): number {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function pickAccessibleContrast(primaryLum: number, hoverLum: number): string {
  const candidates = [
    { hex: "#FFFFFF", lum: 1.0 },
    { hex: "#16181D", lum: relativeLuminance({ r: 0x16, g: 0x18, b: 0x1d }) },
    { hex: "#000000", lum: 0.0 },
  ];

  for (const c of candidates) {
    if (contrastBetween(primaryLum, c.lum) >= 4.5 && contrastBetween(hoverLum, c.lum) >= 4.5) {
      return c.hex;
    }
  }

  // Fallback to the highest-contrast extreme (#FFFFFF or #000000) on primary.
  const whitePrimary = contrastBetween(primaryLum, 1.0);
  const blackPrimary = contrastBetween(primaryLum, 0.0);
  return whitePrimary >= blackPrimary ? "#FFFFFF" : "#000000";
}

export function deriveCustomAccentTokens(
  hex: string,
  resolvedTheme: "light" | "dark",
): { primary: string; hover: string; soft: string; contrast: string } | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;

  // Clamp extreme luminance so controls never disappear against light or dark surfaces.
  const lum = relativeLuminance(rgb);
  let { r, g, b } = rgb;
  if (resolvedTheme === "light" && lum > 0.68) {
    const factor = 0.45;
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  } else if (resolvedTheme === "dark" && lum < 0.08) {
    r = Math.min(255, r + 90);
    g = Math.min(255, g + 90);
    b = Math.min(255, b + 90);
  }

  const primary = `#${[r, g, b]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
  const primaryLum = relativeLuminance({ r, g, b });

  let hoverRgb =
    resolvedTheme === "dark"
      ? { r: Math.min(255, r + 20), g: Math.min(255, g + 20), b: Math.min(255, b + 20) }
      : { r: Math.max(0, r - 22), g: Math.max(0, g - 22), b: Math.max(0, b - 22) };
  let hoverLum = relativeLuminance(hoverRgb);
  let contrast = pickAccessibleContrast(primaryLum, hoverLum);

  // If hover crossed the 4.5:1 boundary away from contrast, shift hover in the opposite direction.
  const contrastLum =
    contrast === "#FFFFFF"
      ? 1.0
      : contrast === "#000000"
        ? 0.0
        : relativeLuminance({ r: 0x16, g: 0x18, b: 0x1d });
  if (contrastBetween(hoverLum, contrastLum) < 4.5) {
    hoverRgb =
      contrast === "#FFFFFF"
        ? { r: Math.max(0, r - 24), g: Math.max(0, g - 24), b: Math.max(0, b - 24) }
        : { r: Math.min(255, r + 24), g: Math.min(255, g + 24), b: Math.min(255, b + 24) };
    hoverLum = relativeLuminance(hoverRgb);
    contrast = pickAccessibleContrast(primaryLum, hoverLum);
  }

  const hover = `#${[hoverRgb.r, hoverRgb.g, hoverRgb.b]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
  const soft = `rgba(${r}, ${g}, ${b}, ${resolvedTheme === "dark" ? 0.18 : 0.14})`;

  return { primary, hover, soft, contrast };
}

export function applyVisualPreferences(prefs: AppPreferences): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  const resolved = resolveTheme(prefs.theme);
  root.dataset.theme = resolved;
  root.dataset.preset = prefs.themePreset;
  root.dataset.accent = prefs.accentColor;
  root.dataset.material = prefs.backgroundMaterial;
  root.dataset.radius = prefs.cornerRadius;
  root.dataset.font = prefs.fontFamily;
  root.dataset.fontSize = prefs.fontSize;
  root.dataset.density = prefs.taskDensity;
  root.dataset.motion = prefs.reduceMotion ? "reduced" : "normal";
  root.style.setProperty("--dewdrop-opacity", String(prefs.opacity));

  const custom = prefs.customAccentColor
    ? deriveCustomAccentTokens(prefs.customAccentColor, resolved)
    : null;

  if (custom) {
    root.style.setProperty("--accent-primary", custom.primary);
    root.style.setProperty("--accent-primary-hover", custom.hover);
    root.style.setProperty("--accent-soft", custom.soft);
    root.style.setProperty("--accent-contrast", custom.contrast);
  } else {
    root.style.removeProperty("--accent-primary");
    root.style.removeProperty("--accent-primary-hover");
    root.style.removeProperty("--accent-soft");
    root.style.removeProperty("--accent-contrast");
  }
}
