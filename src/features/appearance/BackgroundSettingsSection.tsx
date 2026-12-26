import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Image as ImageIcon,
  Library,
  RotateCcw,
  Sparkles,
  Star,
} from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import {
  copyAppearanceSnapshot,
  readAppearanceClipboard,
  subscribeAppearanceClipboard,
} from "@/features/appearance/appearanceClipboard";
import { createDefaultImageConfig } from "@/features/appearance/backgroundPresets";
import { ImageStudioSubpage } from "@/features/appearance/ImageStudioSubpage";
import type { FavoriteAppearance, PersonalizationLibraryState } from "@/types/themeLibrary";
import {
  CURATED_BACKGROUND_PRESETS,
  CURATED_SOLID_SWATCHES,
  getPresetById,
} from "@/features/appearance/backgroundPresets";
import { isTauriRuntime } from "@/services/dewdropService";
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
  { value: "image", label: "Image" },
];

function cloneConfig(cfg: BackgroundConfig | null | undefined): BackgroundConfig {
  if (!cfg) return { ...DEFAULT_BACKGROUND_CONFIG };
  return {
    ...cfg,
    gradientStops: cfg.gradientStops ? cfg.gradientStops.map((s) => ({ ...s })) : undefined,
  };
}

interface BackgroundSettingsSectionProps {
  onBack?: () => void;
  onOpenLibrary?: () => void;
}

