import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Layers, RotateCcw } from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import { isTauriRuntime } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import type { DesktopWidget } from "@/types/widget";
import { resolveEffectivePreferences, resolveTheme } from "@/utils/theme";

const ACCENT_HEX: Record<string, string> = {
  sage: "#638B80",
  sky: "#4B7F9E",
  sand: "#8C704B",
  slate: "#596370",
};

export function LiveWidgetPreview() {
  const globalPreferences = useAppStore((s) => s.globalPreferences);
  const activeWidget = useAppStore((s) => s.activeWidget);
  const draftBackgroundPreview = useAppStore((s) => s.draftBackgroundPreview);
  const updateWidget = useAppStore((s) => s.updateWidget);
  const setActiveWidgetContext = useAppStore((s) => s.setActiveWidgetContext);
  const [widgets, setWidgets] = useState<DesktopWidget[]>([]);
  const widgetList = isTauriRuntime() ? widgets : activeWidget ? [activeWidget] : [];

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    void invoke<DesktopWidget[]>("list_widgets")
      .then((list) => setWidgets(list))
      .catch(() => {});
  }, [activeWidget]);

  const effective = resolveEffectivePreferences(globalPreferences, activeWidget);
  const resolvedTheme = resolveTheme(effective.theme);
  const isDark = resolvedTheme === "dark";
  const accentHex = effective.customAccentColor ?? ACCENT_HEX[effective.accentColor] ?? "#638B80";
  const bgConfig =
    draftBackgroundPreview ??
    activeWidget?.backgroundConfig ??
    globalPreferences.backgroundConfig ??
    null;

  const hasOverrides = Boolean(
    activeWidget &&
    (activeWidget.themeOverride !== null ||
      activeWidget.accentOverride !== null ||
      activeWidget.opacityOverride !== null ||
      activeWidget.backgroundConfig !== null),
  );

  const radiusClass =
    effective.cornerRadius === "sharp"
      ? "rounded-[4px]"
      : effective.cornerRadius === "pill"
        ? "rounded-[20px]"
        : "rounded-[14px]";

  const densityPad =
    effective.taskDensity === "compact"
      ? "py-1 px-2"
      : effective.taskDensity === "spacious"
        ? "py-2.5 px-3"
        : "py-1.5 px-2.5";

  const fontSizeClass =
    effective.fontSize === "small"
      ? "text-[11px]"
      : effective.fontSize === "large"
        ? "text-[13px]"
        : effective.fontSize === "extraLarge"
          ? "text-[14px]"
          : "text-[12px]";

  return (
    <aside aria-label="Live widget preview" className="dewdrop-surface sticky top-4 space-y-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Live Preview
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            hasOverrides
              ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
              : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
          }`}
        >
          {activeWidget ? (hasOverrides ? "Widget Override" : "Inherits Global") : "Global"}
        </span>
      </div>

      {widgetList.length > 0 && (
        <div id="setting-appearance-scope" className="space-y-1.5">
          <label
            htmlFor="settings-preview-widget-select"
            className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Target widget</span>
          </label>
          <div className="flex items-center gap-1.5">
            <select
              id="settings-preview-widget-select"
              value={activeWidget?.id ?? "main"}
              onChange={(e) => {
                const chosen = widgetList.find((w) => w.id === e.target.value);
                if (chosen) {
                  setActiveWidgetContext(chosen);
                }
              }}
              className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
            >
              {widgetList.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            {activeWidget && hasOverrides && (
              <button
                type="button"
                title="Reset widget appearance to global defaults"
                aria-label="Reset widget to global"
                onClick={() =>
                  void updateWidget({
                    id: activeWidget.id,
                    clearThemeOverride: true,
                    clearAccentOverride: true,
                    clearOpacityOverride: true,
                    clearBackgroundConfig: true,
                  })
                }
                className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      <BackgroundLayer
        config={bgConfig}
        themeMode={effective.theme}
        className={`relative overflow-hidden border p-3 shadow-md transition-all ${radiusClass} ${fontSizeClass}`}
        style={{
          backgroundColor: isDark
            ? `rgba(28, 35, 32, ${effective.opacity})`
            : `rgba(248, 250, 249, ${effective.opacity})`,
          borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)",
          color: isDark ? "#edf3ef" : "#17221d",
        }}
      >
        <div className="relative z-10 space-y-2">
          <div className="flex items-center justify-between border-b border-current/10 pb-1.5">
            <span className="font-semibold tracking-tight">{activeWidget?.name ?? "Inbox"}</span>
            <span className="rounded-full bg-current/10 px-1.5 py-0.5 text-[10px] tabular-nums">
              2
            </span>
          </div>

          <div className="space-y-1.5">
            <div
              className={`flex items-center justify-between rounded-[var(--radius-sm)] border border-current/10 bg-current/[0.04] ${densityPad}`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border-2"
                  style={{ borderColor: accentHex }}
                />
                <span>Review weekly priorities</span>
              </div>
              <span
                className="rounded-full px-1.5 py-0.5 text-[9.5px] font-medium"
                style={{ backgroundColor: `${accentHex}26`, color: accentHex }}
              >
                Today
              </span>
            </div>

            <div
              className={`flex items-center justify-between rounded-[var(--radius-sm)] border border-current/10 bg-current/[0.04] ${densityPad}`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border-2"
                  style={{ borderColor: accentHex }}
                />
                <span>Prepare release checklist</span>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-[var(--radius-sm)] opacity-60 ${densityPad}`}
            >
              <span
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: accentHex }}
              >
                <Check className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
              <span className="line-through">Archive old notes</span>
            </div>
          </div>
        </div>
      </BackgroundLayer>

      <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
        Preview reflects {effective.theme} mode, {Math.round(effective.opacity * 100)}% opacity,{" "}
        {effective.taskDensity} density, and {effective.cornerRadius} corners.
      </p>
    </aside>
  );
}
