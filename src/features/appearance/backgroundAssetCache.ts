import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "@/services/dewdropService";

const dataUrlCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string | null>>();

export function seedBackgroundAssetCache(assetId: string, dataUrl: string): void {
  dataUrlCache.set(assetId, dataUrl);
}

export function getCachedBackgroundAssetDataUrl(assetId: string): string | null {
  return dataUrlCache.get(assetId) ?? null;
}

export function evictBackgroundAssetCache(assetId: string): void {
  dataUrlCache.delete(assetId);
}

export async function loadBackgroundAssetDataUrl(assetId: string): Promise<string | null> {
  const cached = dataUrlCache.get(assetId);
  if (cached) return cached;

  const existingPromise = inFlightLoads.get(assetId);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<string | null> => {
    if (!isTauriRuntime()) {
      return null;
    }
    try {
      const url = await invoke<string>("get_background_asset_data_url", { assetId });
      dataUrlCache.set(assetId, url);
      return url;
    } catch {
      return null;
    } finally {
      inFlightLoads.delete(assetId);
    }
  })();

  inFlightLoads.set(assetId, promise);
  return promise;
}

export interface ImageReadabilityAnalysis {
  tone: "light" | "dark";
  recommendedOverlay: number;
  meanLuminance: number;
  minLuminance: number;
  maxLuminance: number;
  estimatedMinContrast: number;
  lowContrastWarning: boolean;
}

function srgbChannelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function contrastRatio(l1: number, l2: number): number {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Computes foreground tone, recommended overlay strength, and worst-case contrast
 * from an array of sampled sRGB luminance values [0..1] in the visible image region.
 */
export function evaluateLuminanceSamples(
  samples: number[],
  currentOverlay: number,
  brightness = 1,
): ImageReadabilityAnalysis {
  if (samples.length === 0) {
    return {
      tone: "dark",
      recommendedOverlay: 0.35,
      meanLuminance: 0.25,
      minLuminance: 0.1,
      maxLuminance: 0.5,
      estimatedMinContrast: 4.5,
      lowContrastWarning: false,
    };
  }
  let sum = 0;
  let minL = 1;
  let maxL = 0;
  for (const raw of samples) {
    const l = Math.max(0, Math.min(1, raw * brightness));
    sum += l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  const meanLuminance = sum / samples.length;
  const tone: "light" | "dark" = meanLuminance > 0.52 ? "light" : "dark";
  const fgLum = tone === "dark" ? 0.9 : 0.025; // #F2F5F8 vs #161B1D
  const scrimTargetLum = tone === "dark" ? 0.008 : 0.98;
  const worstBgLum = tone === "dark" ? maxL : minL;

  const evalWithOverlay = (ov: number) => {
    const blended = worstBgLum * (1 - ov) + scrimTargetLum * ov;
    return contrastRatio(fgLum, blended);
  };

  let recommendedOverlay = 0.2;
  for (let ov = 0.1; ov <= 0.7; ov += 0.05) {
    if (evalWithOverlay(ov) >= 4.5) {
      recommendedOverlay = Math.round(ov * 100) / 100;
      break;
    }
    recommendedOverlay = 0.7;
  }

  const estimatedMinContrast = Math.round(evalWithOverlay(currentOverlay) * 100) / 100;
  return {
    tone,
    recommendedOverlay,
    meanLuminance,
    minLuminance: minL,
    maxLuminance: maxL,
    estimatedMinContrast,
    lowContrastWarning: estimatedMinContrast < 4.5,
  };
}

/**
 * Samples the visible image region locally on a 32x32 offscreen canvas (no network calls).
 */
export async function analyzeImageReadability(
  dataUrl: string,
  options: {
    posX?: number;
    posY?: number;
    zoom?: number;
    brightness?: number;
    currentOverlay?: number;
  },
): Promise<ImageReadabilityAnalysis> {
  if (typeof document === "undefined") {
    return evaluateLuminanceSamples([], options.currentOverlay ?? 0.35, options.brightness ?? 1);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35));
          return;
        }
        const zoom = Math.max(1, Math.min(2.5, options.zoom ?? 1));
        const px = Math.max(0, Math.min(100, options.posX ?? 50)) / 100;
        const py = Math.max(0, Math.min(100, options.posY ?? 50)) / 100;
        const sw = img.width / zoom;
        const sh = img.height / zoom;
        const sx = (img.width - sw) * px;
        const sy = (img.height - sh) * py;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const samples: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = srgbChannelToLinear(data[i] ?? 0);
          const g = srgbChannelToLinear(data[i + 1] ?? 0);
          const b = srgbChannelToLinear(data[i + 2] ?? 0);
          samples.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
        }
        resolve(
          evaluateLuminanceSamples(
            samples,
            options.currentOverlay ?? 0.35,
            options.brightness ?? 1,
          ),
        );
      } catch {
        resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35));
      }
    };
    img.onerror = () => resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35));
    img.src = dataUrl;
  });
}
