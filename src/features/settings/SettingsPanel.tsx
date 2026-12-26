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
import { settingsStrings } from "./settingsStrings";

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
  { id: "appearance", label: settingsStrings.tabs.appearance },
  { id: "general", label: settingsStrings.tabs.general },
  { id: "widgets", label: settingsStrings.tabs.widgets },
  { id: "notes", label: settingsStrings.tabs.notes },
  { id: "tasks", label: settingsStrings.tabs.tasks },
  { id: "reminders", label: settingsStrings.tabs.reminders },
  { id: "focus", label: settingsStrings.tabs.focus },
  { id: "time", label: settingsStrings.tabs.time },
  { id: "data", label: settingsStrings.tabs.data },
  { id: "about", label: settingsStrings.tabs.about },
];

const THEME_PRESETS: { value: ThemePreset; label: string; swatch: string }[] = [
  { value: "dewdrop", label: settingsStrings.themePresets.dewdrop, swatch: "#638B80" },
  { value: "midnight", label: settingsStrings.themePresets.midnight, swatch: "#3B66B0" },
  { value: "lavender", label: settingsStrings.themePresets.lavender, swatch: "#7658A6" },
  { value: "ocean", label: settingsStrings.themePresets.ocean, swatch: "#25788F" },
  { value: "forest", label: settingsStrings.themePresets.forest, swatch: "#3F7A54" },
  { value: "rose", label: settingsStrings.themePresets.rose, swatch: "#A84E68" },
  { value: "sand", label: settingsStrings.themePresets.sand, swatch: "#8C6B3F" },
  { value: "graphite", label: settingsStrings.themePresets.graphite, swatch: "#4C525C" },
];

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "system", label: settingsStrings.themeModes.system },
  { value: "light", label: settingsStrings.themeModes.light },
  { value: "dark", label: settingsStrings.themeModes.dark },
];

const ACCENT_OPTIONS: { value: AccentColor; label: string; swatch: string }[] = [
  { value: "sage", label: settingsStrings.accentColors.sage, swatch: "#638B80" },
  { value: "sky", label: settingsStrings.accentColors.sky, swatch: "#4B7F9E" },
  { value: "sand", label: settingsStrings.accentColors.sand, swatch: "#8C704B" },
  { value: "slate", label: settingsStrings.accentColors.slate, swatch: "#596370" },
];

const MATERIAL_OPTIONS: { value: BackgroundMaterial; label: string }[] = [
  { value: "frosted", label: settingsStrings.materials.frosted },
  { value: "translucent", label: settingsStrings.materials.glass },
  { value: "solid", label: settingsStrings.materials.solid },
];

const RADIUS_OPTIONS: { value: CornerRadiusPreset; label: string }[] = [
  { value: "sharp", label: settingsStrings.radii.sharp },
  { value: "rounded", label: settingsStrings.radii.rounded },
  { value: "pill", label: settingsStrings.radii.pill },
];

const FONT_OPTIONS: { value: FontFamilyPreset; label: string }[] = [
  { value: "system", label: settingsStrings.fonts.systemDefault },
  { value: "segoeUi", label: settingsStrings.fonts.segoeUi },
  { value: "segoeUiVariable", label: settingsStrings.fonts.segoeUiVariable },
  { value: "inter", label: settingsStrings.fonts.inter },
  { value: "mono", label: settingsStrings.fonts.monospace },
];

const FONT_SIZE_OPTIONS: { value: FontSizePreset; label: string }[] = [
  { value: "small", label: settingsStrings.fontSizes.small },
  { value: "default", label: settingsStrings.fontSizes.default },
  { value: "large", label: settingsStrings.fontSizes.large },
  { value: "extraLarge", label: settingsStrings.fontSizes.xl },
];

