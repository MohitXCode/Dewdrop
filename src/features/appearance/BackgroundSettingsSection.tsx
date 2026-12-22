import { useEffect, useState } from "react";
import { ArrowLeftRight, Check, RotateCcw, Sparkles } from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import {
  CURATED_BACKGROUND_PRESETS,
  CURATED_SOLID_SWATCHES,
  getPresetById,
} from "@/features/appearance/backgroundPresets";
import { useAppStore } from "@/stores/useAppStore";
import {
  DEFAULT_BACKGROUND_CONFIG,
  type BackgroundConfig,
  type BackgroundMode,
  type GradientStop,
} from "@/types/background";
import { normalizeHexColor } from "@/utils/theme";

const MODE_OPTIONS: { value: BackgroundMode; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "solid", label: "Solid" },
  { value: "gradient", label: "Gradient" },
  { value: "glass", label: "Glass" },
];

function cloneConfig(cfg: BackgroundConfig | null | undefined): BackgroundConfig {
  if (!cfg) return { ...DEFAULT_BACKGROUND_CONFIG };
  return {
    ...cfg,
    gradientStops: cfg.gradientStops ? cfg.gradientStops.map((s) => ({ ...s })) : undefined,
  };
}

export function BackgroundSettingsSection() {
  const preferences = useAppStore((state) => state.preferences);
  const globalPreferences = useAppStore((state) => state.globalPreferences);
  const activeWidget = useAppStore((state) => state.activeWidget);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const setDraftBackgroundPreview = useAppStore((state) => state.setDraftBackgroundPreview);
  const setActiveWidgetBackground = useAppStore((state) => state.setActiveWidgetBackground);
  const applyBackgroundToAllWidgets = useAppStore((state) => state.applyBackgroundToAllWidgets);

  const hasWidgetOverride = Boolean(activeWidget?.backgroundConfig);
  const committedConfig =
    activeWidget?.backgroundConfig ?? globalPreferences.backgroundConfig ?? null;

  const [scope, setScope] = useState<"widget" | "global">(
    activeWidget ? (hasWidgetOverride ? "widget" : "global") : "global",
  );
  const [draft, setDraft] = useState<BackgroundConfig>(() => cloneConfig(committedConfig));
  const [hexInput, setHexInput] = useState<string>(
    committedConfig?.solidColor ?? committedConfig?.glassTint ?? "#F8FAF9",
  );
  const [hexError, setHexError] = useState<string | null>(null);
  const [confirmApplyAll, setConfirmApplyAll] = useState(false);
  const [saving, setSaving] = useState(false);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(cloneConfig(committedConfig));

  useEffect(() => {
    setDraftBackgroundPreview(isDirty ? draft : null);
    return () => setDraftBackgroundPreview(null);
  }, [draft, isDirty, setDraftBackgroundPreview]);

  const updateDraft = (updater: (prev: BackgroundConfig) => BackgroundConfig) => {
    setDraft((prev) => updater(prev));
    setConfirmApplyAll(false);
  };

  const handleSelectMode = (mode: BackgroundMode) => {
    setHexError(null);
    updateDraft((prev) => {
      if (mode === "default") {
        return { version: 1, mode: "default", opacity: 0.92, readabilityOverlay: 0 };
      }
      if (mode === "solid") {
        const solidColor = prev.solidColor ?? "#EAF1EE";
        setHexInput(solidColor);
        return {
          version: 1,
          mode: "solid",
          solidColor,
          opacity: prev.opacity ?? 0.96,
          readabilityOverlay: prev.readabilityOverlay ?? 0,
        };
      }
      if (mode === "gradient") {
        return {
          version: 1,
          mode: "gradient",
          gradientKind: prev.gradientKind ?? "linear",
          gradientAngle: prev.gradientAngle ?? 155,
          gradientStops:
            prev.gradientStops && prev.gradientStops.length >= 2
              ? prev.gradientStops
              : [
                  { color: "#F2F7F5", position: 0 },
                  { color: "#DCEAE4", position: 100 },
                ],
          opacity: prev.opacity ?? 0.96,
          readabilityOverlay: prev.readabilityOverlay ?? 0,
        };
      }
      const glassTint = prev.glassTint ?? "#F4F8F6";
      setHexInput(glassTint);
      return {
        version: 1,
        mode: "glass",
        glassTint,
        glassBlurPx: prev.glassBlurPx ?? 14,
        opacity: Math.min(prev.opacity ?? 0.84, 0.92),
        readabilityOverlay: prev.readabilityOverlay ?? 0.16,
      };
    });
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      const payload = draft.mode === "default" ? null : draft;
      if (scope === "widget" && activeWidget) {
        await setActiveWidgetBackground(payload);
      } else {
        await updatePreferences(
          payload ? { backgroundConfig: payload } : { clearBackgroundConfig: true },
        );
        if (activeWidget?.backgroundConfig) {
          await setActiveWidgetBackground(null);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(cloneConfig(committedConfig));
    setHexInput(committedConfig?.solidColor ?? committedConfig?.glassTint ?? "#F8FAF9");
    setHexError(null);
    setConfirmApplyAll(false);
    setDraftBackgroundPreview(null);
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const resetCfg = cloneConfig(null);
      setDraft(resetCfg);
      setDraftBackgroundPreview(null);
      if (scope === "widget" && activeWidget) {
        await setActiveWidgetBackground(null);
      } else {
        await updatePreferences({ clearBackgroundConfig: true });
      }
    } finally {
      setSaving(false);
      setConfirmApplyAll(false);
    }
  };

  const handleConfirmApplyAll = async () => {
    setSaving(true);
    try {
      const payload = draft.mode === "default" ? null : draft;
      await applyBackgroundToAllWidgets(payload);
      setConfirmApplyAll(false);
    } finally {
      setSaving(false);
    }
  };

  const activePreset = getPresetById(draft.presetId);
  const stops: GradientStop[] = draft.gradientStops ?? [
    { color: "#F2F7F5", position: 0 },
    { color: "#E4EFEA", position: 100 },
  ];

  return (
    <div className="dewdrop-surface space-y-3 p-3" aria-label="Custom background settings">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div>
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Background
          </span>
          <span className="text-[11px] text-[var(--text-secondary)]">
            {activeWidget
              ? hasWidgetOverride
                ? `Custom on ${activeWidget.name}`
                : `Inherits global (${activeWidget.name})`
              : "Global appearance"}
          </span>
        </div>
        {activeWidget && (
          <div className="flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-0.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => setScope("widget")}
              className={`dewdrop-focus rounded px-2 py-0.5 font-medium ${
                scope === "widget"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              This widget
            </button>
            <button
              type="button"
              onClick={() => setScope("global")}
              className={`dewdrop-focus rounded px-2 py-0.5 font-medium ${
                scope === "global"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Global
            </button>
          </div>
        )}
      </div>

      {/* Compact Live Preview (Concept B) */}
      <BackgroundLayer
        config={draft}
        themeMode={preferences.theme}
        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5"
      >
        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
          <span className="flex items-center gap-1.5 truncate">
            <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
            {activePreset ? activePreset.label : `Preview · ${draft.mode}`}
          </span>
          <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
            {Math.round(draft.opacity * 100)}%
          </span>
        </div>
        <div className="mt-1.5 space-y-1 text-[11px]">
          <div className="flex items-center gap-2 rounded bg-[var(--surface-row)] px-2 py-1 text-[var(--text-completed)] line-through">
            <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[3px] bg-[var(--accent-primary)] text-[8px] text-[var(--accent-contrast)]">
              ✓
            </span>
            <span className="truncate">Morning standup notes</span>
          </div>
          <div className="flex items-center gap-2 rounded bg-[var(--surface-row)] px-2 py-1 text-[var(--text-primary)]">
            <span className="inline-block h-3 w-3 shrink-0 rounded-[3px] border border-[var(--border-strong)]" />
            <span className="truncate">Review Q4 priorities</span>
          </div>
        </div>
      </BackgroundLayer>

      {/* Curated 12 Presets (Concept A Swatches + Named Thumbnails) */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
          Curated themes
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {CURATED_BACKGROUND_PRESETS.map((preset) => {
            const selected = draft.presetId === preset.id;
            const thumbBg =
              preset.config.mode === "gradient" && preset.config.gradientStops
                ? `linear-gradient(135deg, ${preset.config.gradientStops[0]?.color}, ${preset.config.gradientStops[1]?.color})`
                : (preset.config.glassTint ?? preset.config.solidColor ?? "#F4F8F6");
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setHexError(null);
                  setDraft(cloneConfig(preset.config));
                }}
                className={`dewdrop-focus flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                  selected
                    ? "bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]"
                    : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ background: thumbBg }}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[var(--border-strong)]"
                >
                  {selected && (
                    <Check
                      className="h-2.5 w-2.5"
                      style={{ color: preset.tone === "dark" ? "#FFFFFF" : "#16181D" }}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Adaptive Type Selector (Concept C) */}
      <div
        role="radiogroup"
        aria-label="Background type"
        className="grid grid-cols-4 gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-0.5"
      >
        {MODE_OPTIONS.map((opt) => {
          const selected = draft.mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelectMode(opt.value)}
              className={`dewdrop-focus rounded-[5px] px-1.5 py-1 text-[11px] font-medium transition-colors ${
                selected
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Contextual Controls */}
      {draft.mode === "default" && (
        <p className="text-[11px] text-[var(--text-muted)]">
          Uses Dewdrop&apos;s standard Light/Dark theme surface.
        </p>
      )}

      {draft.mode === "solid" && (
        <div className="space-y-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="color"
              aria-label="Solid background color picker"
              value={normalizeHexColor(draft.solidColor ?? "") ?? "#EAF1EE"}
              onChange={(e) => {
                const hex = e.target.value.toUpperCase();
                setHexInput(hex);
                setHexError(null);
                updateDraft((p) => ({ ...p, presetId: null, solidColor: hex }));
              }}
              className="dewdrop-focus h-7 w-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
            />
            <input
              type="text"
              aria-label="Solid background HEX color"
              value={hexInput}
              maxLength={7}
              onChange={(e) => {
                const raw = e.target.value;
                setHexInput(raw);
                const norm = normalizeHexColor(raw);
                if (norm) {
                  setHexError(null);
                  updateDraft((p) => ({ ...p, presetId: null, solidColor: norm }));
                } else {
                  setHexError("Use #RRGGBB format.");
                }
              }}
              className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]"
            />
          </div>
          {hexError && <p className="text-[10.5px] text-[var(--danger-text)]">{hexError}</p>}
          <div className="flex flex-wrap gap-1.5">
            {CURATED_SOLID_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Solid swatch ${swatch}`}
                onClick={() => {
                  setHexInput(swatch);
                  setHexError(null);
                  updateDraft((p) => ({ ...p, presetId: null, solidColor: swatch }));
                }}
                style={{ backgroundColor: swatch }}
                className="dewdrop-focus h-5 w-5 rounded border border-[var(--border-strong)]"
              />
            ))}
          </div>
          <label className="block space-y-1">
            <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Background opacity</span>
              <span>{Math.round(draft.opacity * 100)}%</span>
            </span>
            <input
              type="range"
              aria-label="Solid background opacity"
              min={25}
              max={100}
              value={Math.round(draft.opacity * 100)}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </label>
        </div>
      )}

      {draft.mode === "gradient" && (
        <div className="space-y-2 pt-0.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex gap-1">
              {(["linear", "radial"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => updateDraft((p) => ({ ...p, presetId: null, gradientKind: kind }))}
                  className={`dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium capitalize ${
                    (draft.gradientKind ?? "linear") === kind
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                      : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                  }`}
                >
                  {kind}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                updateDraft((p) => {
                  const reversed = [...stops].reverse().map((s, idx, arr) => ({
                    ...s,
                    position: idx === 0 ? 0 : idx === arr.length - 1 ? 100 : 50,
                  }));
                  return { ...p, presetId: null, gradientStops: reversed };
                })
              }
              className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Reverse
            </button>
          </div>

          <div className="space-y-1.5">
            {stops.map((stop, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label={`Gradient stop ${idx + 1} color`}
                  value={normalizeHexColor(stop.color) ?? "#F2F7F5"}
                  onChange={(e) => {
                    const nextColor = e.target.value.toUpperCase();
                    updateDraft((p) => {
                      const next = [...stops];
                      next[idx] = { ...stop, color: nextColor };
                      return { ...p, presetId: null, gradientStops: next };
                    });
                  }}
                  className="dewdrop-focus h-6 w-7 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
                />
                <span className="font-mono text-[11px] text-[var(--text-primary)]">
                  {stop.color}
                </span>
                <span className="ml-auto text-[10.5px] text-[var(--text-muted)]">
                  {stop.position}%
                </span>
              </div>
            ))}
            {stops.length < 3 ? (
              <button
                type="button"
                onClick={() =>
                  updateDraft((p) => {
                    const first = stops[0] ?? { color: "#F2F7F5", position: 0 };
                    const last = stops[1] ?? { color: "#E4EFEA", position: 100 };
                    return {
                      ...p,
                      presetId: null,
                      gradientStops: [first, { color: "#76A396", position: 50 }, last],
                    };
                  })
                }
                className="dewdrop-focus text-[11px] font-medium text-[var(--accent-primary)] underline"
              >
                + Add 3rd color stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  updateDraft((p) => {
                    const first = stops[0] ?? { color: "#F2F7F5", position: 0 };
                    const last = stops[2] ?? stops[1] ?? { color: "#E4EFEA", position: 100 };
                    return {
                      ...p,
                      presetId: null,
                      gradientStops: [
                        { ...first, position: 0 },
                        { ...last, position: 100 },
                      ],
                    };
                  })
                }
                className="dewdrop-focus text-[11px] font-medium text-[var(--text-muted)] underline"
              >
                Remove 3rd stop
              </button>
            )}
          </div>

          {(draft.gradientKind ?? "linear") === "linear" && (
            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Angle</span>
                <span>{draft.gradientAngle ?? 155}°</span>
              </span>
              <input
                type="range"
                aria-label="Gradient angle"
                min={0}
                max={360}
                value={draft.gradientAngle ?? 155}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    presetId: null,
                    gradientAngle: Number(e.target.value),
                  }))
                }
                className="w-full accent-[var(--accent-primary)]"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Background opacity</span>
              <span>{Math.round(draft.opacity * 100)}%</span>
            </span>
            <input
              type="range"
              aria-label="Gradient background opacity"
              min={25}
              max={100}
              value={Math.round(draft.opacity * 100)}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </label>
        </div>
      )}

      {draft.mode === "glass" && (
        <div className="space-y-2 pt-0.5">
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Glass tint color"
              value={normalizeHexColor(draft.glassTint ?? "") ?? "#F4F8F6"}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  presetId: null,
                  glassTint: e.target.value.toUpperCase(),
                }))
              }
              className="dewdrop-focus h-6 w-7 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
            />
            <span className="text-[11px] text-[var(--text-secondary)]">
              Tint ({draft.glassTint ?? "#F4F8F6"})
            </span>
          </div>
          <label className="block space-y-1">
            <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Surface opacity</span>
              <span>{Math.round(draft.opacity * 100)}%</span>
            </span>
            <input
              type="range"
              aria-label="Glass surface opacity"
              min={25}
              max={96}
              value={Math.round(draft.opacity * 100)}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Internal CSS blur</span>
              <span>{draft.glassBlurPx ?? 14}px</span>
            </span>
            <input
              type="range"
              aria-label="Glass internal CSS blur"
              min={0}
              max={24}
              value={draft.glassBlurPx ?? 14}
              onChange={(e) => updateDraft((p) => ({ ...p, glassBlurPx: Number(e.target.value) }))}
              className="w-full accent-[var(--accent-primary)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Readability overlay</span>
              <span>{Math.round((draft.readabilityOverlay ?? 0) * 100)}%</span>
            </span>
            <input
              type="range"
              aria-label="Glass readability overlay"
              min={0}
              max={65}
              value={Math.round((draft.readabilityOverlay ?? 0) * 100)}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, readabilityOverlay: Number(e.target.value) / 100 }))
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </label>
          <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
            Uses translucent surface + internal CSS blur with automatic readability overlay.
          </p>
        </div>
      )}

      {/* Commit / Discard / Apply All Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleReset()}
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmApplyAll(true)}
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            Apply to all
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={handleCancel}
              className="dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={saving || Boolean(hexError) || !isDirty}
            onClick={() => void handleApply()}
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-45"
          >
            {saving ? "Saving…" : "Apply"}
          </button>
        </div>
      </div>

      {confirmApplyAll && (
        <div
          role="alertdialog"
          aria-label="Apply background to all widgets"
          className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-2 text-[11px]"
        >
          <p className="text-[var(--text-primary)]">
            Apply this background to all desktop widgets and update the global default?
          </p>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmApplyAll(false)}
              className="dewdrop-focus rounded px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirmApplyAll()}
              className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 font-medium text-[var(--accent-contrast)]"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
