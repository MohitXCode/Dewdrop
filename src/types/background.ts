export type BackgroundMode = "default" | "solid" | "gradient" | "glass" | "image";
export type GradientKind = "linear" | "radial";
export type ImageFitMode = "cover" | "contain" | "stretch" | "tile";

export interface GradientStop {
  color: string;
  position: number;
}

export interface BackgroundConfig {
  version: 1;
  mode: BackgroundMode;
  presetId?: string | null;
  solidColor?: string;
  gradientKind?: GradientKind;
  gradientAngle?: number;
  gradientStops?: GradientStop[];
  glassTint?: string;
  glassBlurPx?: number;
  imageAssetId?: string | null;
  imageFit?: ImageFitMode;
  imagePosX?: number;
  imagePosY?: number;
  imageZoom?: number;
  imageBlurPx?: number;
  imageBrightness?: number;
  imageContrast?: number;
  imageSaturation?: number;
  imageTint?: string | null;
  imageTintOpacity?: number;
  autoReadability?: boolean;
  opacity: number;
  readabilityOverlay: number;
}

export interface ManagedBackgroundAssetInfo {
  id: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  createdAt: number;
  referenceCount: number;
  existsOnDisk: boolean;
}

export interface ImportBackgroundImageResult {
  asset: {
    id: string;
    sha256: string;
    mimeType: string;
    width: number;
    height: number;
    byteSize: number;
    createdAt: number;
  };
  deduplicated: boolean;
  dataUrl: string;
}

export interface CuratedBackgroundPreset {
  id: string;
  label: string;
  tone: "light" | "dark";
  accentHex: string;
  config: BackgroundConfig;
}

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  version: 1,
  mode: "default",
  opacity: 0.92,
  readabilityOverlay: 0,
};
