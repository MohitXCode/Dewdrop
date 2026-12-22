import type { BackgroundConfig } from "@/types/background";

export type WindowMode = "normal" | "always_on_top" | "desktop";

export interface DesktopWidget {
  id: string;
  windowLabel: string;
  name: string;
  listId: string | null;
  posX: number | null;
  posY: number | null;
  logicalWidth: number;
  logicalHeight: number;
  alwaysOnTop: boolean;
  windowMode?: WindowMode;
  clickThrough?: boolean;
  visible: boolean;
  restoreOnStartup: boolean;
  themeOverride: string | null;
  accentOverride: string | null;
  opacityOverride: number | null;
  backgroundConfig?: BackgroundConfig | null;
  showCompleted: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface CreateWidgetInput {
  name: string;
  listId?: string | null;
  accentOverride?: string | null;
  themeOverride?: string | null;
  opacityOverride?: number | null;
  backgroundConfig?: BackgroundConfig | null;
  alwaysOnTop?: boolean;
  windowMode?: WindowMode;
  clickThrough?: boolean;
  visible?: boolean;
  restoreOnStartup?: boolean;
}

export interface UpdateWidgetInput {
  id: string;
  name?: string;
  listId?: string | null;
  clearPosition?: boolean;
  alwaysOnTop?: boolean;
  windowMode?: WindowMode;
  clickThrough?: boolean;
  visible?: boolean;
  restoreOnStartup?: boolean;
  themeOverride?: string | null;
  clearThemeOverride?: boolean;
  accentOverride?: string | null;
  clearAccentOverride?: boolean;
  opacityOverride?: number | null;
  clearOpacityOverride?: boolean;
  backgroundConfig?: BackgroundConfig | null;
  clearBackgroundConfig?: boolean;
  showCompleted?: boolean;
}
