import type { CSSProperties, ReactNode } from "react";
import { resolveBackgroundSurface } from "@/features/appearance/backgroundPresets";
import type { BackgroundConfig } from "@/types/background";
import { resolveTheme } from "@/utils/theme";
import type { ThemeMode } from "@/types/preferences";

interface BackgroundLayerProps {
  config: BackgroundConfig | null | undefined;
  themeMode: ThemeMode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Renders Dewdrop's separated background, readability overlay, and sharp foreground content layers.
 * Background layers use `pointer-events-none` so they never intercept clicks or drag interactions,
 * and background opacity never reduces foreground text or control opacity.
 */
export function BackgroundLayer({
  config,
  themeMode,
  className = "",
  style,
  children,
}: BackgroundLayerProps) {
  const resolvedTheme = resolveTheme(themeMode);
  const surface = resolveBackgroundSurface(config, resolvedTheme);
  const mergedStyle: CSSProperties = {
    ...(surface.cssVars as CSSProperties),
    ...style,
    ...(surface.isCustom ? { background: "transparent" } : {}),
  };

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={mergedStyle}
      data-bg-mode={config?.mode ?? "default"}
      data-bg-preset={config?.presetId ?? undefined}
    >
      {surface.isCustom && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={surface.backgroundStyle as CSSProperties}
          />
          {surface.overlayColor !== "transparent" && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0"
              style={{ backgroundColor: surface.overlayColor }}
            />
          )}
        </>
      )}
      <div className="relative z-10 flex h-full w-full flex-col overflow-hidden">{children}</div>
    </div>
  );
}
