import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import { BackgroundSettingsSection } from "@/features/appearance/BackgroundSettingsSection";
import { PersonalizationLibrarySubpage } from "@/features/appearance/PersonalizationLibrarySubpage";
import { getPresetById } from "@/features/appearance/backgroundPresets";
import { NotesManagerSection } from "@/features/notes/NotesManagerSection";
import { TagManager } from "@/features/tags/TagManager";
import { WidgetManagerSection } from "@/features/widgets/WidgetManagerSection";
import { BrandMark } from "@/components/ui/BrandMark";
import packageJson from "../../../package.json";
import type {
  NotificationDiagnostics,
  NotificationPermissionState,
} from "@/services/dewdropService";
import { getDewdropAdapter } from "@/services/dewdropService";
import { appStore, useAppStore, type SettingsSection } from "@/stores/useAppStore";
import type { BackupPreview } from "@/types/backup";
import type {
  AccentColor,
  BackgroundMaterial,
  CornerRadiusPreset,
  FontFamilyPreset,
  FontSizePreset,
  MissedReminderBehavior,
  TaskDensity,
  ThemeMode,
  ThemePreset,
} from "@/types/preferences";
import { normalizeHexColor } from "@/utils/theme";

function formatKeyCombo(event: KeyboardEvent<HTMLInputElement>): string | null {
  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push("Ctrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (event.metaKey) modifiers.push("Super");

  if (modifiers.length === 0) return null;
  const ignored = new Set(["Control", "Alt", "Shift", "Meta"]);
  if (ignored.has(event.key)) return null;

  const keyName =
    event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [...modifiers, keyName].join("+");
}

const SETTINGS_TABS: { id: SettingsSection; label: string }[] = [
  { id: "appearance", label: "Appearance" },
  { id: "general", label: "General" },
  { id: "widgets", label: "Widgets" },
  { id: "notes", label: "Notes" },
  { id: "tasks", label: "Tasks" },
  { id: "reminders", label: "Reminders" },
  { id: "focus", label: "Focus" },
  { id: "time", label: "Time" },
  { id: "data", label: "Data" },
  { id: "about", label: "About" },
];

const THEME_PRESETS: { value: ThemePreset; label: string; swatch: string }[] = [
  { value: "dewdrop", label: "Dewdrop", swatch: "#638B80" },
  { value: "midnight", label: "Midnight", swatch: "#3B66B0" },
  { value: "lavender", label: "Lavender", swatch: "#7658A6" },
  { value: "ocean", label: "Ocean", swatch: "#25788F" },
  { value: "forest", label: "Forest", swatch: "#3F7A54" },
  { value: "rose", label: "Rose", swatch: "#A84E68" },
  { value: "sand", label: "Sand", swatch: "#8C6B3F" },
  { value: "graphite", label: "Graphite", swatch: "#4C525C" },
];

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const ACCENT_OPTIONS: { value: AccentColor; label: string; swatch: string }[] = [
  { value: "sage", label: "Sage", swatch: "#638B80" },
  { value: "sky", label: "Sky", swatch: "#4B7F9E" },
  { value: "sand", label: "Sand", swatch: "#8C704B" },
  { value: "slate", label: "Slate", swatch: "#596370" },
];

const MATERIAL_OPTIONS: { value: BackgroundMaterial; label: string }[] = [
  { value: "frosted", label: "Frosted" },
  { value: "translucent", label: "Glass" },
  { value: "solid", label: "Solid" },
];

const RADIUS_OPTIONS: { value: CornerRadiusPreset; label: string }[] = [
  { value: "sharp", label: "Sharp" },
  { value: "rounded", label: "Rounded" },
  { value: "pill", label: "Pill" },
];

const FONT_OPTIONS: { value: FontFamilyPreset; label: string }[] = [
  { value: "system", label: "System default" },
  { value: "segoeUi", label: "Segoe UI" },
  { value: "segoeUiVariable", label: "Segoe UI Variable" },
  { value: "inter", label: "Inter" },
  { value: "mono", label: "Monospace" },
];

const FONT_SIZE_OPTIONS: { value: FontSizePreset; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
  { value: "extraLarge", label: "XL" },
];

const DENSITY_OPTIONS: { value: TaskDensity; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious", label: "Spacious" },
];

interface SettingToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SettingToggle({ label, checked, onChange }: SettingToggleProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-[12.5px] text-[var(--text-primary)]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="dewdrop-focus h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
      />
    </label>
  );
}

