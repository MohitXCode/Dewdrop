import type { AccentColor, ThemeMode } from "@/types/preferences";

export function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function applyVisualPreferences(
  theme: ThemeMode,
  opacity: number,
  accentColor: AccentColor = "sage",
): void {
  if (typeof document === "undefined") {
    return;
  }
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = accentColor;
  document.documentElement.style.setProperty("--dewdrop-opacity", String(opacity));
}
