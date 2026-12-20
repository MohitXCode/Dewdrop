export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "sage" | "sky" | "sand" | "slate";
export type MissedReminderBehavior = "notifyOnce" | "skip";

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
  remindersEnabled: boolean;
  defaultReminderTime: string;
  reminderSoundEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  missedReminderBehavior: MissedReminderBehavior;
  showTaskTitleInNotifications: boolean;
  smartParsingEnabled: boolean;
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
  remindersEnabled?: boolean;
  defaultReminderTime?: string;
  reminderSoundEnabled?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  missedReminderBehavior?: MissedReminderBehavior;
  showTaskTitleInNotifications?: boolean;
  smartParsingEnabled?: boolean;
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
  remindersEnabled: true,
  defaultReminderTime: "09:00",
  reminderSoundEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00",
  missedReminderBehavior: "notifyOnce",
  showTaskTitleInNotifications: true,
  smartParsingEnabled: true,
  windowX: null,
  windowY: null,
  windowWidth: 320,
  windowHeight: 420,
};
