import type { BackgroundConfig } from "@/types/background";
import type { AccentColor, ThemeMode } from "@/types/preferences";

export interface AppearanceSnapshot {
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string | null;
  opacity: number;
  backgroundConfig: BackgroundConfig;
}

export interface AppearancePreset {
  id: string;
  name: string;
  description?: string | null;
  author?: string | null;
  source: "custom" | "imported" | "starter" | string;
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string | null;
  opacity: number;
  backgroundConfig: BackgroundConfig;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface FavoriteAppearance {
  id: string;
  label: string;
  fingerprint: string;
  presetId?: string | null;
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string | null;
  opacity: number;
  backgroundConfig: BackgroundConfig;
  createdAt: number;
}

export interface RecentAppearance {
  id: string;
  label: string;
  fingerprint: string;
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string | null;
  opacity: number;
  backgroundConfig: BackgroundConfig;
  appliedAt: number;
}

export interface WorkspaceWidgetSnapshot {
  widgetId: string;
  widgetName: string;
  themeOverride?: ThemeMode | null;
  accentOverride?: AccentColor | null;
  opacityOverride?: number | null;
  backgroundConfig?: BackgroundConfig | null;
}

export interface WorkspaceNoteSnapshot {
  noteId: string;
  noteTitle: string;
  themeOverride?: ThemeMode | null;
  opacity: number;
  backgroundConfig?: BackgroundConfig | null;
}

export interface WorkspaceTheme {
  id: string;
  name: string;
  description?: string | null;
  isStarter: boolean;
  globalSnapshot: AppearanceSnapshot;
  widgetSnapshots: WorkspaceWidgetSnapshot[];
  noteSnapshots: WorkspaceNoteSnapshot[];
  createdAt: number;
  updatedAt: number;
}

export interface DewthemeImportPreview {
  name: string;
  description?: string | null;
  author?: string | null;
  theme: ThemeMode;
  accentColor: AccentColor;
  customAccentHex?: string | null;
  opacity: number;
  backgroundConfig: BackgroundConfig;
  embeddedAssetCount: number;
  hasNameConflict: boolean;
  conflictingPresetId?: string | null;
}

export type ThemeConflictResolution = "keep_both" | "replace" | "cancel";

export interface PersonalizationLibraryState {
  presets: AppearancePreset[];
  favorites: FavoriteAppearance[];
  recents: RecentAppearance[];
  workspaces: WorkspaceTheme[];
}
