import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  analyzeImageReadability,
  getCachedBackgroundAssetDataUrl,
  loadBackgroundAssetDataUrl,
} from "@/features/appearance/backgroundAssetCache";
import { resolveBackgroundSurface } from "@/features/appearance/backgroundPresets";
import type { BackgroundConfig } from "@/types/background";
import type { ThemeMode } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

interface BackgroundLayerProps {
  config: BackgroundConfig | null | undefined;
  themeMode: ThemeMode;
  className?: string;
  style?: CSSProperties;
  onMissingAsset?: (assetId: string) => void;
  children: ReactNode;
}

/**
 * Renders Dewdrop's separated background, tint, readability overlay, and sharp foreground content layers.
 * Background layers use `pointer-events-none` so they never intercept clicks or drag interactions,
 * and background opacity never reduces foreground text or control opacity.
 */
export function BackgroundLayer({
  config,
  themeMode,
  className = "",
  style,
  onMissingAsset,
  children,
}: BackgroundLayerProps) {
  const resolvedTheme = resolveTheme(themeMode);
  const assetId = config?.mode === "image" ? (config.imageAssetId ?? null) : null;
  const cachedUrl = assetId ? getCachedBackgroundAssetDataUrl(assetId) : null;
  const [loadedState, setLoadedState] = useState<{ assetId: string; url: string } | null>(null);
  const [missingAssetId, setMissingAssetId] = useState<string | null>(null);
  const [autoTone, setAutoTone] = useState<"light" | "dark">("dark");

  const loadedDataUrl = assetId
    ? (cachedUrl ?? (loadedState?.assetId === assetId ? loadedState.url : null))
    : null;

  useEffect(() => {
    let cancelled = false;
    if (!assetId || cachedUrl) {
      return;
    }
    void loadBackgroundAssetDataUrl(assetId).then((url) => {
      if (cancelled) return;
      if (url) {
        setLoadedState({ assetId, url });
        setMissingAssetId(null);
      } else {
        setMissingAssetId(assetId);
        onMissingAsset?.(assetId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, cachedUrl, onMissingAsset]);

  useEffect(() => {
    let cancelled = false;
    if (!loadedDataUrl || config?.mode !== "image" || config.autoReadability === false) {
      return;
    }
    const timer = window.setTimeout(() => {
      void analyzeImageReadability(loadedDataUrl, {
        fit: config.imageFit,
        aspectRatio: window.innerWidth / Math.max(1, window.innerHeight),
        posX: config.imagePosX,
        posY: config.imagePosY,
        zoom: config.imageZoom,
        brightness: config.imageBrightness,
        contrast: config.imageContrast,
        saturation: config.imageSaturation,
        opacity: config.opacity,
        tintHex: config.imageTint,
        tintOpacity: config.imageTintOpacity,
        blurPx: config.imageBlurPx,
        baseSurfaceHex: resolvedTheme === "dark" ? "#181B20" : "#FFFFFF",
        currentOverlay: config.readabilityOverlay,
      }).then((analysis) => {
        if (!cancelled) {
          setAutoTone(analysis.tone);
        }
      });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    loadedDataUrl,
    resolvedTheme,
    config?.mode,
    config?.autoReadability,
    config?.imageFit,
    config?.imagePosX,
    config?.imagePosY,
    config?.imageZoom,
    config?.imageBrightness,
    config?.imageContrast,
    config?.imageSaturation,
    config?.opacity,
    config?.imageTint,
    config?.imageTintOpacity,
    config?.imageBlurPx,
    config?.readabilityOverlay,
  ]);

  const effectiveConfig =
    config?.mode === "image" && (!assetId || missingAssetId === assetId || !loadedDataUrl)
      ? null
      : config;

  const surface = resolveBackgroundSurface(
    effectiveConfig,
    resolvedTheme,
    effectiveConfig?.mode === "image" ? autoTone : undefined,
  );

  const bgLayerStyle: CSSProperties =
    surface.isImage && loadedDataUrl
      ? {
          ...(surface.backgroundStyle as CSSProperties),
          backgroundImage: `url("${loadedDataUrl}")`,
        }
      : (surface.backgroundStyle as CSSProperties);

  const mergedStyle: CSSProperties = {
    ...(surface.cssVars as CSSProperties),
    ...style,
    ...(surface.isCustom ? { background: "transparent" } : {}),
  };

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={mergedStyle}
      data-bg-mode={effectiveConfig?.mode ?? "default"}
      data-bg-preset={effectiveConfig?.presetId ?? undefined}
      data-bg-missing={missingAssetId ? "true" : undefined}
    >
      {surface.isCustom && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={bgLayerStyle}
          />
          {surface.tintColor !== "transparent" && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0"
              style={{ backgroundColor: surface.tintColor }}
            />
          )}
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
