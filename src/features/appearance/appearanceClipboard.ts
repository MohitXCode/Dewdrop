import { emit, listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "@/services/dewdropService";
import type { BackgroundConfig, BackgroundMode } from "@/types/background";
import type { AccentColor, ThemeMode } from "@/types/preferences";
import type { AppearanceSnapshot } from "@/types/themeLibrary";

let memoryClipboard: AppearanceSnapshot | null = null;
const STORAGE_KEY = "dewdrop.appearance.clipboard.v1";

const VALID_THEMES = new Set<ThemeMode>(["light", "dark", "system"]);
const VALID_ACCENTS = new Set<AccentColor>(["sage", "sky", "sand", "slate"]);
const VALID_BG_MODES = new Set<BackgroundMode>(["default", "solid", "gradient", "glass", "image"]);

function sanitizeClipboardSnapshot(raw: unknown): AppearanceSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const bgRaw = obj.backgroundConfig as Record<string, unknown> | undefined;
  if (!bgRaw || typeof bgRaw !== "object" || !VALID_BG_MODES.has(bgRaw.mode as BackgroundMode)) {
    return null;
  }
  const opacity =
    typeof obj.opacity === "number" && Number.isFinite(obj.opacity) ? obj.opacity : 0.92;
  if (opacity < 0.25 || opacity > 1.0) return null;

  const theme: ThemeMode = VALID_THEMES.has(obj.theme as ThemeMode)
    ? (obj.theme as ThemeMode)
    : "system";
  const accentColor: AccentColor = VALID_ACCENTS.has(obj.accentColor as AccentColor)
    ? (obj.accentColor as AccentColor)
    : "sage";
  const customAccentHex =
    typeof obj.customAccentHex === "string" && /^#[0-9a-fA-F]{6}$/.test(obj.customAccentHex.trim())
      ? obj.customAccentHex.trim().toUpperCase()
      : null;

  const bg = bgRaw as unknown as BackgroundConfig;
  const cleanBg: BackgroundConfig = {
    ...bg,
    gradientStops: Array.isArray(bg.gradientStops)
      ? bg.gradientStops.map((s) => ({ ...s }))
      : undefined,
  };

  return {
    theme,
    accentColor,
    customAccentHex,
    opacity,
    backgroundConfig: cleanBg,
  };
}

/**
 * Copies ONLY appearance properties (theme, accent, opacity, backgroundConfig)
 * to the shared cross-window clipboard — never tasks, notes, coordinates, or shortcuts.
 */
export function copyAppearanceSnapshot(snapshot: AppearanceSnapshot): AppearanceSnapshot {
  const sanitized = sanitizeClipboardSnapshot(snapshot) ?? {
    theme: "system",
    accentColor: "sage",
    customAccentHex: null,
    opacity: 0.92,
    backgroundConfig: { version: 1, mode: "default", opacity: 0.92, readabilityOverlay: 0 },
  };
  memoryClipboard = sanitized;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // ignore storage quota errors
  }
  if (isTauriRuntime()) {
    void emit("dewdrop://appearance-clipboard-changed", {}).catch(() => {});
  }
  return sanitized;
}

/**
 * Reads shared storage BEFORE memoryClipboard so a copy in another window is always observed.
 */
export function readAppearanceClipboard(): AppearanceSnapshot | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = sanitizeClipboardSnapshot(JSON.parse(raw));
        if (parsed) {
          memoryClipboard = parsed;
          return parsed;
        }
      } else {
        memoryClipboard = null;
        return null;
      }
    }
  } catch {
    // fallback to memoryClipboard if localStorage is unavailable
  }
  return memoryClipboard;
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
  if (isTauriRuntime()) {
    void emit("dewdrop://appearance-clipboard-changed", {}).catch(() => {});
  }
}

export function subscribeAppearanceClipboard(onChange: (available: boolean) => void): () => void {
  const handler = () => {
    onChange(Boolean(readAppearanceClipboard()));
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handler);
  }
  let unlisten: (() => void) | undefined;
  if (isTauriRuntime()) {
    void listen("dewdrop://appearance-clipboard-changed", handler).then((fn) => {
      unlisten = fn;
    });
  }
  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handler);
    }
    unlisten?.();
  };
}
