import type { BackgroundConfig } from "@/types/background";

export type ThemeMode = "system" | "light" | "dark";
export type ThemePreset =
  "dewdrop" | "midnight" | "lavender" | "ocean" | "forest" | "rose" | "sand" | "graphite";
export type BackgroundMaterial = "frosted" | "solid" | "translucent";
export type CornerRadiusPreset = "sharp" | "rounded" | "pill";
export type FontFamilyPreset =
  "system" | "segoeUi" | "segoeUiVariable" | "inter" | "georgia" | "verdana" | "mono";
export type FontSizePreset = "small" | "default" | "large" | "extraLarge";
export type TaskDensity = "compact" | "comfortable" | "spacious";
export type AccentColor = "sage" | "sky" | "sand" | "slate";
export type MissedReminderBehavior = "notifyOnce" | "skip";

export interface AppPreferences {
  theme: ThemeMode;
  themePreset: ThemePreset;
  accentColor: AccentColor;
  customAccentColor: string | null;
  opacity: number;
  backgroundMaterial: BackgroundMaterial;
  cornerRadius: CornerRadiusPreset;
  fontFamily: FontFamilyPreset;
  fontSize: FontSizePreset;
  taskDensity: TaskDensity;
  reduceMotion: boolean;
  alwaysOnTop: boolean;
  launchAtStartup: boolean;
  rememberPosition: boolean;
  rememberSize: boolean;
  lockPosition: boolean;
  lockSize: boolean;
  autoFocusComposer: boolean;
  showTaskCount: boolean;
  showCompleted: boolean;
  moveCompletedToBottom: boolean;
  sortByPriority: boolean;
  selectedListId: string;
  globalShortcutEnabled: boolean;
  globalShortcut: string;
  quickCaptureEnabled: boolean;
  quickCaptureShortcut: string;
  quickCaptureDefaultListId: string | null;
  quickCaptureRememberLastList: boolean;
  quickCaptureLastListId: string | null;
  quickCaptureKeepOpen: boolean;
  quickCapturePreserveDraft: boolean;
  focusDurationMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  focusAutoStartBreaks: boolean;
  focusAutoStartNext: boolean;
  focusNotificationsEnabled: boolean;
  focusSoundEnabled: boolean;
  showTrackedTimeOnTasks: boolean;
  showTaskEstimates: boolean;
  showEstimateProgress: boolean;
  includeFocusInTimeTotals: boolean;
  confirmTimerSwitch: boolean;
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
  smartHashtagsEnabled: boolean;
  showTagsOnTasks: boolean;
  autoCompleteParentOnSubtasks: boolean;
  showSubtaskProgress: boolean;
  expandedTaskIds: string[];
  windowX: number | null;
  windowY: number | null;
  windowWidth: number;
  windowHeight: number;
  windowBoundsVersion?: number;
  settingsWindowX?: number | null;
  settingsWindowY?: number | null;
  settingsWindowWidth?: number;
  settingsWindowHeight?: number;
  defaultNoteColor?: string;
  defaultNoteTheme?: "system" | "light" | "dark";
  defaultNoteFontSize?: "sm" | "md" | "lg";
  defaultNoteWidth?: number;
  defaultNoteHeight?: number;
  defaultNoteOpacity?: number;
  defaultNoteAlwaysOnTop?: boolean;
  restoreOpenNotesOnStartup?: boolean;
  showNoteTitlesInTray?: boolean;
  newNoteShortcutEnabled?: boolean;
  newNoteShortcut?: string;
  restoreClickThroughOnStartup?: boolean;
  clickThroughRecoveryShortcutEnabled?: boolean;
  clickThroughRecoveryShortcut?: string;
  backgroundConfig?: BackgroundConfig | null;
  clearBackgroundConfig?: boolean;
  emptyGuidanceDismissed?: boolean;
  trayCloseExplained?: boolean;
}

export interface GlobalShortcutStatus {
  enabled: boolean;
  shortcut: string;
  registered: boolean;
  conflict: boolean;
  error: string | null;
}