const DENSITY_OPTIONS: { value: TaskDensity; label: string }[] = [
  { value: "compact", label: settingsStrings.densities.compact },
  { value: "comfortable", label: settingsStrings.densities.comfortable },
  { value: "spacious", label: settingsStrings.densities.spacious },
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

export function SettingsPanel() {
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
  const resetAppearance = useAppStore((state) => state.resetAppearance);
  const resetFocusPreferences = useAppStore((state) => state.resetFocusPreferences);
  const resetTimeTrackingPreferences = useAppStore((state) => state.resetTimeTrackingPreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const exportBackupJson = useAppStore((state) => state.exportBackupJson);
  const exportBackupMarkdown = useAppStore((state) => state.exportBackupMarkdown);
  const pickAndPreviewBackup = useAppStore((state) => state.pickAndPreviewBackup);
  const importBackup = useAppStore((state) => state.importBackup);
  const getNotificationPermissionState = useAppStore(
    (state) => state.getNotificationPermissionState,
  );
  const getNotificationDiagnostics = useAppStore((state) => state.getNotificationDiagnostics);
  const openSystemNotificationSettings = useAppStore(
    (state) => state.openSystemNotificationSettings,
  );
  const sendTestNotification = useAppStore((state) => state.sendTestNotification);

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
      void updatePreferences({ clearCustomAccentColor: true });
      return;
    }
    const normalized = normalizeHexColor(raw);
    if (!normalized) {
      setHexError(settingsStrings.appearance.invalidAccentHex);
      return;
    }
    setHexError(null);
    void updatePreferences({ customAccentColor: normalized });
  };

  const activeTabIndex = Math.max(
    0,
    SETTINGS_TABS.findIndex((t) => t.id === settingsSection),
  );
  const activeTabLabel = SETTINGS_TABS[activeTabIndex]?.label ?? settingsStrings.tabs.appearance;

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
      aria-label={settingsStrings.navigation.settings}
      className="@container/settings dewdrop-panel-enter flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Header + Adaptive Category Navigation */}
      <div className="border-b border-[var(--border-subtle)] px-4 pt-1 pb-2">
        <div className="flex items-center justify-between pb-2">
          <button
            type="button"
            onClick={toggleSettings}
            className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--motion-hover)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {settingsStrings.navigation.back}
          </button>
          <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
            {settingsStrings.navigation.settings}
          </h2>
          <span className="w-12" aria-hidden="true" />
        </div>

        {/* Compact (<400px): Active category selector with clean 2-column popover */}
        <div ref={categoryMenuRef} className="relative @[400px]/settings:hidden">
          <button
            ref={categoryButtonRef}
            type="button"
            aria-label={settingsStrings.navigation.category(activeTabLabel)}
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
              aria-label={settingsStrings.navigation.settingsCategories}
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
          aria-label={settingsStrings.navigation.settingsSections}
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

      <div className="dewdrop-scroll flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-4 py-3">
        {settingsSection === "appearance" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.appearance.appearanceSettings}
            className="space-y-3"
          >
            {/* Theme Presets */}
            <div className="dewdrop-surface space-y-2 p-3">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {settingsStrings.appearance.themePreset}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {THEME_PRESETS.map((preset) => {
                  const selected = preferences.themePreset === preset.value;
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
                className="grid grid-cols-3 gap-1.5 pt-1"
                role="radiogroup"
                aria-label={settingsStrings.appearance.themeMode}
              >
                {THEME_OPTIONS.map((option) => {
                  const selected = preferences.theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void updatePreferences({ theme: option.value })}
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
                  {settingsStrings.appearance.customBackground}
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
                        : settingsStrings.appearance.defaultBackground;
                    return activeWidget?.backgroundConfig
                      ? settingsStrings.appearance.customBackgroundDescription(label)
                      : settingsStrings.appearance.inheritedBackgroundDescription(label);
                  })()}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsLibrarySubpage(true)}
                  className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:opacity-90"
                >
                  <span>{settingsStrings.appearance.library}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBackgroundSubpage(true)}
                  className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
                >
                  <span>{settingsStrings.appearance.customize}</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Colors */}
            <div className="dewdrop-surface space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--text-primary)]">
                  {settingsStrings.appearance.accentColor}
                </span>
                <div className="flex items-center gap-1.5">
                  {ACCENT_OPTIONS.map((accent) => {
                    const selected =
                      !preferences.customAccentColor && preferences.accentColor === accent.value;
                    return (
                      <button
                        key={accent.value}
                        type="button"
                        aria-label={settingsStrings.appearance.accentLabel(accent.label)}
                        aria-pressed={selected}
                        onClick={() => {
                          setHexDraft("");
                          setHexError(null);
                          void updatePreferences({
                            accentColor: accent.value,
                            clearCustomAccentColor: true,
                          });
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
                  aria-label={settingsStrings.appearance.customAccentColorPicker}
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
                  aria-label={settingsStrings.appearance.customAccentHexCode}
                  type="text"
                  placeholder={settingsStrings.appearance.accentHexPlaceholder}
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
                {preferences.customAccentColor && (
                  <button
                    type="button"
                    onClick={() => {
                      setHexDraft("");
                      void updatePreferences({ clearCustomAccentColor: true });
                    }}
                    className="dewdrop-focus rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    {settingsStrings.appearance.reset}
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
            <div className="dewdrop-surface space-y-2.5 p-3">
              <div
                className="grid grid-cols-3 gap-1"
                role="radiogroup"
                aria-label={settingsStrings.appearance.backgroundMaterial}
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

              <div>
                <div className="mb-1 flex items-center justify-between text-[12px]">
                  <label htmlFor="opacity-slider" className="text-[var(--text-primary)]">
                    {settingsStrings.appearance.backgroundOpacity}
                  </label>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {preferences.backgroundMaterial === "solid"
                      ? "100%"
                      : `${Math.round(preferences.opacity * 100)}%`}
                  </span>
                </div>
                <input
                  id="opacity-slider"
                  type="range"
                  min={45}
                  max={100}
                  step={1}
                  disabled={preferences.backgroundMaterial === "solid"}
                  value={Math.round(preferences.opacity * 100)}
                  onChange={(event) =>
                    void updatePreferences({ opacity: Number(event.target.value) / 100 })
                  }
                  className="dewdrop-focus w-full accent-[var(--accent-primary)] disabled:opacity-45"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--text-primary)]">
                  {settingsStrings.appearance.cornerRadius}
                </span>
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
            <div className="dewdrop-surface space-y-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="font-family-select"
                  className="text-[12px] text-[var(--text-primary)]"
                >
                  {settingsStrings.appearance.font}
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
                <span className="text-[12px] text-[var(--text-primary)]">
                  {settingsStrings.appearance.fontSize}
                </span>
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
                <span className="text-[12px] text-[var(--text-primary)]">
                  {settingsStrings.appearance.density}
                </span>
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

              <SettingToggle
                label={settingsStrings.appearance.reduceMotion}
                checked={preferences.reduceMotion}
                onChange={(checked) => void updatePreferences({ reduceMotion: checked })}
              />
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
              {settingsStrings.appearance.resetAppearanceToDefaults}
            </button>
          </div>
        )}

        {settingsSection === "general" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.general.generalSettings}
            className="space-y-3"
          >
            <div className="dewdrop-surface space-y-1 p-3">
              <SettingToggle
                label={settingsStrings.general.alwaysOnTop}
                checked={preferences.alwaysOnTop}
                onChange={(checked) => void updatePreferences({ alwaysOnTop: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.launchAtStartup}
                checked={preferences.launchAtStartup}
                onChange={(checked) => void updatePreferences({ launchAtStartup: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.rememberWindowPosition}
                checked={preferences.rememberPosition}
                onChange={(checked) => void updatePreferences({ rememberPosition: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.rememberWindowSize}
                checked={preferences.rememberSize}
                onChange={(checked) => void updatePreferences({ rememberSize: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.lockWidgetPosition}
                checked={preferences.lockPosition}
                onChange={(checked) => void updatePreferences({ lockPosition: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.lockWidgetSize}
                checked={preferences.lockSize}
                onChange={(checked) => void updatePreferences({ lockSize: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.autoFocusTaskInputWhenOpened}
                checked={preferences.autoFocusComposer}
                onChange={(checked) => void updatePreferences({ autoFocusComposer: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.showRemainingTaskCount}
                checked={preferences.showTaskCount}
                onChange={(checked) => void updatePreferences({ showTaskCount: checked })}
              />
            </div>

            <div className="dewdrop-surface space-y-1.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  {settingsStrings.general.status}
                </span>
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
                    ? settingsStrings.general.disabled
                    : shortcutStatus?.registered === false
                      ? shortcutStatus.conflict
                        ? settingsStrings.general.conflict
                        : settingsStrings.general.notRegistered
                      : settingsStrings.general.registered}
                </span>
              </div>
              <SettingToggle
                label={settingsStrings.general.globalSummonShortcut}
                checked={preferences.globalShortcutEnabled}
                onChange={(checked) => void updatePreferences({ globalShortcutEnabled: checked })}
              />
              {preferences.globalShortcutEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label={settingsStrings.general.globalKeyboardShortcut}
                    type="text"
                    readOnly
                    value={
                      isCapturingShortcut
                        ? settingsStrings.general.pressShortcut
                        : preferences.globalShortcut
                    }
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
                      {settingsStrings.general.retry}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={settingsStrings.general.resetGlobalShortcut}
                    title={settingsStrings.general.resetGlobalShortcutTitle}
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
                  {settingsStrings.general.quickCapture}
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
                    ? settingsStrings.general.disabled
                    : quickCaptureShortcutStatus?.registered === false
                      ? quickCaptureShortcutStatus.conflict
                        ? settingsStrings.general.conflict
                        : settingsStrings.general.notRegistered
                      : settingsStrings.general.registered}
                </span>
              </div>
              <SettingToggle
                label={settingsStrings.general.quickCaptureShortcut}
                checked={preferences.quickCaptureEnabled}
                onChange={(checked) => void updatePreferences({ quickCaptureEnabled: checked })}
              />
              {preferences.quickCaptureEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label={settingsStrings.general.quickCaptureKeyboardShortcut}
                    type="text"
                    readOnly
                    value={
                      isCapturingQcShortcut
                        ? settingsStrings.general.pressShortcut
                        : preferences.quickCaptureShortcut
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
                      {settingsStrings.general.retry}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={settingsStrings.general.resetQuickCaptureShortcut}
                    title={settingsStrings.general.resetQuickCaptureShortcutTitle}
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
                  {settingsStrings.general.defaultList}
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
                  <option value="">{settingsStrings.general.activeList}</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <SettingToggle
                label={settingsStrings.general.rememberLastSelectedList}
                checked={preferences.quickCaptureRememberLastList}
                onChange={(checked) =>
                  void updatePreferences({ quickCaptureRememberLastList: checked })
                }
              />
              <SettingToggle
                label={settingsStrings.general.keepOpenAfterSaving}
                checked={preferences.quickCaptureKeepOpen}
                onChange={(checked) => void updatePreferences({ quickCaptureKeepOpen: checked })}
              />
              <SettingToggle
                label={settingsStrings.general.preserveUnsavedDraft}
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
                {settingsStrings.general.testQuickCapture}
              </button>
            </div>
          </div>
        )}

        {settingsSection === "tasks" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.tasks.taskSettings}
            className="dewdrop-surface space-y-1 p-3"
          >
            <SettingToggle
              label={settingsStrings.tasks.showCompletedTasks}
              checked={preferences.showCompleted}
              onChange={(checked) => void updatePreferences({ showCompleted: checked })}
            />
            <SettingToggle
              label={settingsStrings.tasks.moveCompletedTasksToBottom}
              checked={preferences.moveCompletedToBottom}
              onChange={(checked) => void updatePreferences({ moveCompletedToBottom: checked })}
            />
            <SettingToggle
              label={settingsStrings.tasks.sortTasksByPriority}
              checked={preferences.sortByPriority}
              onChange={(checked) => void updatePreferences({ sortByPriority: checked })}
            />
            <SettingToggle
              label={settingsStrings.tasks.smartDateParsing}
              checked={preferences.smartParsingEnabled}
              onChange={(checked) => void updatePreferences({ smartParsingEnabled: checked })}
            />
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {settingsStrings.tasks.subtasks}
              </p>
              <SettingToggle
                label={settingsStrings.tasks.showProgressBars}
                checked={preferences.showSubtaskProgress}
                onChange={(checked) => void updatePreferences({ showSubtaskProgress: checked })}
              />
              <SettingToggle
                label={settingsStrings.tasks.automaticallyCompleteParentTasks}
                checked={preferences.autoCompleteParentOnSubtasks}
                onChange={(checked) =>
                  void updatePreferences({ autoCompleteParentOnSubtasks: checked })
                }
              />
            </div>
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {settingsStrings.tasks.tags}
              </p>
              <SettingToggle
                label={settingsStrings.tasks.recognizeHashtagsWhileTyping}
                checked={preferences.smartHashtagsEnabled}
                onChange={(checked) => void updatePreferences({ smartHashtagsEnabled: checked })}
              />
              <SettingToggle
                label={settingsStrings.tasks.showTagsOnTaskRows}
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
            role="tabpanel"
            aria-label={settingsStrings.reminders.reminderSettings}
            className="dewdrop-surface space-y-2 p-3"
          >
            <SettingToggle
              label={settingsStrings.reminders.enableReminders}
              checked={preferences.remindersEnabled}
              onChange={(checked) => void updatePreferences({ remindersEnabled: checked })}
            />

            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="default-reminder-time"
                className="text-[12.5px] text-[var(--text-primary)]"
              >
                {settingsStrings.reminders.defaultReminderTime}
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
              label={settingsStrings.reminders.notificationSound}
              checked={preferences.reminderSoundEnabled}
              onChange={(checked) => void updatePreferences({ reminderSoundEnabled: checked })}
            />

            <SettingToggle
              label={settingsStrings.reminders.quietHours}
              checked={preferences.quietHoursEnabled}
              onChange={(checked) => void updatePreferences({ quietHoursEnabled: checked })}
            />

            {preferences.quietHoursEnabled && (
              <div className="flex items-center justify-between gap-2 pl-2 text-[11.5px] text-[var(--text-secondary)]">
                <input
                  aria-label={settingsStrings.reminders.quietHoursStart}
                  type="time"
                  value={preferences.quietHoursStart}
                  onChange={(event) => {
                    if (event.target.value) {
                      void updatePreferences({ quietHoursStart: event.target.value });
                    }
                  }}
                  className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]"
                />
                <span>{settingsStrings.reminders.to}</span>
                <input
                  aria-label={settingsStrings.reminders.quietHoursEnd}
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
                {settingsStrings.reminders.missedReminders}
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
                <option value="notifyOnce">{settingsStrings.reminders.notifyOnce}</option>
                <option value="skip">{settingsStrings.reminders.skipMissed}</option>
              </select>
            </div>

            <SettingToggle
              label={settingsStrings.reminders.showTaskTitlesInNotifications}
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
                      <p className="font-medium">
                        {settingsStrings.reminders.windowsNotificationsAreDisabled}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {notificationDiagnostics.restrictionReason === "app_disabled"
                          ? settingsStrings.reminders.appNotificationsDisabledDescription
                          : settingsStrings.reminders.globalNotificationsDisabledDescription}
                      </p>
                      {!preferences.remindersEnabled && (
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          {settingsStrings.reminders.remindersAlsoDisabled}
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
                    {settingsStrings.reminders.windowsNotifications}{" "}
                    <span className="font-medium text-[var(--text-secondary)]">
                      {notificationDiagnostics?.status === "available"
                        ? settingsStrings.reminders.available
                        : settingsStrings.reminders.statusUnavailable}
                    </span>
                    {notificationDiagnostics?.status === "available" &&
                      settingsStrings.reminders.focusAssistSuffix}
                  </span>
                  <span className="capitalize">
                    {settingsStrings.reminders.permission(permissionState)}
                  </span>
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
                              : settingsStrings.reminders.openNotificationSettingsError,
                        });
                      }
                    }}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    {settingsStrings.reminders.openWindowsSettings}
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
                              text: settingsStrings.reminders.notificationSentWhileDisabled,
                            }
                          : {
                              tone: "info",
                              text: settingsStrings.reminders.testNotificationSent,
                            },
                      );
                    } catch (err) {
                      setNotificationFeedback({
                        tone: "error",
                        text:
                          err instanceof Error
                            ? err.message
                            : settingsStrings.reminders.testNotificationError,
                      });
                    }
                  }}
                  className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <Bell className="h-3 w-3" aria-hidden="true" />
                  {settingsStrings.reminders.sendTestNotification}
                </button>

                <button
                  type="button"
                  aria-label={settingsStrings.reminders.refreshNotificationStatus}
                  disabled={isRefreshingDiagnostics}
                  onClick={() => void refreshNotificationDiagnostics()}
                  className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isRefreshingDiagnostics ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  {settingsStrings.reminders.refreshStatus}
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
            role="tabpanel"
            aria-label={settingsStrings.focus.focusSettings}
            className="dewdrop-surface space-y-2.5 p-3"
          >
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <span>{settingsStrings.focus.focusMin}</span>
                <input
                  aria-label={settingsStrings.focus.focusDurationMinutes}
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
                <span>{settingsStrings.focus.shortBreakMin}</span>
                <input
                  aria-label={settingsStrings.focus.shortBreakDurationMinutes}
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
                <span>{settingsStrings.focus.longBreakMin}</span>
                <input
                  aria-label={settingsStrings.focus.longBreakDurationMinutes}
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
                <span>{settingsStrings.focus.sessionsLongBreak}</span>
                <input
                  aria-label={settingsStrings.focus.sessionsBeforeLongBreak}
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
                label={settingsStrings.focus.autoStartBreaks}
                checked={preferences.focusAutoStartBreaks}
                onChange={(checked) => void updatePreferences({ focusAutoStartBreaks: checked })}
              />
              <SettingToggle
                label={settingsStrings.focus.autoStartNextFocusSession}
                checked={preferences.focusAutoStartNext}
                onChange={(checked) => void updatePreferences({ focusAutoStartNext: checked })}
              />
              <SettingToggle
                label={settingsStrings.focus.completionNotifications}
                checked={preferences.focusNotificationsEnabled}
                onChange={(checked) =>
                  void updatePreferences({ focusNotificationsEnabled: checked })
                }
              />
              <SettingToggle
                label={settingsStrings.focus.completionSound}
                checked={preferences.focusSoundEnabled}
                onChange={(checked) => void updatePreferences({ focusSoundEnabled: checked })}
              />
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {settingsStrings.focus.completionSoundDescription}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void resetFocusPreferences()}
              className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {settingsStrings.focus.resetFocusPreferencesToDefaults}
            </button>
          </div>
        )}

        {settingsSection === "time" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.time.timeTrackingSettings}
            className="dewdrop-surface space-y-2 p-3"
          >
            <div className="space-y-1">
              <SettingToggle
                label={settingsStrings.time.showTrackedTimeOnTaskRows}
                checked={preferences.showTrackedTimeOnTasks}
                onChange={(checked) => void updatePreferences({ showTrackedTimeOnTasks: checked })}
              />
              <SettingToggle
                label={settingsStrings.time.showTaskEstimates}
                checked={preferences.showTaskEstimates}
                onChange={(checked) => void updatePreferences({ showTaskEstimates: checked })}
              />
              <SettingToggle
                label={settingsStrings.time.showEstimateProgressBar}
                checked={preferences.showEstimateProgress}
                onChange={(checked) => void updatePreferences({ showEstimateProgress: checked })}
              />
              <SettingToggle
                label={settingsStrings.time.includePomodoroFocusTimeInTotals}
                checked={preferences.includeFocusInTimeTotals}
                onChange={async (checked) => {
                  await updatePreferences({ includeFocusInTimeTotals: checked });
                  await appStore.getState().refreshTimeTotals();
                }}
              />
              <SettingToggle
                label={settingsStrings.time.confirmBeforeSwitchingActiveTimers}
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
              {settingsStrings.time.resetTimeTrackingPreferences}
            </button>
          </div>
        )}

        {settingsSection === "data" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.data.dataAndBackupSettings}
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
                {settingsStrings.data.includeBackupImagesDescription}
              </span>
            </label>
            <p className="px-1 text-[10.5px] leading-snug text-[var(--text-muted)]">
              {settingsStrings.data.attachmentsBackupDescription}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  clearError();
                  setBackupStatus(null);
                  const savedPath = await exportBackupJson(includeBackupImages);
                  if (savedPath) setBackupStatus(settingsStrings.data.savedJsonBackup);
                }}
                className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {settingsStrings.data.exportJson}
              </button>
              <button
                type="button"
                onClick={async () => {
                  clearError();
                  setBackupStatus(null);
                  const savedPath = await exportBackupMarkdown();
                  if (savedPath) setBackupStatus(settingsStrings.data.savedMarkdownExport);
                }}
                className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {settingsStrings.data.markdown}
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
              {settingsStrings.data.importBackup}
            </button>

            {backupPreview && (
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] p-2.5 text-[11.5px]">
                <p className="font-medium text-[var(--text-primary)]">
                  {settingsStrings.data.preview(backupPreview.listCount, backupPreview.taskCount)}
                </p>
                {backupPreview.reminderCount > 0 && (
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={activateImportedReminders}
                      onChange={(event) => setActivateImportedReminders(event.target.checked)}
                      className="dewdrop-focus h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                    />
                    {settingsStrings.data.activateImportedReminders(backupPreview.reminderCount)}
                  </label>
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      clearError();
                      const msg = await importBackup(
                        backupPreview.filePath,
                        "merge",
                        activateImportedReminders,
                      );
                      setBackupPreview(null);
                      setConfirmReplace(false);
                      if (msg) setBackupStatus(msg);
                    }}
                    className="dewdrop-focus flex-1 rounded bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
                  >
                    {settingsStrings.data.merge}
                  </button>
                  {confirmReplace ? (
                    <button
                      type="button"
                      onClick={async () => {
                        clearError();
                        const msg = await importBackup(
                          backupPreview.filePath,
                          "replace",
                          activateImportedReminders,
                        );
                        setBackupPreview(null);
                        setConfirmReplace(false);
                        if (msg) setBackupStatus(msg);
                      }}
                      className="dewdrop-focus flex-1 rounded bg-[var(--danger-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--danger-text)]"
                    >
                      {settingsStrings.data.confirmReplace}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(true)}
                      className="dewdrop-focus flex-1 rounded border border-[var(--border-strong)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                    >
                      {settingsStrings.data.replace}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setBackupPreview(null);
                      setConfirmReplace(false);
                    }}
                    className="dewdrop-focus rounded px-2 py-1 text-[11px] text-[var(--text-muted)]"
                  >
                    {settingsStrings.data.cancel}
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

        {settingsSection === "widgets" && <WidgetManagerSection />}
        {settingsSection === "notes" && <NotesManagerSection />}

        {settingsSection === "about" && (
          <div
            role="tabpanel"
            aria-label={settingsStrings.about.aboutDewdrop}
            className="dewdrop-surface space-y-2 p-3.5 text-[12px]"
          >
            <div className="flex items-center gap-2.5">
              <BrandMark variant="gradient" size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {settingsStrings.about.dewdrop}
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {settingsStrings.about.version(packageJson.version)}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {settingsStrings.about.tagline}
                </p>
              </div>
            </div>
            <div className="space-y-0.5 border-t border-[var(--border-subtle)] pt-2 text-[11.5px] text-[var(--text-secondary)]">
              <p>{settingsStrings.about.repository}</p>
              <p>{settingsStrings.about.license}</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {settingsStrings.about.builtWith}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
