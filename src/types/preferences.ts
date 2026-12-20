export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "sage" | "sky" | "sand" | "slate";

export interface AppPreferences {
  theme: ThemeMode;
  accentColor: AccentColor;
  opacity: number;
  alwaysOnTop: boolean;
  launchAtStartup: boolean;
  rememberPosition: boolean;
  rememberSize: boolean;
  showCompleted: boolean;
  moveCompletedToBottom: boolean;
  sortByPriority: boolean;
  selectedListId: string;
  globalShortcutEnabled: boolean;
  globalShortcut: string;
  listTitle: string;
  windowX: number | null;
  windowY: number | null;
  windowWidth: number;
  windowHeight: number;
}

export interface UpdatePreferencesInput {
  theme?: ThemeMode;
  accentColor?: AccentColor;
  opacity?: number;
  alwaysOnTop?: boolean;
  launchAtStartup?: boolean;
  rememberPosition?: boolean;
  rememberSize?: boolean;
  showCompleted?: boolean;
  moveCompletedToBottom?: boolean;
  sortByPriority?: boolean;
  selectedListId?: string;
  globalShortcutEnabled?: boolean;
  globalShortcut?: string;
  listTitle?: string;
  windowX?: number;
  windowY?: number;
  windowWidth?: number;
  windowHeight?: number;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: "system",
  accentColor: "sage",
  opacity: 0.86,
  alwaysOnTop: false,
  launchAtStartup: false,
  rememberPosition: true,
  rememberSize: true,
  showCompleted: true,
  moveCompletedToBottom: true,
  sortByPriority: false,
  selectedListId: "default",
  globalShortcutEnabled: true,
  globalShortcut: "Ctrl+Shift+Space",
  listTitle: "Today",
  windowX: null,
  windowY: null,
  windowWidth: 320,
  windowHeight: 420,
};
