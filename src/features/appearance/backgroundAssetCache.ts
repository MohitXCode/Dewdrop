import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "@/services/dewdropService";

const MAX_DATA_URL_CACHE_ENTRIES = 12;
const MAX_READABILITY_CACHE_ENTRIES = 48;
const dataUrlCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string | null>>();
const readabilityCache = new Map<string, ImageReadabilityAnalysis>();

function setBoundedReadabilityCache(key: string, analysis: ImageReadabilityAnalysis): void {
  if (readabilityCache.has(key)) {
    readabilityCache.delete(key);
  }
  readabilityCache.set(key, analysis);
  while (readabilityCache.size > MAX_READABILITY_CACHE_ENTRIES) {
    const oldestKey = readabilityCache.keys().next().value;
    if (oldestKey === undefined) break;
    readabilityCache.delete(oldestKey);
  }
}

function setBoundedCache(assetId: string, dataUrl: string): void {
  if (dataUrlCache.has(assetId)) {
    dataUrlCache.delete(assetId);
  }
  dataUrlCache.set(assetId, dataUrl);
  while (dataUrlCache.size > MAX_DATA_URL_CACHE_ENTRIES) {
    const oldestKey = dataUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    dataUrlCache.delete(oldestKey);
  }
}

export function seedBackgroundAssetCache(assetId: string, dataUrl: string): void {
  setBoundedCache(assetId, dataUrl);
}

export function getCachedBackgroundAssetDataUrl(assetId: string): string | null {
  const hit = dataUrlCache.get(assetId);
  if (!hit) return null;
  // Refresh LRU order
  dataUrlCache.delete(assetId);
  dataUrlCache.set(assetId, hit);
  return hit;
}

export function evictBackgroundAssetCache(assetId: string): void {
  dataUrlCache.delete(assetId);
}

export function getBackgroundAssetCacheSize(): number {
  return dataUrlCache.size;
}

