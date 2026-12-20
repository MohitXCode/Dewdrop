export type ThemeMode = "system" | "light" | "dark";

export interface AppPreferences {
  theme: ThemeMode;
  opacity: number;
  alwaysOnTop: boolean;
  windowX: number | null;
  windowY: number | null;
  windowWidth: number;
  windowHeight: number;
}

export interface UpdatePreferencesInput {
  theme?: ThemeMode;
  opacity?: number;
  alwaysOnTop?: boolean;
  windowX?: number;
  windowY?: number;
  windowWidth?: number;
  windowHeight?: number;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: "system",
  opacity: 0.92,
  alwaysOnTop: false,
  windowX: null,
  windowY: null,
  windowWidth: 380,
  windowHeight: 540,
};
