export type BackgroundMode = "default" | "solid" | "gradient" | "glass";
export type GradientKind = "linear" | "radial";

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
  opacity: number;
  readabilityOverlay: number;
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