export interface UpdatePreferencesInput {
  theme?: ThemeMode;
  themePreset?: ThemePreset;
  accentColor?: AccentColor;
  customAccentColor?: string | null;
  clearCustomAccentColor?: boolean;
  opacity?: number;
  backgroundMaterial?: BackgroundMaterial;
  cornerRadius?: CornerRadiusPreset;
  fontFamily?: FontFamilyPreset;
  fontSize?: FontSizePreset;
  taskDensity?: TaskDensity;
  reduceMotion?: boolean;
  alwaysOnTop?: boolean;
  launchAtStartup?: boolean;
  rememberPosition?: boolean;
  rememberSize?: boolean;
  lockPosition?: boolean;
  lockSize?: boolean;
  autoFocusComposer?: boolean;
  showTaskCount?: boolean;
  showCompleted?: boolean;
  moveCompletedToBottom?: boolean;
  sortByPriority?: boolean;
  selectedListId?: string;
  globalShortcutEnabled?: boolean;
  globalShortcut?: string;
  quickCaptureEnabled?: boolean;
  quickCaptureShortcut?: string;
  quickCaptureDefaultListId?: string | null;
  clearQuickCaptureDefaultListId?: boolean;
  quickCaptureRememberLastList?: boolean;
  quickCaptureLastListId?: string | null;
  quickCaptureKeepOpen?: boolean;
  quickCapturePreserveDraft?: boolean;
  focusDurationMinutes?: number;
  shortBreakMinutes?: number;
  longBreakMinutes?: number;
  sessionsBeforeLongBreak?: number;
  focusAutoStartBreaks?: boolean;
  focusAutoStartNext?: boolean;
  focusNotificationsEnabled?: boolean;
  focusSoundEnabled?: boolean;
  showTrackedTimeOnTasks?: boolean;
  showTaskEstimates?: boolean;
  showEstimateProgress?: boolean;
  includeFocusInTimeTotals?: boolean;
  confirmTimerSwitch?: boolean;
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
  smartHashtagsEnabled?: boolean;
  showTagsOnTasks?: boolean;
  autoCompleteParentOnSubtasks?: boolean;
  showSubtaskProgress?: boolean;
  expandedTaskIds?: string[];
  windowX?: number;
  windowY?: number;
  windowWidth?: number;
  windowHeight?: number;
  windowBoundsVersion?: number;
  settingsWindowX?: number | null;
  settingsWindowY?: number | null;
  settingsWindowWidth?: number;
  settingsWindowHeight?: number;
  defaultNoteColor?: string;
  defaultNoteTheme?: "system" | "light" | "dark";
  defaultNoteFontSize?: "sm" | "md" | "lg";
  defaultNoteWidth?: number;
  defaultNoteHeight?: number;
  defaultNoteOpacity?: number;
  defaultNoteAlwaysOnTop?: boolean;
  restoreOpenNotesOnStartup?: boolean;
  showNoteTitlesInTray?: boolean;
  newNoteShortcutEnabled?: boolean;
  newNoteShortcut?: string;
  restoreClickThroughOnStartup?: boolean;
  clickThroughRecoveryShortcutEnabled?: boolean;
  clickThroughRecoveryShortcut?: string;
  backgroundConfig?: BackgroundConfig | null;
  clearBackgroundConfig?: boolean;
  emptyGuidanceDismissed?: boolean;
  trayCloseExplained?: boolean;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: "system",
  themePreset: "dewdrop",
  accentColor: "sage",
  customAccentColor: null,
  opacity: 0.86,
  backgroundMaterial: "frosted",
  cornerRadius: "rounded",
  fontFamily: "system",
  fontSize: "default",
  taskDensity: "comfortable",
  reduceMotion: false,
  alwaysOnTop: false,
  launchAtStartup: false,
  rememberPosition: true,
  rememberSize: true,
  lockPosition: false,
  lockSize: false,
  autoFocusComposer: true,
  showTaskCount: true,
  showCompleted: true,
  moveCompletedToBottom: true,
  sortByPriority: false,
  selectedListId: "default",
  globalShortcutEnabled: true,
  globalShortcut: "Ctrl+Shift+Space",
  quickCaptureEnabled: true,
  quickCaptureShortcut: "Ctrl+Shift+A",
  quickCaptureDefaultListId: null,
  quickCaptureRememberLastList: true,
  quickCaptureLastListId: null,
  quickCaptureKeepOpen: false,
  quickCapturePreserveDraft: true,
  focusDurationMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  focusAutoStartBreaks: false,
  focusAutoStartNext: false,
  focusNotificationsEnabled: true,
  focusSoundEnabled: true,
  showTrackedTimeOnTasks: true,
  showTaskEstimates: true,
  showEstimateProgress: true,
  includeFocusInTimeTotals: true,
  confirmTimerSwitch: true,
  listTitle: "Inbox",
  remindersEnabled: true,
  defaultReminderTime: "09:00",
  reminderSoundEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00",
  missedReminderBehavior: "notifyOnce",
  showTaskTitleInNotifications: true,
  smartParsingEnabled: true,
  smartHashtagsEnabled: true,
  showTagsOnTasks: true,
  autoCompleteParentOnSubtasks: false,
  showSubtaskProgress: true,
  expandedTaskIds: [],
  windowX: null,
  windowY: null,
  windowWidth: 320,
  windowHeight: 420,
  settingsWindowX: null,
  settingsWindowY: null,
  settingsWindowWidth: 960,
  settingsWindowHeight: 680,
  defaultNoteColor: "sage",
  defaultNoteTheme: "system",
  defaultNoteFontSize: "md",
  defaultNoteWidth: 280,
  defaultNoteHeight: 300,
  defaultNoteOpacity: 0.96,
  defaultNoteAlwaysOnTop: false,
  restoreOpenNotesOnStartup: true,
  showNoteTitlesInTray: false,
  newNoteShortcutEnabled: false,
  newNoteShortcut: "Ctrl+Shift+N",
  restoreClickThroughOnStartup: false,
  clickThroughRecoveryShortcutEnabled: false,
  clickThroughRecoveryShortcut: "Ctrl+Shift+L",
  backgroundConfig: null,
  emptyGuidanceDismissed: false,
  trayCloseExplained: false,
};
