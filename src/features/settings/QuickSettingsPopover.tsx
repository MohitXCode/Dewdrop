import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Check, ExternalLink, Layers, Monitor, Moon, Pin, RotateCcw, Sun, X } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import type { AccentColor, ThemeMode } from "@/types/preferences";
import type { WindowMode } from "@/types/widget";
import { applyVisualPreferences, resolveEffectivePreferences } from "@/utils/theme";

const THEME_MODES: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

const ACCENT_SWATCHES: { id: AccentColor; label: string; color: string }[] = [
  { id: "sage", label: "Sage", color: "#638B80" },
  { id: "sky", label: "Sky", color: "#4B7F9E" },
  { id: "sand", label: "Sand", color: "#8C704B" },
  { id: "slate", label: "Slate", color: "#596370" },
];

const WINDOW_MODES: { id: WindowMode; label: string; icon: typeof Monitor }[] = [
  { id: "normal", label: "Normal", icon: Monitor },
  { id: "always_on_top", label: "On Top", icon: Pin },
  { id: "desktop", label: "Desktop", icon: Layers },
];

interface PendingOpacityCommit {
  value: number;
  isWidgetScope: boolean;
  widgetId: string | null;
}

interface QuickSettingsPopoverProps {
  triggerRef: RefObject<HTMLButtonElement | null>;
}