export function BackgroundSettingsSection({
  onBack,
  onOpenLibrary,
}: BackgroundSettingsSectionProps) {
  const preferences = useAppStore((state) => state.preferences);
  const globalPreferences = useAppStore((state) => state.globalPreferences);
  const activeWidget = useAppStore((state) => state.activeWidget);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const setDraftBackgroundPreview = useAppStore((state) => state.setDraftBackgroundPreview);
  const setActiveWidgetBackground = useAppStore((state) => state.setActiveWidgetBackground);
  const applyBackgroundToAllWidgets = useAppStore((state) => state.applyBackgroundToAllWidgets);

  const hasWidgetOverride = Boolean(activeWidget?.backgroundConfig);
  const [scope, setScope] = useState<"widget" | "global">(
    activeWidget && hasWidgetOverride ? "widget" : "global",
  );

  // Committed config depends strictly on the selected scope:
  // - Global edits globalPreferences.backgroundConfig without touching widget overrides.
  // - This widget edits activeWidget.backgroundConfig (falling back to global for initial preview).
  const committedForScope =
    scope === "widget"
      ? (activeWidget?.backgroundConfig ?? null)
      : (globalPreferences.backgroundConfig ?? null);

  const [draft, setDraft] = useState<BackgroundConfig>(() =>
    cloneConfig(
      scope === "widget"
        ? (activeWidget?.backgroundConfig ?? globalPreferences.backgroundConfig ?? null)
        : (globalPreferences.backgroundConfig ?? null),
    ),
  );
  const [resetToInherit, setResetToInherit] = useState(false);
  const [hexInput, setHexInput] = useState<string>(
    draft.solidColor ?? draft.glassTint ?? "#F8FAF9",
  );
  const [hexError, setHexError] = useState<string | null>(null);
  const [confirmApplyAll, setConfirmApplyAll] = useState(false);
  const [showImageStudio, setShowImageStudio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteAppearance[]>([]);
  const [clipboardAvailable, setClipboardAvailable] = useState(() =>
    Boolean(readAppearanceClipboard()),
  );

  useEffect(() => {
    const unsub = subscribeAppearanceClipboard(setClipboardAvailable);
    if (!isTauriRuntime()) return unsub;
    void invoke<PersonalizationLibraryState>("get_personalization_library_state")
      .then((s) => setFavorites(s.favorites))
      .catch(() => {});
    return unsub;
  }, []);

  const baselineComparable =
    scope === "widget" && !activeWidget?.backgroundConfig
      ? cloneConfig(globalPreferences.backgroundConfig ?? null)
      : cloneConfig(committedForScope);

  const isDirty = resetToInherit || JSON.stringify(draft) !== JSON.stringify(baselineComparable);

  // Live preview: only preview on the active widget when editing This widget,
  // or when editing Global and the active widget inherits global.
  const shouldPreviewOnActiveWidget =
    scope === "widget" || !activeWidget || !activeWidget.backgroundConfig;

  useEffect(() => {
    if (!isDirty || !shouldPreviewOnActiveWidget) {
      setDraftBackgroundPreview(null);
    } else {
      setDraftBackgroundPreview(
        resetToInherit ? cloneConfig(globalPreferences.backgroundConfig ?? null) : draft,
      );
    }
    return () => setDraftBackgroundPreview(null);
  }, [
    draft,
    globalPreferences.backgroundConfig,
    isDirty,
    resetToInherit,
    setDraftBackgroundPreview,
    shouldPreviewOnActiveWidget,
  ]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const ids = draft.mode === "image" && draft.imageAssetId ? [draft.imageAssetId] : [];
    void invoke("set_window_background_draft_assets", { assetIds: ids }).catch(() => {});
  }, [draft.mode, draft.imageAssetId]);

  useEffect(() => {
    return () => {
      if (isTauriRuntime()) {
        void invoke("set_window_background_draft_assets", { assetIds: [] }).catch(() => {});
      }
    };
  }, []);

  const handleScopeChange = (nextScope: "widget" | "global") => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setResetToInherit(false);
    setConfirmApplyAll(false);
    setHexError(null);
    const nextCfg =
      nextScope === "widget"
        ? (activeWidget?.backgroundConfig ?? globalPreferences.backgroundConfig ?? null)
        : (globalPreferences.backgroundConfig ?? null);
    const cloned = cloneConfig(nextCfg);
    setDraft(cloned);
    setHexInput(cloned.solidColor ?? cloned.glassTint ?? "#F8FAF9");
  };

  const updateDraft = (updater: (prev: BackgroundConfig) => BackgroundConfig) => {
    setResetToInherit(false);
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
      if (mode === "image") {
        setShowImageStudio(true);
        if (prev.mode === "image" && prev.imageAssetId) {
          return prev;
        }
        return {
          ...createDefaultImageConfig(prev.imageAssetId ?? ""),
          imageAssetId: prev.imageAssetId ?? null,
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
      const payload = resetToInherit || draft.mode === "default" ? null : draft;
      if (scope === "widget" && activeWidget) {
        const ok = await setActiveWidgetBackground(payload);
        if (ok) {
          setResetToInherit(false);
          if (isTauriRuntime()) {
            await invoke("commit_window_background_draft", {
              committedAssetId: payload?.imageAssetId ?? null,
            }).catch(() => {});
            if (payload) {
              await invoke("record_recent_appearance", {
                label: getPresetById(payload.presetId)?.label ?? `Custom ${payload.mode}`,
                snapshot: {
                  theme: preferences.theme,
                  accentColor: preferences.accentColor,
                  customAccentHex: preferences.customAccentColor ?? null,
                  opacity: preferences.opacity,
                  backgroundConfig: payload,
                },
              }).catch(() => {});
            }
          }
        }
      } else {
        // Global scope updates ONLY globalPreferences; individual widget overrides remain untouched!
        await updatePreferences(
          payload ? { backgroundConfig: payload } : { clearBackgroundConfig: true },
        );
        setResetToInherit(false);
        setDraftBackgroundPreview(null);
        if (isTauriRuntime()) {
          await invoke("commit_window_background_draft", {
            committedAssetId: payload?.imageAssetId ?? null,
          }).catch(() => {});
          if (payload) {
            await invoke("record_recent_appearance", {
              label: getPresetById(payload.presetId)?.label ?? `Global ${payload.mode}`,
              snapshot: {
                theme: preferences.theme,
                accentColor: preferences.accentColor,
                customAccentHex: preferences.customAccentColor ?? null,
                opacity: preferences.opacity,
                backgroundConfig: payload,
              },
            }).catch(() => {});
          }
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    const reverted = cloneConfig(
      scope === "widget"
        ? (activeWidget?.backgroundConfig ?? globalPreferences.backgroundConfig ?? null)
        : (globalPreferences.backgroundConfig ?? null),
    );
    setDraft(reverted);
    setResetToInherit(false);
    setHexInput(reverted.solidColor ?? reverted.glassTint ?? "#F8FAF9");
    setHexError(null);
    setConfirmApplyAll(false);
    setDraftBackgroundPreview(null);
  };

  // Reset updates draft & preview first; user must click Apply to persist or Cancel to restore.
  const handleResetDraft = () => {
    setHexError(null);
    setConfirmApplyAll(false);
    if (scope === "widget" && activeWidget?.backgroundConfig) {
      setResetToInherit(true);
      const inherited = cloneConfig(globalPreferences.backgroundConfig ?? null);
      setDraft(inherited);
      setHexInput(inherited.solidColor ?? inherited.glassTint ?? "#F8FAF9");
    } else {
      setResetToInherit(false);
      const def = cloneConfig(null);
      setDraft(def);
      setHexInput("#F8FAF9");
    }
  };

  const handleConfirmApplyAll = async () => {
    setSaving(true);
    try {
      const payload = resetToInherit || draft.mode === "default" ? null : draft;
      const ok = await applyBackgroundToAllWidgets(payload);
      if (ok) {
        setResetToInherit(false);
        setConfirmApplyAll(false);
        if (isTauriRuntime()) {
          await invoke("commit_window_background_draft", {
            committedAssetId: payload?.imageAssetId ?? null,
          }).catch(() => {});
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const activePreset = getPresetById(draft.presetId);
  const stops: GradientStop[] = draft.gradientStops ?? [
    { color: "#F2F7F5", position: 0 },
    { color: "#E4EFEA", position: 100 },
  ];

  const previewConfig = resetToInherit
    ? cloneConfig(globalPreferences.backgroundConfig ?? null)
    : draft;

  const content = (
    <div className="space-y-2.5 overflow-x-hidden" aria-label="Custom background settings">
      {/* Scope & Inheritance Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          <span className="block truncate text-[11px] text-[var(--text-secondary)]">
            {activeWidget
              ? hasWidgetOverride
                ? `Custom on ${activeWidget.name}`
                : `Inherits global (${activeWidget.name})`
              : "Global appearance"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isDirty && (
            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
              Unsaved
            </span>
          )}
          {activeWidget && (
            <div className="flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => handleScopeChange("widget")}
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
                onClick={() => handleScopeChange("global")}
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
      </div>

      {scope === "widget" && hasWidgetOverride && !resetToInherit && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-row)] px-2.5 py-1.5 text-[11px]">
          <span className="min-w-0 truncate text-[var(--text-secondary)]">
            Overriding global background
          </span>
          <button
            type="button"
            onClick={handleResetDraft}
            className="dewdrop-focus shrink-0 font-medium text-[var(--accent-primary)] underline"
          >
            Inherit global
          </button>
        </div>
      )}

      {/* Compact Live Preview (Concept B) */}
      <BackgroundLayer
        config={previewConfig}
        themeMode={preferences.theme}
        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5"
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-primary)]">
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
            {resetToInherit
              ? "Preview · Inherit global"
              : activePreset
                ? activePreset.label
                : `Preview · ${draft.mode}`}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="Copy background appearance"
              title="Copy appearance"
              onClick={() => {
                copyAppearanceSnapshot({
                  theme: preferences.theme,
                  accentColor: preferences.accentColor,
                  customAccentHex: preferences.customAccentColor ?? null,
                  opacity: preferences.opacity,
                  backgroundConfig: previewConfig,
                });
                setClipboardAvailable(true);
              }}
              className="dewdrop-focus rounded bg-[var(--surface-elevated)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ClipboardCopy className="h-3 w-3" />
            </button>
            <button
              type="button"
              disabled={!clipboardAvailable}
              aria-label="Paste background appearance"
              title="Paste appearance"
              onClick={() => {
                const clip = readAppearanceClipboard();
                if (clip) updateDraft(() => clip.backgroundConfig);
              }}
              className="dewdrop-focus rounded bg-[var(--surface-elevated)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ClipboardPaste className="h-3 w-3" />
            </button>
            {onOpenLibrary && (
              <button
                type="button"
                aria-label="Open Personalization Library"
                title="Open Personalization Library"
                onClick={onOpenLibrary}
                className="dewdrop-focus inline-flex items-center gap-1 rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)]"
              >
                <Library className="h-3 w-3" />
                <span>Library</span>
              </button>
            )}
          </div>
          <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
            {Math.round(previewConfig.opacity * 100)}%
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

      {/* Quick-Access Favorites Swatch Bar (Concept 3) */}
      {favorites.length > 0 && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          aria-label="Favorite backgrounds"
        >
          <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
          {favorites.slice(0, 8).map((fav) => (
            <button
              key={fav.id}
              type="button"
              onClick={() => updateDraft(() => fav.backgroundConfig)}
              className="dewdrop-focus shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
            >
              {fav.label}
            </button>
          ))}
        </div>
      )}

      {/* Curated 12 Presets (Concept A Swatches + Named Thumbnails) */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
          Curated themes
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {CURATED_BACKGROUND_PRESETS.map((preset) => {
            const selected = !resetToInherit && draft.presetId === preset.id;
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
                  setResetToInherit(false);
                  setDraft(cloneConfig(preset.config));
                }}
                className={`dewdrop-focus flex min-w-0 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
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
        className="grid grid-cols-5 gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-0.5"
      >
        {MODE_OPTIONS.map((opt) => {
          const selected = !resetToInherit && draft.mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelectMode(opt.value)}
              className={`dewdrop-focus min-w-0 truncate rounded-[5px] px-1 py-1 text-[11px] font-medium transition-colors ${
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

      {draft.mode === "image" && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-row)] p-2 text-[11px]">
          <span className="truncate text-[var(--text-secondary)]">
            {draft.imageAssetId ? "Custom image active" : "Select a local image"}
          </span>
          <button
            type="button"
            onClick={() => setShowImageStudio(true)}
            className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
          >
            <ImageIcon className="h-3 w-3" />
            Open Image Studio
          </button>
        </div>
      )}

      {draft.mode === "solid" && (
        <div className="space-y-2 pt-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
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
              className="dewdrop-focus h-7 w-8 shrink-0 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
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
              className="block w-full max-w-full accent-[var(--accent-primary)]"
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
              <div key={idx} className="flex min-w-0 items-center gap-1.5">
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
                  className="dewdrop-focus h-6 w-7 shrink-0 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
                />
                <span className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                  {stop.color}
                </span>
                <span className="ml-auto shrink-0 text-[10.5px] text-[var(--text-muted)]">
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
                className="block w-full max-w-full accent-[var(--accent-primary)]"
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
              className="block w-full max-w-full accent-[var(--accent-primary)]"
            />
          </label>
        </div>
      )}

      {draft.mode === "glass" && (
        <div className="space-y-2 pt-0.5">
          <div className="flex min-w-0 items-center gap-2">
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
              className="dewdrop-focus h-6 w-7 shrink-0 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
            />
            <span className="truncate text-[11px] text-[var(--text-secondary)]">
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
              className="block w-full max-w-full accent-[var(--accent-primary)]"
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
              className="block w-full max-w-full accent-[var(--accent-primary)]"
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
              className="block w-full max-w-full accent-[var(--accent-primary)]"
            />
          </label>
          <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
            Uses translucent surface + internal CSS blur with automatic readability overlay.
          </p>
        </div>
      )}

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

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={saving}
          onClick={handleResetDraft}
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
          className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:cursor-not-allowed disabled:border disabled:border-[var(--border-strong)] disabled:bg-[var(--surface-hover)] disabled:text-[var(--text-secondary)] disabled:opacity-100"
        >
          {saving ? "Saving…" : "Apply"}
        </button>
      </div>
    </div>
  );

  if (showImageStudio) {
    return (
      <ImageStudioSubpage
        draft={draft}
        themeMode={preferences.theme}
        saving={saving}
        onChangeDraft={updateDraft}
        onBack={() => setShowImageStudio(false)}
        onCancel={() => {
          handleCancel();
          setShowImageStudio(false);
        }}
        onApply={() => {
          void handleApply().then(() => setShowImageStudio(false));
        }}
        onRemoveImage={() => {
          handleSelectMode("default");
          setShowImageStudio(false);
        }}
      />
    );
  }

  if (onBack) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2">
          <button
            type="button"
            onClick={() => {
              setDraftBackgroundPreview(null);
              onBack();
            }}
            aria-label="Back to Appearance"
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <h3 className="text-[12.5px] font-semibold text-[var(--text-primary)]">
            Appearance · Background
          </h3>
        </div>
        <div className="dewdrop-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-2.5">
          {content}
        </div>
        <div className="bg-[var(--surface-elevated)] px-4 py-2">{footer}</div>
      </div>
    );
  }

  return (
    <div className="dewdrop-surface space-y-2.5 overflow-x-hidden p-3">
      {content}
      {footer}
    </div>
  );
}