export async function createThumbnailDataUrl(dataUrl: string, maxPx = 72): Promise<string> {
  if (typeof document === "undefined") return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(maxPx / Math.max(1, img.width), maxPx / Math.max(1, img.height), 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function loadBackgroundAssetDataUrl(assetId: string): Promise<string | null> {
  const cached = getCachedBackgroundAssetDataUrl(assetId);
  if (cached) return cached;

  const existingPromise = inFlightLoads.get(assetId);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<string | null> => {
    if (!isTauriRuntime()) {
      return null;
    }
    try {
      const url = await invoke<string>("get_background_asset_data_url", { assetId });
      setBoundedCache(assetId, url);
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

export interface ReadabilityEvaluationOptions {
  brightness?: number;
  contrast?: number;
  saturation?: number;
  opacity?: number;
  tintHex?: string | null;
  tintOpacity?: number;
  blurPx?: number;
  baseSurfaceHex?: string;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [248, 250, 249];
}

function rgbToRelativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

/**
 * Computes foreground tone, recommended overlay strength, and estimated minimum contrast
 * from an array of sampled luminance values [0..1] in the visible rendered region.
 */
export function evaluateLuminanceSamples(
  samples: number[],
  currentOverlay: number,
  brightnessOrOptions: number | ReadabilityEvaluationOptions = 1,
): ImageReadabilityAnalysis {
  const opts: ReadabilityEvaluationOptions =
    typeof brightnessOrOptions === "number"
      ? { brightness: brightnessOrOptions }
      : brightnessOrOptions;
  const brightness = opts.brightness ?? 1;
  const contrast = opts.contrast ?? 1;
  const opacity = Math.max(0, Math.min(1, opts.opacity ?? 1));
  const tintOpacity = Math.max(0, Math.min(1, opts.tintOpacity ?? 0));
  const blurPx = Math.max(0, opts.blurPx ?? 0);

  const [br, bg, bb] = parseHexRgb(opts.baseSurfaceHex ?? "#F8FAF9");
  const baseLum = rgbToRelativeLuminance(br, bg, bb);
  const tintLum = opts.tintHex
    ? (() => {
        const [tr, tg, tb] = parseHexRgb(opts.tintHex);
        return rgbToRelativeLuminance(tr, tg, tb);
      })()
    : baseLum;

  if (samples.length === 0) {
    return {
      tone: baseLum > 0.52 ? "light" : "dark",
      recommendedOverlay: 0.35,
      meanLuminance: baseLum,
      minLuminance: baseLum,
      maxLuminance: baseLum,
      estimatedMinContrast: 4.5,
      lowContrastWarning: false,
    };
  }

  const adjusted = samples.map((raw) => {
    let l = raw * brightness;
    l = (l - 0.5) * contrast + 0.5;
    l = Math.max(0, Math.min(1, l));
    // Composite image opacity over base surface, then tint overlay
    l = l * opacity + baseLum * (1 - opacity);
    if (tintOpacity > 0 && opts.tintHex) {
      l = l * (1 - tintOpacity) + tintLum * tintOpacity;
    }
    return Math.max(0, Math.min(1, l));
  });

  const meanLuminance = adjusted.reduce((acc, v) => acc + v, 0) / adjusted.length;
  // Blur smooths extreme local luminance spikes toward the visible mean
  const blurBlend = Math.min(0.45, blurPx / 48);
  let minL = 1;
  let maxL = 0;
  for (const val of adjusted) {
    const smoothed = val * (1 - blurBlend) + meanLuminance * blurBlend;
    if (smoothed < minL) minL = smoothed;
    if (smoothed > maxL) maxL = smoothed;
  }

  const tone: "light" | "dark" = meanLuminance > 0.52 ? "light" : "dark";
  const fgLum = tone === "dark" ? 0.9 : 0.025; // #F2F5F8 vs #161B1D
  const scrimTargetLum = tone === "dark" ? 0.008 : 0.98;
  const worstBgLum = tone === "dark" ? maxL : minL;

  const evalWithOverlay = (ov: number) => {
    const clampedOv = Math.max(0, Math.min(0.85, ov));
    const blended = worstBgLum * (1 - clampedOv) + scrimTargetLum * clampedOv;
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
 * Samples a representative rendered widget frame locally on an offscreen canvas (no network calls),
 * accounting for aspect ratio, fit mode, zoom/position, color adjustments, tint, opacity, blur,
 * and underlying surface color.
 */
export async function analyzeImageReadability(
  dataUrl: string,
  options: {
    fit?: "cover" | "contain" | "stretch" | "tile";
    aspectRatio?: number;
    posX?: number;
    posY?: number;
    zoom?: number;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    opacity?: number;
    tintHex?: string | null;
    tintOpacity?: number;
    blurPx?: number;
    baseSurfaceHex?: string;
    currentOverlay?: number;
  },
): Promise<ImageReadabilityAnalysis> {
  const evalOpts: ReadabilityEvaluationOptions = {
    brightness: options.brightness,
    contrast: options.contrast,
    saturation: options.saturation,
    opacity: options.opacity,
    tintHex: options.tintHex,
    tintOpacity: options.tintOpacity,
    blurPx: options.blurPx,
    baseSurfaceHex: options.baseSurfaceHex,
  };
  if (typeof document === "undefined") {
    return evaluateLuminanceSamples([], options.currentOverlay ?? 0.35, evalOpts);
  }
  const aspectBucket = Math.round(
    Math.max(0.4, Math.min(2.5, options.aspectRatio ?? 320 / 420)) * 20,
  );
  const cacheKey = [
    dataUrl.length,
    dataUrl.slice(0, 64),
    dataUrl.slice(-32),
    options.fit ?? "cover",
    aspectBucket,
    options.posX ?? 50,
    options.posY ?? 50,
    options.zoom ?? 1,
    options.brightness ?? 1,
    options.contrast ?? 1,
    options.saturation ?? 1,
    options.opacity ?? 1,
    options.tintHex ?? "",
    options.tintOpacity ?? 0,
    options.blurPx ?? 0,
    options.baseSurfaceHex ?? "#F8FAF9",
    options.currentOverlay ?? 0.35,
  ].join("|");
  const cachedReadability = readabilityCache.get(cacheKey);
  if (cachedReadability) {
    setBoundedReadabilityCache(cacheKey, cachedReadability);
    return cachedReadability;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const aspect = Math.max(0.4, Math.min(2.5, options.aspectRatio ?? 320 / 420));
        const cw = 40;
        const ch = Math.max(24, Math.round(cw / aspect));
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35, evalOpts));
          return;
        }
        ctx.fillStyle = options.baseSurfaceHex ?? "#F8FAF9";
        ctx.fillRect(0, 0, cw, ch);

        const fit = options.fit ?? "cover";
        const zoom = Math.max(1, Math.min(2.5, options.zoom ?? 1));
        const px = Math.max(0, Math.min(100, options.posX ?? 50)) / 100;
        const py = Math.max(0, Math.min(100, options.posY ?? 50)) / 100;

        if (fit === "stretch") {
          ctx.drawImage(img, 0, 0, cw, ch);
        } else if (fit === "tile") {
          const tileSize = Math.max(8, Math.round(cw * 0.4));
          for (let ty = 0; ty < ch; ty += tileSize) {
            for (let tx = 0; tx < cw; tx += tileSize) {
              ctx.drawImage(img, tx, ty, tileSize, tileSize);
            }
          }
        } else if (fit === "contain") {
          const scale = Math.min(cw / Math.max(1, img.width), ch / Math.max(1, img.height));
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = (cw - dw) * px;
          const dy = (ch - dh) * py;
          ctx.drawImage(img, dx, dy, dw, dh);
        } else {
          // Cover: match target aspect ratio then apply zoom + position
          const imgAspect = img.width / Math.max(1, img.height);
          let baseSw = img.width;
          let baseSh = img.height;
          if (imgAspect > aspect) {
            baseSw = img.height * aspect;
          } else {
            baseSh = img.width / aspect;
          }
          const sw = baseSw / zoom;
          const sh = baseSh / zoom;
          const sx = (img.width - sw) * px;
          const sy = (img.height - sh) * py;
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        }

        const data = ctx.getImageData(0, 0, cw, ch).data;
        const sat = Math.max(0, Math.min(2, options.saturation ?? 1));
        const samples: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          let r = data[i] ?? 0;
          let g = data[i + 1] ?? 0;
          let b = data[i + 2] ?? 0;
          if (sat !== 1) {
            const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = Math.max(0, Math.min(255, gray + (r - gray) * sat));
            g = Math.max(0, Math.min(255, gray + (g - gray) * sat));
            b = Math.max(0, Math.min(255, gray + (b - gray) * sat));
          }
          samples.push(rgbToRelativeLuminance(r, g, b));
        }
        const result = evaluateLuminanceSamples(samples, options.currentOverlay ?? 0.35, evalOpts);
        setBoundedReadabilityCache(cacheKey, result);
        resolve(result);
      } catch {
        resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35, evalOpts));
      }
    };
    img.onerror = () =>
      resolve(evaluateLuminanceSamples([], options.currentOverlay ?? 0.35, evalOpts));
    img.src = dataUrl;
  });
}