export function SettingsPanel({ embedded = false }: { embedded?: boolean }) {
  const preferences = useAppStore((state) => state.preferences);
  const globalPreferences = useAppStore((state) => state.globalPreferences);
  const activeWidget = useAppStore((state) => state.activeWidget);
  const error = useAppStore((state) => state.error);
  const clearError = useAppStore((state) => state.clearError);
  const settingsSection = useAppStore((state) => state.settingsSection);
  const setSettingsSection = useAppStore((state) => state.setSettingsSection);
  const shortcutStatus = useAppStore((state) => state.shortcutStatus);
  const quickCaptureShortcutStatus = useAppStore((state) => state.quickCaptureShortcutStatus);
  const retryGlobalShortcut = useAppStore((state) => state.retryGlobalShortcut);
  const retryQuickCaptureShortcut = useAppStore((state) => state.retryQuickCaptureShortcut);
  const openQuickCapture = useAppStore((state) => state.openQuickCapture);
  const lists = useAppStore((state) => state.lists);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const updateWidget = useAppStore((state) => state.updateWidget);
  const setSettingsHighlightId = useAppStore((state) => state.setSettingsHighlightId);
  const resetAppearance = useAppStore((state) => state.resetAppearance);
  const resetFocusPreferences = useAppStore((state) => state.resetFocusPreferences);
  const resetTimeTrackingPreferences = useAppStore((state) => state.resetTimeTrackingPreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const exportBackupJson = useAppStore((state) => state.exportBackupJson);
  const exportBackupMarkdown = useAppStore((state) => state.exportBackupMarkdown);
  const pickAndPreviewBackup = useAppStore((state) => state.pickAndPreviewBackup);
  const clearPendingBackupSelection = useAppStore((state) => state.clearPendingBackupSelection);
  const importBackup = useAppStore((state) => state.importBackup);
  const getNotificationPermissionState = useAppStore(
    (state) => state.getNotificationPermissionState,
  );
  const getNotificationDiagnostics = useAppStore((state) => state.getNotificationDiagnostics);
  const openSystemNotificationSettings = useAppStore(
    (state) => state.openSystemNotificationSettings,
  );
  const sendTestNotification = useAppStore((state) => state.sendTestNotification);

  const [appearanceScopeOverride, setAppearanceScopeOverride] = useState<
    "global" | "widget" | null
  >(null);
  const hasWidgetAppearanceOverrides = Boolean(
    activeWidget &&
    (activeWidget.themeOverride !== null ||
      activeWidget.accentOverride !== null ||
      activeWidget.opacityOverride !== null ||
      activeWidget.backgroundConfig !== null),
  );
  const appearanceScope =
    appearanceScopeOverride ?? (hasWidgetAppearanceOverrides ? "widget" : "global");
  const isWidgetAppearanceScope = appearanceScope === "widget" && activeWidget !== null;
  const scopedThemeMode: ThemeMode = isWidgetAppearanceScope
    ? ((activeWidget.themeOverride as ThemeMode | null) ?? globalPreferences.theme)
    : globalPreferences.theme;
  const scopedAccentValue: string = isWidgetAppearanceScope
    ? (activeWidget.accentOverride ??
      globalPreferences.customAccentColor ??
      globalPreferences.accentColor)
    : (globalPreferences.customAccentColor ?? globalPreferences.accentColor);
  const scopedOpacity: number =
    isWidgetAppearanceScope &&
    activeWidget.opacityOverride !== null &&
    activeWidget.opacityOverride !== undefined
      ? activeWidget.opacityOverride
      : globalPreferences.opacity;

  const [isCapturingShortcut, setIsCapturingShortcut] = useState(false);
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const categoryMenuRef = useRef<HTMLDivElement>(null);
  const categoryButtonRef = useRef<HTMLButtonElement>(null);
  const [isBackgroundSubpage, setIsBackgroundSubpage] = useState(false);
  const [isCapturingQcShortcut, setIsCapturingQcShortcut] = useState(false);
  const [hexDraft, setHexDraft] = useState(preferences.customAccentColor ?? "");
  const [isLibrarySubpage, setIsLibrarySubpage] = useState(false);
  const [hexError, setHexError] = useState<string | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [includeBackupImages, setIncludeBackupImages] = useState(false);
  const [activateImportedReminders, setActivateImportedReminders] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<NotificationPermissionState>("prompt");
  const [notificationDiagnostics, setNotificationDiagnostics] =
    useState<NotificationDiagnostics | null>(null);
  const [isRefreshingDiagnostics, setIsRefreshingDiagnostics] = useState(false);
  const [notificationFeedback, setNotificationFeedback] = useState<{
    tone: "info" | "warning" | "error";
    text: string;
  } | null>(null);

  const refreshNotificationDiagnostics = useCallback(async () => {
    setIsRefreshingDiagnostics(true);
    try {
      const [perm, diag] = await Promise.all([
        getNotificationPermissionState(),
        getNotificationDiagnostics(),
      ]);
      setPermissionState(perm);
      setNotificationDiagnostics(diag);
    } finally {
      setIsRefreshingDiagnostics(false);
    }
  }, [getNotificationDiagnostics, getNotificationPermissionState]);

  useEffect(() => {
    if (settingsSection !== "reminders") {
      return;
    }
    let cancelled = false;
    const syncDiagnostics = () => {
      void Promise.all([getNotificationPermissionState(), getNotificationDiagnostics()]).then(
        ([perm, diag]) => {
          if (cancelled) return;
          setPermissionState(perm);
          setNotificationDiagnostics(diag);
        },
      );
    };
    syncDiagnostics();
    const handleReturnFocus = () => {
      if (document.visibilityState === "visible") {
        syncDiagnostics();
      }
    };
    window.addEventListener("focus", handleReturnFocus);
    document.addEventListener("visibilitychange", handleReturnFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleReturnFocus);
      document.removeEventListener("visibilitychange", handleReturnFocus);
    };
  }, [getNotificationDiagnostics, getNotificationPermissionState, settingsSection]);

  const handleShortcutKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setIsCapturingShortcut(false);
      event.currentTarget.blur();
      return;
    }
    event.preventDefault();
    const combo = formatKeyCombo(event);
    if (!combo) return;
    setIsCapturingShortcut(false);
    void updatePreferences({ globalShortcut: combo });
  };

  const handleQcShortcutKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setIsCapturingQcShortcut(false);
      event.currentTarget.blur();
      return;
    }
    event.preventDefault();
    const combo = formatKeyCombo(event);
    if (!combo) return;
    setIsCapturingQcShortcut(false);
    void updatePreferences({ quickCaptureShortcut: combo });
  };

  const applyCustomHex = (raw: string) => {
    if (!raw.trim()) {
      setHexError(null);
      if (isWidgetAppearanceScope && activeWidget) {
        void updateWidget({ id: activeWidget.id, clearAccentOverride: true });
      } else {
        void updatePreferences({ clearCustomAccentColor: true });
      }
      return;
    }
    const normalized = normalizeHexColor(raw);
    if (!normalized) {
      setHexError("Enter a valid #RRGGBB color.");
      return;
    }
    setHexError(null);
    if (isWidgetAppearanceScope && activeWidget) {
      void updateWidget({ id: activeWidget.id, accentOverride: normalized });
    } else {
      void updatePreferences({ customAccentColor: normalized });
    }
  };

  const activeTabIndex = Math.max(
    0,
    SETTINGS_TABS.findIndex((t) => t.id === settingsSection),
  );
  const activeTabLabel = SETTINGS_TABS[activeTabIndex]?.label ?? "Appearance";

  useEffect(() => {
    if (!isCategoryMenuOpen) return;
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(event.target as Node)) {
        setIsCategoryMenuOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsCategoryMenuOpen(false);
        categoryButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isCategoryMenuOpen]);

  if (settingsSection === "appearance" && isLibrarySubpage) {
    return (
      <PersonalizationLibrarySubpage
        onBack={() => setIsLibrarySubpage(false)}
        onOpenBackgroundEditor={() => {
          setIsLibrarySubpage(false);
          setIsBackgroundSubpage(true);
        }}
      />
    );
  }

  if (settingsSection === "appearance" && isBackgroundSubpage) {
    return (
      <BackgroundSettingsSection
        onBack={() => setIsBackgroundSubpage(false)}
        onOpenLibrary={() => {
          setIsBackgroundSubpage(false);
          setIsLibrarySubpage(true);
        }}
      />
    );
  }

  return (
    <section
      aria-label="Settings"
      className="@container/settings dewdrop-panel-enter flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {!embedded && (
        <div className="border-b border-[var(--border-subtle)] px-4 pt-1 pb-2">
          <div className="flex items-center justify-between pb-2">
            <button
              type="button"
              onClick={toggleSettings}
              className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--motion-hover)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">Settings</h2>
            <span className="w-12" aria-hidden="true" />
          </div>

          {/* Compact (<400px): Active category selector with clean 2-column popover */}
          <div ref={categoryMenuRef} className="relative @[400px]/settings:hidden">
            <button
              ref={categoryButtonRef}
              type="button"
              aria-label={`Settings category: ${activeTabLabel}`}
              aria-haspopup="listbox"
              aria-expanded={isCategoryMenuOpen}
              onClick={() => setIsCategoryMenuOpen((v) => !v)}
              className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                <span className="truncate">{activeTabLabel}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] tabular-nums text-[var(--text-muted)]">
                <span>
                  {activeTabIndex + 1}/{SETTINGS_TABS.length}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-[var(--motion-hover)] ${
                    isCategoryMenuOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {isCategoryMenuOpen && (
              <div
                role="listbox"
                aria-label="Settings categories"
                className="dewdrop-panel-enter absolute top-full right-0 left-0 z-30 mt-1 grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-1.5 text-[var(--text-toast)] shadow-xl backdrop-blur-md"
              >
                {SETTINGS_TABS.map((tab) => {
                  const active = settingsSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setSettingsSection(tab.id);
                        setIsCategoryMenuOpen(false);
                        categoryButtonRef.current?.focus();
                      }}
                      className={`dewdrop-focus flex items-center justify-between gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors ${
                        active
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "hover:bg-white/10"
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      {active && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Wide (>=400px): Multi-tab pill strip without horizontal scrollbar */}
          <div
            role="tablist"
            aria-label="Settings sections"
            className="hidden flex-wrap gap-1 @[400px]/settings:flex"
          >
            {SETTINGS_TABS.map((tab) => {
              const active = settingsSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSettingsSection(tab.id)}
                  className={`dewdrop-focus rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--motion-hover)] ${
                    active
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                      : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="dewdrop-scroll flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-4 py-3">
        {settingsSection === "appearance" && (
          <div role="tabpanel" aria-label="Appearance settings" className="space-y-3">
            {activeWidget && (
              <div
                id="setting-appearance-scope"
                className="dewdrop-surface flex flex-wrap items-center justify-between gap-2 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Editing scope:
                  </span>
                  <div
                    className="inline-flex rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-0.5"
                    role="group"
                    aria-label="Appearance editing scope"
                  >
                    <button
                      type="button"
                      aria-pressed={!isWidgetAppearanceScope}
                      onClick={() => setAppearanceScopeOverride("global")}
                      className={`dewdrop-focus rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        !isWidgetAppearanceScope
                          ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      Global defaults
                    </button>
                    <button
                      type="button"
                      aria-pressed={isWidgetAppearanceScope}
                      onClick={() => setAppearanceScopeOverride("widget")}
                      className={`dewdrop-focus rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        isWidgetAppearanceScope
                          ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {activeWidget.name}
                    </button>
                  </div>
                </div>
                {hasWidgetAppearanceOverrides && (
                  <button
                    type="button"
                    onClick={() => {
                      void updateWidget({
                        id: activeWidget.id,
                        clearThemeOverride: true,
                        clearAccentOverride: true,
                        clearOpacityOverride: true,
                        clearBackgroundConfig: true,
                      });
                      setAppearanceScopeOverride("global");
                    }}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Reset widget overrides</span>
                  </button>
                )}
              </div>
            )}

            {/* Theme Presets */}
            <div id="setting-theme-preset" className="dewdrop-surface space-y-2 p-3">
              <div className="flex items-center justify-between">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Theme preset
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Global</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {THEME_PRESETS.map((preset) => {
                  const selected = globalPreferences.themePreset === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setHexDraft("");
                        setHexError(null);
                        void updatePreferences({
                          themePreset: preset.value,
                          clearCustomAccentColor: true,
                        });
                      }}
                      className={`dewdrop-focus flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors ${
                        selected
                          ? "bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: preset.swatch }}
                        className="h-3 w-3 shrink-0 rounded-full"
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div
                id="setting-theme-mode"
                className="grid grid-cols-3 gap-1.5 pt-1"
                role="radiogroup"
                aria-label="Theme mode"
              >
                {THEME_OPTIONS.map((option) => {
                  const selected = scopedThemeMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        if (isWidgetAppearanceScope && activeWidget) {
                          void updateWidget({ id: activeWidget.id, themeOverride: option.value });
                        } else {
                          void updatePreferences({ theme: option.value });
                        }
                      }}
                      className={`dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
                        selected
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Widget Backgrounds Entry (Phase 33A) */}
            <div className="dewdrop-surface flex items-center justify-between gap-2 p-3">
              <div className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium text-[var(--text-primary)]">
                  Custom background
                </span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]">
                  {(() => {
                    const effectiveBg =
                      activeWidget?.backgroundConfig ?? globalPreferences.backgroundConfig ?? null;
                    const preset = getPresetById(effectiveBg?.presetId);
                    const label = preset
                      ? preset.label
                      : effectiveBg && effectiveBg.mode !== "default"
                        ? effectiveBg.mode
                        : "Default";
                    return activeWidget?.backgroundConfig
                      ? `Custom (${label})`
                      : `Inherits global (${label})`;
                  })()}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (embedded) {
                      setSettingsHighlightId("setting-personalization-library");
                      setSettingsSection("backgrounds");
                    } else {
                      setIsLibrarySubpage(true);
                    }
                  }}
                  className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:opacity-90"
                >
                  <span>Library</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (embedded) {
                      setSettingsHighlightId("setting-backgrounds-main");
                      setSettingsSection("backgrounds");
                    } else {
                      setIsBackgroundSubpage(true);
                    }
                  }}
                  className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
                >
                  <span>Customize</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Colors */}
            <div id="setting-accent-color" className="dewdrop-surface space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-primary)]">
                    Accent color
                  </span>
                  {isWidgetAppearanceScope && (
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {activeWidget.accentOverride ? "Override" : "Inherited"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {ACCENT_OPTIONS.map((accent) => {
                    const selected = scopedAccentValue === accent.value;
                    return (
                      <button
                        key={accent.value}
                        type="button"
                        aria-label={`${accent.label} accent`}
                        aria-pressed={selected}
                        onClick={() => {
                          setHexDraft("");
                          setHexError(null);
                          if (isWidgetAppearanceScope && activeWidget) {
                            void updateWidget({
                              id: activeWidget.id,
                              accentOverride: accent.value,
                            });
                          } else {
                            void updatePreferences({
                              accentColor: accent.value,
                              clearCustomAccentColor: true,
                            });
                          }
                        }}
                        style={{ backgroundColor: accent.swatch }}
                        className={`dewdrop-focus flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                          selected
                            ? "scale-110 ring-2 ring-[var(--text-primary)]/35 ring-offset-1"
                            : ""
                        }`}
                      >
                        {selected && (
                          <Check
                            className="h-3 w-3 text-white"
                            strokeWidth={2.75}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  aria-label="Custom accent color picker"
                  type="color"
                  value={normalizeHexColor(hexDraft) ?? "#638B80"}
                  onChange={(event) => {
                    const val = event.target.value.toUpperCase();
                    setHexDraft(val);
                    applyCustomHex(val);
                  }}
                  className="dewdrop-focus h-7 w-8 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-transparent p-0.5"
                />
                <input
                  aria-label="Custom accent hex code"
                  type="text"
                  placeholder="#638B80"
                  maxLength={7}
                  value={hexDraft}
                  onChange={(event) => setHexDraft(event.target.value)}
                  onBlur={() => applyCustomHex(hexDraft)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyCustomHex(hexDraft);
                    }
                  }}
                  className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 font-mono text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] selection:bg-[var(--accent-soft)] selection:text-[var(--text-primary)]"
                />
                {((isWidgetAppearanceScope && activeWidget?.accentOverride?.startsWith("#")) ||
                  (!isWidgetAppearanceScope && globalPreferences.customAccentColor)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setHexDraft("");
                      if (isWidgetAppearanceScope && activeWidget) {
                        void updateWidget({ id: activeWidget.id, clearAccentOverride: true });
                      } else {
                        void updatePreferences({ clearCustomAccentColor: true });
                      }
                    }}
                    className="dewdrop-focus rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    Reset
                  </button>
                )}
              </div>
              {hexError && (
                <p role="alert" className="text-[11px] text-[var(--danger-text)]">
                  {hexError}
                </p>
              )}
            </div>

            {/* Transparency & Material */}
            <div id="setting-surface-material" className="dewdrop-surface space-y-2.5 p-3">
              <div
                className="grid grid-cols-3 gap-1"
                role="radiogroup"
                aria-label="Background material"
              >
                {MATERIAL_OPTIONS.map((mat) => {
                  const selected = preferences.backgroundMaterial === mat.value;
                  return (
                    <button
                      key={mat.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void updatePreferences({ backgroundMaterial: mat.value })}
                      className={`dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium ${
                        selected
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {mat.label}
                    </button>
                  );
                })}
              </div>

              <div id="setting-opacity">
                <div className="mb-1 flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-2">
                    <label htmlFor="opacity-slider" className="text-[var(--text-primary)]">
                      Background opacity
                    </label>
                    {isWidgetAppearanceScope && (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {activeWidget.opacityOverride !== null &&
                        activeWidget.opacityOverride !== undefined
                          ? "Override"
                          : "Inherited"}
                      </span>
                    )}
                  </div>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {globalPreferences.backgroundMaterial === "solid"
                      ? "100%"
                      : `${Math.round(scopedOpacity * 100)}%`}
                  </span>
                </div>
                <input
                  id="opacity-slider"
                  type="range"
                  min={45}
                  max={100}
                  step={1}
                  disabled={globalPreferences.backgroundMaterial === "solid"}
                  value={Math.round(scopedOpacity * 100)}
                  onChange={(event) => {
                    const next = Number(event.target.value) / 100;
                    if (isWidgetAppearanceScope && activeWidget) {
                      void updateWidget({ id: activeWidget.id, opacityOverride: next });
                    } else {
                      void updatePreferences({ opacity: next });
                    }
                  }}
                  className="dewdrop-focus w-full accent-[var(--accent-primary)] disabled:opacity-45"
                />
              </div>

              <div id="setting-corner-radius" className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--text-primary)]">Corner radius</span>
                <div className="flex gap-1">
                  {RADIUS_OPTIONS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      aria-pressed={preferences.cornerRadius === r.value}
                      onClick={() => void updatePreferences({ cornerRadius: r.value })}
                      className={`dewdrop-focus rounded px-2 py-0.5 text-[11px] ${
                        preferences.cornerRadius === r.value
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Typography & Density */}
            <div id="setting-typography" className="dewdrop-surface space-y-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="font-family-select"
                  className="text-[12px] text-[var(--text-primary)]"
                >
                  Font
                </label>
                <select
                  id="font-family-select"
                  value={preferences.fontFamily}
                  onChange={(event) =>
                    void updatePreferences({ fontFamily: event.target.value as FontFamilyPreset })
                  }
                  className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--text-primary)]">Font size</span>
                <div className="flex gap-1">
                  {FONT_SIZE_OPTIONS.map((fs) => (
                    <button
                      key={fs.value}
                      type="button"
                      aria-pressed={preferences.fontSize === fs.value}
                      onClick={() => void updatePreferences({ fontSize: fs.value })}
                      className={`dewdrop-focus rounded px-2 py-0.5 text-[11px] ${
                        preferences.fontSize === fs.value
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {fs.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--text-primary)]">Density</span>
                <div className="flex gap-1">
                  {DENSITY_OPTIONS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={preferences.taskDensity === d.value}
                      onClick={() => void updatePreferences({ taskDensity: d.value })}
                      className={`dewdrop-focus rounded px-2 py-0.5 text-[11px] ${
                        preferences.taskDensity === d.value
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div id="setting-reduce-motion">
                <SettingToggle
                  label="Reduce motion"
                  checked={globalPreferences.reduceMotion}
                  onChange={(checked) => void updatePreferences({ reduceMotion: checked })}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setHexDraft("");
                setHexError(null);
                void resetAppearance();
              }}
              className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset appearance to defaults
            </button>
          </div>
        )}

        {settingsSection === "general" && (
          <div
            id="setting-launch-at-startup"
            role="tabpanel"
            aria-label="General settings"
            className="space-y-3"
          >
            <div id="setting-remember-position" className="dewdrop-surface space-y-1 p-3">
              <SettingToggle
                label="Always on top"
                checked={preferences.alwaysOnTop}
                onChange={(checked) => void updatePreferences({ alwaysOnTop: checked })}
              />
              <SettingToggle
                label="Launch at startup"
                checked={preferences.launchAtStartup}
                onChange={(checked) => void updatePreferences({ launchAtStartup: checked })}
              />
              <SettingToggle
                label="Remember window position"
                checked={preferences.rememberPosition}
                onChange={(checked) => void updatePreferences({ rememberPosition: checked })}
              />
              <SettingToggle
                label="Remember window size"
                checked={preferences.rememberSize}
                onChange={(checked) => void updatePreferences({ rememberSize: checked })}
              />
              <SettingToggle
                label="Lock widget position"
                checked={preferences.lockPosition}
                onChange={(checked) => void updatePreferences({ lockPosition: checked })}
              />
              <SettingToggle
                label="Lock widget size"
                checked={preferences.lockSize}
                onChange={(checked) => void updatePreferences({ lockSize: checked })}
              />
              <SettingToggle
                label="Auto-focus task input when opened"
                checked={preferences.autoFocusComposer}
                onChange={(checked) => void updatePreferences({ autoFocusComposer: checked })}
              />
              <SettingToggle
                label="Show remaining task count"
                checked={preferences.showTaskCount}
                onChange={(checked) => void updatePreferences({ showTaskCount: checked })}
              />
            </div>

            <div className="dewdrop-surface space-y-1.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">Status</span>
                <span
                  className={`text-[11px] font-medium ${
                    !preferences.globalShortcutEnabled
                      ? "text-[var(--text-muted)]"
                      : shortcutStatus?.registered !== false
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--danger-text)]"
                  }`}
                >
                  {!preferences.globalShortcutEnabled
                    ? "Disabled"
                    : shortcutStatus?.registered === false
                      ? shortcutStatus.conflict
                        ? "Conflict"
                        : "Not registered"
                      : "Registered"}
                </span>
              </div>
              <SettingToggle
                label="Global summon shortcut"
                checked={preferences.globalShortcutEnabled}
                onChange={(checked) => void updatePreferences({ globalShortcutEnabled: checked })}
              />
              {preferences.globalShortcutEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label="Global keyboard shortcut"
                    type="text"
                    readOnly
                    value={isCapturingShortcut ? "Press shortcut..." : preferences.globalShortcut}
                    onFocus={() => setIsCapturingShortcut(true)}
                    onBlur={() => setIsCapturingShortcut(false)}
                    onKeyDown={handleShortcutKeyDown}
                    className="dewdrop-focus min-w-0 flex-1 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--text-primary)]"
                  />
                  {shortcutStatus && !shortcutStatus.registered && (
                    <button
                      type="button"
                      onClick={() => void retryGlobalShortcut()}
                      className="dewdrop-focus shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Reset global shortcut"
                    title="Reset to Ctrl+Shift+Space"
                    onClick={() => void updatePreferences({ globalShortcut: "Ctrl+Shift+Space" })}
                    className="dewdrop-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              {shortcutStatus &&
                shortcutStatus.enabled &&
                !shortcutStatus.registered &&
                shortcutStatus.error && (
                  <p role="alert" className="text-[11px] text-[var(--danger-text)]">
                    {shortcutStatus.error}
                  </p>
                )}
              {error && (
                <p role="alert" className="text-[11px] text-[var(--danger-text)]">
                  {error}
                </p>
              )}
            </div>

            <div className="dewdrop-surface space-y-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Quick Capture
                </span>
                <span
                  className={`text-[11px] font-medium ${
                    !preferences.quickCaptureEnabled
                      ? "text-[var(--text-muted)]"
                      : quickCaptureShortcutStatus?.registered !== false
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--danger-text)]"
                  }`}
                >
                  {!preferences.quickCaptureEnabled
                    ? "Disabled"
                    : quickCaptureShortcutStatus?.registered === false
                      ? quickCaptureShortcutStatus.conflict
                        ? "Conflict"
                        : "Not registered"
                      : "Registered"}
                </span>
              </div>
              <SettingToggle
                label="Quick Capture shortcut"
                checked={preferences.quickCaptureEnabled}
                onChange={(checked) => void updatePreferences({ quickCaptureEnabled: checked })}
              />
              {preferences.quickCaptureEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label="Quick Capture keyboard shortcut"
                    type="text"
                    readOnly
                    value={
                      isCapturingQcShortcut ? "Press shortcut..." : preferences.quickCaptureShortcut
                    }
                    onFocus={() => setIsCapturingQcShortcut(true)}
                    onBlur={() => setIsCapturingQcShortcut(false)}
                    onKeyDown={handleQcShortcutKeyDown}
                    className="dewdrop-focus min-w-0 flex-1 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--text-primary)]"
                  />
                  {quickCaptureShortcutStatus && !quickCaptureShortcutStatus.registered && (
                    <button
                      type="button"
                      onClick={() => void retryQuickCaptureShortcut()}
                      className="dewdrop-focus shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Reset Quick Capture shortcut"
                    title="Reset to Ctrl+Shift+A"
                    onClick={() => void updatePreferences({ quickCaptureShortcut: "Ctrl+Shift+A" })}
                    className="dewdrop-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              {quickCaptureShortcutStatus &&
                quickCaptureShortcutStatus.enabled &&
                !quickCaptureShortcutStatus.registered &&
                quickCaptureShortcutStatus.error && (
                  <p role="alert" className="text-[11px] text-[var(--danger-text)]">
                    {quickCaptureShortcutStatus.error}
                  </p>
                )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label htmlFor="qc-default-list" className="text-[12px] text-[var(--text-primary)]">
                  Default list
                </label>
                <select
                  id="qc-default-list"
                  value={preferences.quickCaptureDefaultListId ?? ""}
                  onChange={(e) =>
                    void updatePreferences(
                      e.target.value
                        ? { quickCaptureDefaultListId: e.target.value }
                        : { clearQuickCaptureDefaultListId: true },
                    )
                  }
                  className="dewdrop-focus max-w-[140px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
                >
                  <option value="">Active list</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <SettingToggle
                label="Remember last selected list"
                checked={preferences.quickCaptureRememberLastList}
                onChange={(checked) =>
                  void updatePreferences({ quickCaptureRememberLastList: checked })
                }
              />
              <SettingToggle
                label="Keep open after saving"
                checked={preferences.quickCaptureKeepOpen}
                onChange={(checked) => void updatePreferences({ quickCaptureKeepOpen: checked })}
              />
              <SettingToggle
                label="Preserve unsaved draft"
                checked={preferences.quickCapturePreserveDraft}
                onChange={(checked) =>
                  void updatePreferences({ quickCapturePreserveDraft: checked })
                }
              />
              <button
                type="button"
                onClick={() => void openQuickCapture()}
                className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                Test Quick Capture
              </button>
            </div>
          </div>
        )}

        {settingsSection === "tasks" && (
          <div
            id="setting-tasks-behavior"
            role="tabpanel"
            aria-label="Task settings"
            className="dewdrop-surface space-y-1 p-3"
          >
            <SettingToggle
              label="Show completed tasks"
              checked={preferences.showCompleted}
              onChange={(checked) => void updatePreferences({ showCompleted: checked })}
            />
            <SettingToggle
              label="Move completed tasks to bottom"
              checked={preferences.moveCompletedToBottom}
              onChange={(checked) => void updatePreferences({ moveCompletedToBottom: checked })}
            />
            <SettingToggle
              label="Sort tasks by priority"
              checked={preferences.sortByPriority}
              onChange={(checked) => void updatePreferences({ sortByPriority: checked })}
            />
            <SettingToggle
              label="Smart date parsing"
              checked={preferences.smartParsingEnabled}
              onChange={(checked) => void updatePreferences({ smartParsingEnabled: checked })}
            />
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Subtasks
              </p>
              <SettingToggle
                label="Show progress bars"
                checked={preferences.showSubtaskProgress}
                onChange={(checked) => void updatePreferences({ showSubtaskProgress: checked })}
              />
              <SettingToggle
                label="Automatically complete parent tasks"
                checked={preferences.autoCompleteParentOnSubtasks}
                onChange={(checked) =>
                  void updatePreferences({ autoCompleteParentOnSubtasks: checked })
                }
              />
            </div>
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Tags
              </p>
              <SettingToggle
                label="Recognize hashtags while typing"
                checked={preferences.smartHashtagsEnabled}
                onChange={(checked) => void updatePreferences({ smartHashtagsEnabled: checked })}
              />
              <SettingToggle
                label="Show tags on task rows"
                checked={preferences.showTagsOnTasks}
                onChange={(checked) => void updatePreferences({ showTagsOnTasks: checked })}
              />
              <div className="mt-2">
                <TagManager />
              </div>
            </div>
          </div>
        )}

        {settingsSection === "reminders" && (
          <div
            id="setting-reminders-main"
            role="tabpanel"
            aria-label="Reminder settings"
            className="dewdrop-surface space-y-2 p-3"
          >
            <SettingToggle
              label="Enable reminders"
              checked={preferences.remindersEnabled}
              onChange={(checked) => void updatePreferences({ remindersEnabled: checked })}
            />

            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="default-reminder-time"
                className="text-[12.5px] text-[var(--text-primary)]"
              >
                Default reminder time
              </label>
              <input
                id="default-reminder-time"
                type="time"
                value={preferences.defaultReminderTime}
                onChange={(event) => {
                  if (event.target.value) {
                    void updatePreferences({ defaultReminderTime: event.target.value });
                  }
                }}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[12px] text-[var(--text-primary)]"
              />
            </div>

            <SettingToggle
              label="Notification sound"
              checked={preferences.reminderSoundEnabled}
              onChange={(checked) => void updatePreferences({ reminderSoundEnabled: checked })}
            />

            <SettingToggle
              label="Quiet hours"
              checked={preferences.quietHoursEnabled}
              onChange={(checked) => void updatePreferences({ quietHoursEnabled: checked })}
            />

            {preferences.quietHoursEnabled && (
              <div className="flex items-center justify-between gap-2 pl-2 text-[11.5px] text-[var(--text-secondary)]">
                <input
                  aria-label="Quiet hours start"
                  type="time"
                  value={preferences.quietHoursStart}
                  onChange={(event) => {
                    if (event.target.value) {
                      void updatePreferences({ quietHoursStart: event.target.value });
                    }
                  }}
                  className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]"
                />
                <span>to</span>
                <input
                  aria-label="Quiet hours end"
                  type="time"
                  value={preferences.quietHoursEnd}
                  onChange={(event) => {
                    if (event.target.value) {
                      void updatePreferences({ quietHoursEnd: event.target.value });
                    }
                  }}
                  className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="missed-reminder-select"
                className="text-[12.5px] text-[var(--text-primary)]"
              >
                Missed reminders
              </label>
              <select
                id="missed-reminder-select"
                value={preferences.missedReminderBehavior}
                onChange={(event) =>
                  void updatePreferences({
                    missedReminderBehavior: event.target.value as MissedReminderBehavior,
                  })
                }
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
              >
                <option value="notifyOnce">Notify once</option>
                <option value="skip">Skip missed</option>
              </select>
            </div>

            <SettingToggle
              label="Show task titles in notifications"
              checked={preferences.showTaskTitleInNotifications}
              onChange={(checked) =>
                void updatePreferences({ showTaskTitleInNotifications: checked })
              }
            />

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2">
              {notificationDiagnostics?.status === "disabled" ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[var(--radius-sm)] border border-[var(--danger-text)]/30 bg-[var(--danger-soft)] p-2 text-[11.5px] text-[var(--text-primary)]"
                >
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger-text)]"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p className="font-medium">Windows notifications are disabled</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {notificationDiagnostics.restrictionReason === "app_disabled"
                          ? "Per-app notifications for Dewdrop are turned off in Windows Settings. Reminders and Focus alerts may not appear until enabled."
                          : "Reminders and Focus alerts may not appear until you enable notifications in Windows Settings."}
                      </p>
                      {!preferences.remindersEnabled && (
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          Dewdrop reminders are also turned off above.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]"
                >
                  <span>
                    Windows notifications:{" "}
                    <span className="font-medium text-[var(--text-secondary)]">
                      {notificationDiagnostics?.status === "available"
                        ? "Available"
                        : "Status unavailable"}
                    </span>
                    {notificationDiagnostics?.status === "available" &&
                      " (subject to Focus Assist)"}
                  </span>
                  <span className="capitalize">Permission: {permissionState}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {notificationDiagnostics?.canOpenSystemSettings && (
                  <button
                    type="button"
                    onClick={async () => {
                      setNotificationFeedback(null);
                      try {
                        await openSystemNotificationSettings();
                      } catch (err) {
                        setNotificationFeedback({
                          tone: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Could not open Windows notification settings.",
                        });
                      }
                    }}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    Open Windows Settings
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    setNotificationFeedback(null);
                    try {
                      await sendTestNotification();
                      await refreshNotificationDiagnostics();
                      setNotificationFeedback(
                        notificationDiagnostics?.status === "disabled"
                          ? {
                              tone: "warning",
                              text: "Sent to Windows, but Windows notifications are currently disabled.",
                            }
                          : {
                              tone: "info",
                              text: "Test notification sent to Windows (delivery depends on Focus Assist).",
                            },
                      );
                    } catch (err) {
                      setNotificationFeedback({
                        tone: "error",
                        text:
                          err instanceof Error ? err.message : "Failed to send test notification.",
                      });
                    }
                  }}
                  className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <Bell className="h-3 w-3" aria-hidden="true" />
                  Send Test Notification
                </button>

                <button
                  type="button"
                  aria-label="Refresh notification status"
                  disabled={isRefreshingDiagnostics}
                  onClick={() => void refreshNotificationDiagnostics()}
                  className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isRefreshingDiagnostics ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Refresh status
                </button>
              </div>

              {notificationFeedback && (
                <p
                  role="status"
                  aria-live="polite"
                  className={`text-[10.5px] ${
                    notificationFeedback.tone === "error" || notificationFeedback.tone === "warning"
                      ? "text-[var(--danger-text)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {notificationFeedback.text}
                </p>
              )}
            </div>
          </div>
        )}

        {settingsSection === "focus" && (
          <div
            id="setting-focus-intervals"
            role="tabpanel"
            aria-label="Focus settings"
            className="dewdrop-surface space-y-2.5 p-3"
          >
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <span>Focus (min)</span>
                <input
                  aria-label="Focus duration minutes"
                  type="number"
                  min={1}
                  max={180}
                  value={preferences.focusDurationMinutes}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 180) {
                      void updatePreferences({ focusDurationMinutes: v });
                    }
                  }}
                  className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[12px] text-[var(--text-primary)] tabular-nums"
                />
              </label>
              <label className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <span>Short break (min)</span>
                <input
                  aria-label="Short break duration minutes"
                  type="number"
                  min={1}
                  max={60}
                  value={preferences.shortBreakMinutes}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 60) {
                      void updatePreferences({ shortBreakMinutes: v });
                    }
                  }}
                  className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[12px] text-[var(--text-primary)] tabular-nums"
                />
              </label>
              <label className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <span>Long break (min)</span>
                <input
                  aria-label="Long break duration minutes"
                  type="number"
                  min={1}
                  max={90}
                  value={preferences.longBreakMinutes}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 90) {
                      void updatePreferences({ longBreakMinutes: v });
                    }
                  }}
                  className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[12px] text-[var(--text-primary)] tabular-nums"
                />
              </label>
              <label className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <span>Sessions / long break</span>
                <input
                  aria-label="Sessions before long break"
                  type="number"
                  min={1}
                  max={12}
                  value={preferences.sessionsBeforeLongBreak}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 12) {
                      void updatePreferences({ sessionsBeforeLongBreak: v });
                    }
                  }}
                  className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[12px] text-[var(--text-primary)] tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
              <SettingToggle
                label="Auto-start breaks"
                checked={preferences.focusAutoStartBreaks}
                onChange={(checked) => void updatePreferences({ focusAutoStartBreaks: checked })}
              />
              <SettingToggle
                label="Auto-start next focus session"
                checked={preferences.focusAutoStartNext}
                onChange={(checked) => void updatePreferences({ focusAutoStartNext: checked })}
              />
              <SettingToggle
                label="Completion notifications"
                checked={preferences.focusNotificationsEnabled}
                onChange={(checked) =>
                  void updatePreferences({ focusNotificationsEnabled: checked })
                }
              />
              <SettingToggle
                label="Completion sound"
                checked={preferences.focusSoundEnabled}
                onChange={(checked) => void updatePreferences({ focusSoundEnabled: checked })}
              />
              <p className="text-[10.5px] text-[var(--text-muted)]">
                Uses the Windows notification sound when completion notifications are enabled.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void resetFocusPreferences()}
              className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset focus preferences to defaults
            </button>
          </div>
        )}

        {(settingsSection === "time" || (embedded && settingsSection === "focus")) && (
          <div
            id="setting-time-tracking"
            role="tabpanel"
            aria-label="Time tracking settings"
            className="dewdrop-surface space-y-2 p-3"
          >
            <div className="space-y-1">
              <SettingToggle
                label="Show tracked time on task rows"
                checked={preferences.showTrackedTimeOnTasks}
                onChange={(checked) => void updatePreferences({ showTrackedTimeOnTasks: checked })}
              />
              <SettingToggle
                label="Show task estimates"
                checked={preferences.showTaskEstimates}
                onChange={(checked) => void updatePreferences({ showTaskEstimates: checked })}
              />
              <SettingToggle
                label="Show estimate progress bar"
                checked={preferences.showEstimateProgress}
                onChange={(checked) => void updatePreferences({ showEstimateProgress: checked })}
              />
              <SettingToggle
                label="Include Pomodoro focus time in totals"
                checked={preferences.includeFocusInTimeTotals}
                onChange={async (checked) => {
                  await updatePreferences({ includeFocusInTimeTotals: checked });
                  await appStore.getState().refreshTimeTotals();
                }}
              />
              <SettingToggle
                label="Confirm before switching active timers"
                checked={preferences.confirmTimerSwitch}
                onChange={(checked) => void updatePreferences({ confirmTimerSwitch: checked })}
              />
            </div>

            <button
              type="button"
              onClick={() => void resetTimeTrackingPreferences()}
              className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset time tracking preferences
            </button>
          </div>
        )}

        {settingsSection === "data" && (
          <div
            id="setting-data-backup"
            role="tabpanel"
            aria-label="Data and backup settings"
            className="dewdrop-surface space-y-2 p-3"
          >
            <label className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-row)] p-2 text-[11px]">
              <input
                type="checkbox"
                checked={includeBackupImages}
                onChange={(e) => setIncludeBackupImages(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent-primary)]"
              />
              <span className="leading-snug text-[var(--text-secondary)]">
                Include background images in JSON backup (increases file size and may include
                personal photos).
              </span>
            </label>
            <p className="px-1 text-[10.5px] leading-snug text-[var(--text-muted)]">
              Local file and folder attachments are stored as path references only and are not
              copied into backups.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  clearError();
                  setBackupStatus(null);
                  const savedPath = await exportBackupJson(includeBackupImages);
                  if (savedPath) setBackupStatus("Saved JSON backup.");
                }}
                className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={async () => {
                  clearError();
                  setBackupStatus(null);
                  const savedPath = await exportBackupMarkdown();
                  if (savedPath) setBackupStatus("Saved Markdown export.");
                }}
                className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Markdown
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                clearError();
                setBackupStatus(null);
                setConfirmReplace(false);
                setActivateImportedReminders(false);
                const preview = await pickAndPreviewBackup();
                if (preview) setBackupPreview(preview);
              }}
              className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import Backup...
            </button>

            {backupPreview && (
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] p-2.5 text-[11.5px]">
                <p className="font-medium text-[var(--text-primary)]">
                  Preview: {backupPreview.listCount} list(s), {backupPreview.taskCount} task(s)
                </p>
                {backupPreview.reminderCount > 0 && (
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={activateImportedReminders}
                      onChange={(event) => setActivateImportedReminders(event.target.checked)}
                      className="dewdrop-focus h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                    />
                    Activate {backupPreview.reminderCount} imported reminder(s)
                  </label>
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      clearError();
                      const msg = await importBackup(
                        backupPreview.importToken,
                        "merge",
                        activateImportedReminders,
                      );
                      setBackupPreview(null);
                      setConfirmReplace(false);
                      if (msg) setBackupStatus(msg);
                    }}
                    className="dewdrop-focus flex-1 rounded bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
                  >
                    Merge
                  </button>
                  {confirmReplace ? (
                    <button
                      type="button"
                      onClick={async () => {
                        clearError();
                        const msg = await importBackup(
                          backupPreview.importToken,
                          "replace",
                          activateImportedReminders,
                        );
                        setBackupPreview(null);
                        setConfirmReplace(false);
                        if (msg) setBackupStatus(msg);
                      }}
                      className="dewdrop-focus flex-1 rounded bg-[var(--danger-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--danger-text)]"
                    >
                      Confirm Replace
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(true)}
                      className="dewdrop-focus flex-1 rounded border border-[var(--border-strong)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                    >
                      Replace
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setBackupPreview(null);
                      setConfirmReplace(false);
                      void clearPendingBackupSelection();
                    }}
                    className="dewdrop-focus rounded px-2 py-1 text-[11px] text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {backupStatus && (
              <p role="status" className="text-[11px] text-[var(--accent-primary)]">
                {backupStatus}
              </p>
            )}
            {error && (
              <p role="alert" className="text-[11px] text-[var(--danger-text)]">
                {error}
              </p>
            )}
          </div>
        )}

        {settingsSection === "widgets" && (
          <div id="setting-widgets-manager">
            <WidgetManagerSection />
          </div>
        )}
        {settingsSection === "notes" && (
          <div id="setting-notes-manager">
            <NotesManagerSection />
          </div>
        )}

        {settingsSection === "about" && (
          <div
            id="setting-about-dewdrop"
            role="tabpanel"
            aria-label="About Dewdrop"
            className="dewdrop-surface space-y-2 p-3.5 text-[12px]"
          >
            <div className="flex items-center gap-2.5">
              <BrandMark variant="gradient" size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">Dewdrop</span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    v{packageJson.version}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  A little clarity for your day.
                </p>
              </div>
            </div>
            <div className="space-y-0.5 border-t border-[var(--border-subtle)] pt-2 text-[11.5px] text-[var(--text-secondary)]">
              <p>Repository: github.com/MohitXCode/Dewdrop</p>
              <p>License: MIT · Copyright (c) 2026 MohitXCode</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Built with Tauri v2, Rust, React, TypeScript &amp; SQLite.
              </p>
            </div>
            <div
              id="setting-replay-onboarding"
              className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">Welcome tour</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Revisit the introduction without changing your tasks or notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void getDewdropAdapter().openOnboardingWindow(true)}
                className="dewdrop-surface shrink-0 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
              >
                Replay introduction
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