export function QuickSettingsPopover({ triggerRef }: QuickSettingsPopoverProps) {
  const isOpen = useAppStore((s) => s.isQuickSettingsOpen);
  const closeQuickSettings = useAppStore((s) => s.closeQuickSettings);
  const openFullSettings = useAppStore((s) => s.openFullSettings);
  const preferences = useAppStore((s) => s.preferences);
  const globalPreferences = useAppStore((s) => s.globalPreferences);
  const activeWidget = useAppStore((s) => s.activeWidget);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const updateWidget = useAppStore((s) => s.updateWidget);
  const setWindowMode = useAppStore((s) => s.setWindowMode);

  const [scopeOverride, setScopeOverride] = useState<"global" | "widget" | null>(null);
  const [draggingOpacity, setDraggingOpacity] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const opacityTimerRef = useRef<number | null>(null);
  const pendingOpacityRef = useRef<PendingOpacityCommit | null>(null);

  const hasWidgetOverrides = Boolean(
    activeWidget &&
    (activeWidget.themeOverride !== null ||
      activeWidget.accentOverride !== null ||
      activeWidget.opacityOverride !== null ||
      activeWidget.backgroundConfig !== null),
  );

  const scope = scopeOverride ?? (hasWidgetOverrides ? "widget" : "global");
  const isWidgetScope = scope === "widget" && activeWidget !== null;

  const effectiveOpacity =
    isWidgetScope &&
    activeWidget.opacityOverride !== null &&
    activeWidget.opacityOverride !== undefined
      ? activeWidget.opacityOverride
      : globalPreferences.opacity;

  const liveOpacity = draggingOpacity ?? effectiveOpacity;

  const flushPendingOpacity = useCallback(() => {
    if (opacityTimerRef.current !== null) {
      window.clearTimeout(opacityTimerRef.current);
      opacityTimerRef.current = null;
    }
    const pending = pendingOpacityRef.current;
    if (!pending) return;
    pendingOpacityRef.current = null;
    setDraggingOpacity(null);
    if (pending.isWidgetScope && pending.widgetId) {
      void updateWidget({ id: pending.widgetId, opacityOverride: pending.value });
    } else {
      void updatePreferences({ opacity: pending.value });
    }
  }, [updatePreferences, updateWidget]);

  useEffect(() => {
    if (!isOpen) {
      flushPendingOpacity();
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        flushPendingOpacity();
        closeQuickSettings();
        window.requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && !panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        flushPendingOpacity();
        closeQuickSettings();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mousedown", handlePointerDown);
      flushPendingOpacity();
    };
  }, [isOpen, closeQuickSettings, triggerRef, flushPendingOpacity]);

  if (!isOpen) {
    return null;
  }

  const activeTheme: ThemeMode = isWidgetScope
    ? ((activeWidget.themeOverride as ThemeMode | null) ?? globalPreferences.theme)
    : globalPreferences.theme;

  const activeAccent: string = isWidgetScope
    ? (activeWidget.accentOverride ??
      globalPreferences.customAccentColor ??
      globalPreferences.accentColor)
    : (globalPreferences.customAccentColor ?? globalPreferences.accentColor);

  const currentWindowMode: WindowMode =
    activeWidget?.windowMode ?? (preferences.alwaysOnTop ? "always_on_top" : "normal");

  const themeIsOverridden = isWidgetScope && activeWidget.themeOverride !== null;
  const accentIsOverridden = isWidgetScope && activeWidget.accentOverride !== null;
  const opacityIsOverridden =
    isWidgetScope &&
    activeWidget.opacityOverride !== null &&
    activeWidget.opacityOverride !== undefined;

  const handleThemeChange = (mode: ThemeMode) => {
    if (isWidgetScope && activeWidget) {
      void updateWidget({ id: activeWidget.id, themeOverride: mode });
    } else {
      void updatePreferences({ theme: mode });
    }
  };

  const handleAccentChange = (accent: AccentColor) => {
    if (isWidgetScope && activeWidget) {
      void updateWidget({ id: activeWidget.id, accentOverride: accent });
    } else {
      void updatePreferences({ accentColor: accent, clearCustomAccentColor: true });
    }
  };

  const applyOpacityVisualOnly = (nextOpacity: number) => {
    setDraggingOpacity(nextOpacity);
    const previewPrefs = resolveEffectivePreferences(
      {
        ...globalPreferences,
        opacity: isWidgetScope ? globalPreferences.opacity : nextOpacity,
      },
      isWidgetScope && activeWidget
        ? { ...activeWidget, opacityOverride: nextOpacity }
        : activeWidget,
    );
    applyVisualPreferences(previewPrefs);
  };

  const scheduleOpacityCommit = (nextOpacity: number) => {
    pendingOpacityRef.current = {
      value: nextOpacity,
      isWidgetScope,
      widgetId: activeWidget?.id ?? null,
    };
    if (opacityTimerRef.current !== null) {
      window.clearTimeout(opacityTimerRef.current);
    }
    opacityTimerRef.current = window.setTimeout(() => {
      flushPendingOpacity();
    }, 180);
  };

  const handleResetWidgetOverrides = () => {
    if (!activeWidget) return;
    if (opacityTimerRef.current !== null) {
      window.clearTimeout(opacityTimerRef.current);
      opacityTimerRef.current = null;
    }
    pendingOpacityRef.current = null;
    setDraggingOpacity(null);
    void updateWidget({
      id: activeWidget.id,
      clearThemeOverride: true,
      clearAccentOverride: true,
      clearOpacityOverride: true,
      clearBackgroundConfig: true,
    });
    setScopeOverride("global");
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Quick Settings"
      aria-modal="false"
      className="dewdrop-panel-enter dewdrop-scroll absolute top-11 right-2 left-2 z-50 ml-auto flex max-h-[calc(100vh-52px)] w-auto max-w-[292px] flex-col overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[rgb(var(--surface-canvas-rgb))]/95 px-2.5 pt-2.5 pb-0 text-[var(--text-primary)] shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 text-[12px] font-semibold">Quick Settings</span>
          <span
            title={isWidgetScope ? activeWidget?.name || "This widget" : "Global defaults"}
            className={`max-w-[120px] truncate rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
              isWidgetScope
                ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
            }`}
          >
            {isWidgetScope ? activeWidget?.name || "This widget" : "Global"}
          </span>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          aria-label="Close Quick Settings"
          onClick={() => {
            flushPendingOpacity();
            closeQuickSettings();
            window.requestAnimationFrame(() => triggerRef.current?.focus());
          }}
          className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {activeWidget && (
        <div className="mb-2 flex items-center justify-between gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)]/60 p-1">
          <div className="grid flex-1 grid-cols-2 gap-1" role="group" aria-label="Preference scope">
            <button
              type="button"
              aria-pressed={!isWidgetScope}
              onClick={() => {
                flushPendingOpacity();
                setScopeOverride("global");
              }}
              className={`dewdrop-focus h-6 rounded px-2 text-[10.5px] font-medium transition-colors ${
                !isWidgetScope
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Global
            </button>
            <button
              type="button"
              aria-pressed={isWidgetScope}
              onClick={() => {
                flushPendingOpacity();
                setScopeOverride("widget");
              }}
              className={`dewdrop-focus h-6 rounded px-2 text-[10.5px] font-medium transition-colors ${
                isWidgetScope
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              This Widget
            </button>
          </div>
          {hasWidgetOverrides && (
            <button
              type="button"
              title="Reset this widget to global appearance"
              aria-label="Reset widget to global"
              onClick={handleResetWidgetOverrides}
              className="dewdrop-focus rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
              Appearance
            </span>
            {isWidgetScope && (
              <span className="text-[9.5px] text-[var(--text-muted)]">
                {themeIsOverridden ? "Override" : "Inherited"}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Appearance mode">
            {THEME_MODES.map((opt) => {
              const Icon = opt.icon;
              const selected = activeTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleThemeChange(opt.id)}
                  className={`dewdrop-focus flex h-7 items-center justify-center gap-1 rounded-[var(--radius-sm)] border px-1.5 text-[11px] font-medium transition-colors ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-hover)]/40 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">Accent</span>
            {isWidgetScope && (
              <span className="text-[9.5px] text-[var(--text-muted)]">
                {accentIsOverridden ? "Override" : "Inherited"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="Accent color">
            {ACCENT_SWATCHES.map((swatch) => {
              const selected = activeAccent === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  aria-label={`Accent ${swatch.label}`}
                  aria-pressed={selected}
                  onClick={() => handleAccentChange(swatch.id)}
                  className={`dewdrop-focus flex h-5 w-5 items-center justify-center rounded-full border-2 transition-transform ${
                    selected ? "scale-110 border-[var(--text-primary)]" : "border-transparent"
                  }`}
                  style={{ backgroundColor: swatch.color }}
                >
                  {selected && (
                    <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} aria-hidden="true" />
                  )}
                </button>
              );
            })}
            {activeAccent.startsWith("#") && (
              <span
                title={`Custom HEX: ${activeAccent}`}
                className="inline-block h-4 w-4 rounded-full border border-[var(--text-primary)]"
                style={{ backgroundColor: activeAccent }}
              />
            )}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10.5px]">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="quick-settings-opacity"
                className="font-medium text-[var(--text-secondary)]"
              >
                Background opacity
              </label>
              {isWidgetScope && (
                <span className="text-[9.5px] text-[var(--text-muted)]">
                  {opacityIsOverridden ? "Override" : "Inherited"}
                </span>
              )}
            </div>
            <span className="tabular-nums text-[var(--text-muted)]">
              {Math.round(liveOpacity * 100)}%
            </span>
          </div>
          <input
            id="quick-settings-opacity"
            type="range"
            min={0.45}
            max={1}
            step={0.01}
            value={liveOpacity}
            onChange={(e) => {
              const val = Number.parseFloat(e.target.value);
              applyOpacityVisualOnly(val);
              scheduleOpacityCommit(val);
            }}
            onPointerUp={flushPendingOpacity}
            onBlur={flushPendingOpacity}
            className="dewdrop-focus h-1.5 w-full cursor-pointer accent-[var(--accent-primary)]"
          />
        </div>

        <div>
          <span className="mb-1 block text-[10.5px] font-medium text-[var(--text-secondary)]">
            Window mode
          </span>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Window mode">
            {WINDOW_MODES.map((opt) => {
              const Icon = opt.icon;
              const selected = currentWindowMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => void setWindowMode(opt.id)}
                  className={`dewdrop-focus flex h-7 items-center justify-center gap-1 rounded-[var(--radius-sm)] border px-1.5 text-[10.5px] font-medium transition-colors ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-hover)]/40 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-2.5 mt-2 border-t border-[var(--border-subtle)] bg-[rgb(var(--surface-canvas-rgb))]/95 px-2.5 py-2 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            flushPendingOpacity();
            void openFullSettings();
          }}
          className="dewdrop-focus flex h-7 w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-2.5 text-[11.5px] font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-95"
        >
          <span>Open Full Settings</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
