import type { BackgroundConfig } from "@/types/background";
import type { AccentColor, ThemeMode } from "@/types/preferences";
import type { AppearanceSnapshot } from "@/types/themeLibrary";

let memoryClipboard: AppearanceSnapshot | null = null;
const STORAGE_KEY = "dewdrop.appearance.clipboard.v1";

/**
 * Copies ONLY appearance properties (theme, accent, opacity, backgroundConfig)
 * to the internal application clipboard — never tasks, notes, coordinates, or shortcuts.
 */
export function copyAppearanceSnapshot(snapshot: AppearanceSnapshot): AppearanceSnapshot {
  const sanitized: AppearanceSnapshot = {
    theme: snapshot.theme,
    accentColor: snapshot.accentColor,
    customAccentHex: snapshot.customAccentHex ?? null,
    opacity: snapshot.opacity,
    backgroundConfig: {
      ...snapshot.backgroundConfig,
      gradientStops: snapshot.backgroundConfig.gradientStops
        ? snapshot.backgroundConfig.gradientStops.map((s) => ({ ...s }))
        : undefined,
    },
  };
  memoryClipboard = sanitized;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // ignore storage quota errors
  }
  return sanitized;
}

export function readAppearanceClipboard(): AppearanceSnapshot | null {
  if (memoryClipboard) return memoryClipboard;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AppearanceSnapshot>;
      if (parsed && parsed.backgroundConfig && typeof parsed.opacity === "number") {
        memoryClipboard = {
          theme: (parsed.theme as ThemeMode) ?? "system",
          accentColor: (parsed.accentColor as AccentColor) ?? "sage",
          customAccentHex: parsed.customAccentHex ?? null,
          opacity: parsed.opacity,
          backgroundConfig: parsed.backgroundConfig as BackgroundConfig,
        };
        return memoryClipboard;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function clearAppearanceClipboard(): void {
  memoryClipboard = null;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}
