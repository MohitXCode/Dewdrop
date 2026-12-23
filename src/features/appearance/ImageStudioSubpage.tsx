import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  FolderOpen,
  HardDrive,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import {
  analyzeImageReadability,
  createThumbnailDataUrl,
  evictBackgroundAssetCache,
  getCachedBackgroundAssetDataUrl,
  loadBackgroundAssetDataUrl,
  seedBackgroundAssetCache,
  type ImageReadabilityAnalysis,
} from "@/features/appearance/backgroundAssetCache";
import { resolveTheme } from "@/utils/theme";
import { isTauriRuntime } from "@/services/dewdropService";
import { appStore } from "@/stores/useAppStore";
import type {
  BackgroundConfig,
  ImageFitMode,
  ImportBackgroundImageResult,
  ManagedBackgroundAssetInfo,
} from "@/types/background";
import type { ThemeMode } from "@/types/preferences";
import { normalizeHexColor } from "@/utils/theme";

type StudioTab = "framing" | "adjustments" | "readability";

const FIT_OPTIONS: { value: ImageFitMode; label: string }[] = [
  { value: "cover", label: "Cover" },
  { value: "contain", label: "Contain" },
  { value: "stretch", label: "Stretch" },
  { value: "tile", label: "Tile" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function createDefaultImageConfig(assetId: string): BackgroundConfig {
  return {
    version: 1,
    mode: "image",
    imageAssetId: assetId,
    imageFit: "cover",
    imagePosX: 50,
    imagePosY: 50,
    imageZoom: 1,
    imageBlurPx: 0,
    imageBrightness: 1,
    imageContrast: 1,
    imageSaturation: 1,
    imageTint: null,
    imageTintOpacity: 0,
    autoReadability: true,
    opacity: 1,
    readabilityOverlay: 0.25,
  };
}

interface ImageStudioSubpageProps {
  draft: BackgroundConfig;
  themeMode: ThemeMode;
  saving: boolean;
  onChangeDraft: (updater: (prev: BackgroundConfig) => BackgroundConfig) => void;
  onBack: () => void;
  onCancel: () => void;
  onApply: () => void;
  onRemoveImage: () => void;
}

export function ImageStudioSubpage({
  draft,
  themeMode,
  saving,
  onChangeDraft,
  onBack,
  onCancel,
  onApply,
  onRemoveImage,
}: ImageStudioSubpageProps) {
  const [tab, setTab] = useState<StudioTab>("framing");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [analysisState, setAnalysisState] = useState<{
    assetId: string;
    result: ImageReadabilityAnalysis;
  } | null>(null);
  const [missingAsset, setMissingAsset] = useState(false);
  const [showStorage, setShowStorage] = useState(false);
  const [managedAssets, setManagedAssets] = useState<ManagedBackgroundAssetInfo[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const assetId = draft.imageAssetId ?? null;
  const analysis = assetId && analysisState?.assetId === assetId ? analysisState.result : null;

  const refreshManagedAssets = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await invoke<ManagedBackgroundAssetInfo[]>("list_managed_background_assets");
      setManagedAssets(list);
      for (const item of list) {
        if (item.existsOnDisk && !thumbs[item.id]) {
          void loadBackgroundAssetDataUrl(item.id).then(async (url) => {
            if (url) {
              const thumb = await createThumbnailDataUrl(url, 72);
              setThumbs((prev) => ({ ...prev, [item.id]: thumb }));
            }
          });
        }
      }
    } catch {
      // ignore storage query error in non-critical manager refresh
    }
  }, [thumbs]);

  const resolvedStudioTheme = resolveTheme(themeMode);

  useEffect(() => {
    if (!assetId) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const cached = getCachedBackgroundAssetDataUrl(assetId);
      const runAnalysis = (url: string | null) => {
        if (!url || cancelled) return;
        void analyzeImageReadability(url, {
          fit: draft.imageFit,
          aspectRatio: 320 / 420,
          posX: draft.imagePosX,
          posY: draft.imagePosY,
          zoom: draft.imageZoom,
          brightness: draft.imageBrightness,
          contrast: draft.imageContrast,
          saturation: draft.imageSaturation,
          opacity: draft.opacity,
          tintHex: draft.imageTint,
          tintOpacity: draft.imageTintOpacity,
          blurPx: draft.imageBlurPx,
          baseSurfaceHex: resolvedStudioTheme === "dark" ? "#181B20" : "#FFFFFF",
          currentOverlay: draft.readabilityOverlay,
        }).then((result) => {
          if (!cancelled) {
            setAnalysisState({ assetId, result });
          }
        });
      };
      if (cached) {
        runAnalysis(cached);
      } else {
        void loadBackgroundAssetDataUrl(assetId).then(runAnalysis);
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    assetId,
    resolvedStudioTheme,
    draft.imageFit,
    draft.imagePosX,
    draft.imagePosY,
    draft.imageZoom,
    draft.imageBrightness,
    draft.imageContrast,
    draft.imageSaturation,
    draft.opacity,
    draft.imageTint,
    draft.imageTintOpacity,
    draft.imageBlurPx,
    draft.readabilityOverlay,
  ]);

  const handleChooseImage = async () => {
    if (!isTauriRuntime()) return;
    setImporting(true);
    appStore.getState().setDirtySource("image-studio-dialog", true);
    setImportError(null);
    try {
      const result = await invoke<ImportBackgroundImageResult | null>(
        "pick_and_import_background_image",
      );
      if (!result) return;
      seedBackgroundAssetCache(result.asset.id, result.dataUrl);
      setMissingAsset(false);
      const analyzed = await analyzeImageReadability(result.dataUrl, {
        posX: 50,
        posY: 50,
        zoom: 1,
        brightness: 1,
        currentOverlay: 0.25,
      });
      setAnalysisState({ assetId: result.asset.id, result: analyzed });
      onChangeDraft(() => ({
        ...createDefaultImageConfig(result.asset.id),
        readabilityOverlay: analyzed.recommendedOverlay,
      }));
      if (showStorage) {
        void refreshManagedAssets();
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
      appStore.getState().setDirtySource("image-studio-dialog", false);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!assetId) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: draft.imagePosX ?? 50,
      startY: draft.imagePosY ?? 50,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = ((e.clientX - start.clientX) / 220) * -100;
    const dy = ((e.clientY - start.clientY) / 140) * -100;
    const nextX = Math.max(0, Math.min(100, Math.round(start.startX + dx)));
    const nextY = Math.max(0, Math.min(100, Math.round(start.startY + dy)));
    onChangeDraft((p) => ({ ...p, imagePosX: nextX, imagePosY: nextY }));
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const nudgePos = (dx: number, dy: number) => {
    onChangeDraft((p) => ({
      ...p,
      imagePosX: Math.max(0, Math.min(100, (p.imagePosX ?? 50) + dx)),
      imagePosY: Math.max(0, Math.min(100, (p.imagePosY ?? 50) + dy)),
    }));
  };

  const handleCleanupUnused = async () => {
    if (!isTauriRuntime()) return;
    const activeIds = assetId ? [assetId] : [];
    await invoke<number>("cleanup_unused_background_assets", {
      activeDraftAssetIds: activeIds,
    });
    for (const item of managedAssets) {
      if (item.referenceCount === 0 && !activeIds.includes(item.id)) {
        evictBackgroundAssetCache(item.id);
      }
    }
    await refreshManagedAssets();
  };

  const handleDeleteAsset = async (id: string) => {
    if (!isTauriRuntime()) return;
    const activeIds = assetId ? [assetId] : [];
    await invoke("delete_background_asset", {
      assetId: id,
      activeDraftAssetIds: activeIds,
    });
    evictBackgroundAssetCache(id);
    setThumbs((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)));
    await refreshManagedAssets();
  };

  const totalBytes = managedAssets.reduce((sum, a) => sum + a.byteSize, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Subpage Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Background"
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <h3 className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
            Image Studio
          </h3>
        </div>
        <button
          type="button"
          disabled={importing}
          onClick={() => void handleChooseImage()}
          className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50"
        >
          <FolderOpen className="h-3 w-3" />
          <span>{importing ? "Importing…" : assetId ? "Replace" : "Choose Image"}</span>
        </button>
      </div>

      {/* Scrollable Studio Body */}
      <div className="dewdrop-scroll min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-4 py-2.5">
        {importError && (
          <div
            role="alert"
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--danger-text)]"
          >
            {importError}
          </div>
        )}

        {missingAsset && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--danger-text)]"
          >
            <span>Background image file is missing on disk.</span>
            <button
              type="button"
              onClick={() => void handleChooseImage()}
              className="shrink-0 font-semibold underline"
            >
              Replace Image
            </button>
          </div>
        )}

        {/* Interactive Drag-to-Reposition Preview (Concept 1 + Concept 2) */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={assetId ? "cursor-grab active:cursor-grabbing" : ""}
        >
          <BackgroundLayer
            config={draft}
            themeMode={themeMode}
            onMissingAsset={() => setMissingAsset(true)}
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5 select-none"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
              <span>{assetId ? "Drag image to reposition" : "No image selected"}</span>
              {assetId && (
                <span className="text-[10px] text-[var(--text-muted)]">
                  {Math.round((draft.imageZoom ?? 1) * 100)}%
                </span>
              )}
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
                <span className="truncate">Prepare sprint demo</span>
              </div>
            </div>
          </BackgroundLayer>
        </div>

        {/* Studio Controls Card on stable theme-aware surface */}
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2.5 shadow-sm backdrop-blur-md">
          {/* Studio Tabs (Concept 2) */}
          <div
            role="tablist"
            aria-label="Image Studio tabs"
            className="grid grid-cols-3 gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-row)] p-0.5"
          >
            {(
              [
                { id: "framing", label: "Framing" },
                { id: "adjustments", label: "Adjustments" },
                { id: "readability", label: "Readability" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`dewdrop-focus rounded-[5px] px-1.5 py-1 text-[11px] font-medium ${
                  tab === t.id
                    ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "framing" && (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1">
                {FIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeDraft((p) => ({ ...p, imageFit: opt.value }))}
                    className={`dewdrop-focus rounded-[var(--radius-sm)] px-1.5 py-1 text-[11px] font-medium ${
                      (draft.imageFit ?? "cover") === opt.value
                        ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                        : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Zoom</span>
                  <span>{Math.round((draft.imageZoom ?? 1) * 100)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Image zoom"
                  min={100}
                  max={250}
                  value={Math.round((draft.imageZoom ?? 1) * 100)}
                  onChange={(e) =>
                    onChangeDraft((p) => ({ ...p, imageZoom: Number(e.target.value) / 100 }))
                  }
                  className="block w-full max-w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Horizontal</span>
                  <span>{Math.round(draft.imagePosX ?? 50)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Image horizontal position"
                  min={0}
                  max={100}
                  value={Math.round(draft.imagePosX ?? 50)}
                  onChange={(e) =>
                    onChangeDraft((p) => ({ ...p, imagePosX: Number(e.target.value) }))
                  }
                  className="block w-full max-w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Vertical</span>
                  <span>{Math.round(draft.imagePosY ?? 50)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Image vertical position"
                  min={0}
                  max={100}
                  value={Math.round(draft.imagePosY ?? 50)}
                  onChange={(e) =>
                    onChangeDraft((p) => ({ ...p, imagePosY: Number(e.target.value) }))
                  }
                  className="block w-full max-w-full accent-[var(--accent-primary)]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move image left"
                    onClick={() => nudgePos(-5, 0)}
                    className="dewdrop-focus rounded bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)]"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move image up"
                    onClick={() => nudgePos(0, -5)}
                    className="dewdrop-focus rounded bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)]"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move image down"
                    onClick={() => nudgePos(0, 5)}
                    className="dewdrop-focus rounded bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)]"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move image right"
                    onClick={() => nudgePos(5, 0)}
                    className="dewdrop-focus rounded bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)]"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeDraft((p) => ({ ...p, imagePosX: 50, imagePosY: 50 }))}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded bg-[var(--surface-hover)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    <Crosshair className="h-3 w-3" />
                    Center
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft((p) => ({
                        ...p,
                        imageFit: "cover",
                        imagePosX: 50,
                        imagePosY: 50,
                        imageZoom: 1,
                      }))
                    }
                    className="dewdrop-focus rounded bg-[var(--surface-hover)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    Reset framing
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "adjustments" && (
            <div className="space-y-2">
              {(
                [
                  {
                    key: "imageBrightness",
                    label: "Brightness",
                    min: 50,
                    max: 150,
                    val: Math.round((draft.imageBrightness ?? 1) * 100),
                    unit: "%",
                    def: 1,
                    scale: 100,
                  },
                  {
                    key: "imageContrast",
                    label: "Contrast",
                    min: 50,
                    max: 150,
                    val: Math.round((draft.imageContrast ?? 1) * 100),
                    unit: "%",
                    def: 1,
                    scale: 100,
                  },
                  {
                    key: "imageSaturation",
                    label: "Saturation",
                    min: 0,
                    max: 150,
                    val: Math.round((draft.imageSaturation ?? 1) * 100),
                    unit: "%",
                    def: 1,
                    scale: 100,
                  },
                  {
                    key: "imageBlurPx",
                    label: "Background blur",
                    min: 0,
                    max: 24,
                    val: draft.imageBlurPx ?? 0,
                    unit: "px",
                    def: 0,
                    scale: 1,
                  },
                  {
                    key: "opacity",
                    label: "Image opacity",
                    min: 25,
                    max: 100,
                    val: Math.round(draft.opacity * 100),
                    unit: "%",
                    def: 1,
                    scale: 100,
                  },
                ] as const
              ).map((s) => (
                <label key={s.key} className="block space-y-0.5">
                  <span className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>{s.label}</span>
                    <span className="flex items-center gap-1.5">
                      <span>
                        {s.val}
                        {s.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeDraft((p) => ({ ...p, [s.key]: s.def }))}
                        className="text-[10px] text-[var(--text-muted)] underline"
                      >
                        Reset
                      </button>
                    </span>
                  </span>
                  <input
                    type="range"
                    aria-label={s.label}
                    min={s.min}
                    max={s.max}
                    value={s.val}
                    onChange={(e) =>
                      onChangeDraft((p) => ({ ...p, [s.key]: Number(e.target.value) / s.scale }))
                    }
                    className="block w-full max-w-full accent-[var(--accent-primary)]"
                  />
                </label>
              ))}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Image tint color"
                    value={normalizeHexColor(draft.imageTint ?? "") ?? "#1E322C"}
                    onChange={(e) =>
                      onChangeDraft((p) => ({ ...p, imageTint: e.target.value.toUpperCase() }))
                    }
                    className="h-6 w-7 rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
                  />
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Tint ({Math.round((draft.imageTintOpacity ?? 0) * 100)}%)
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Image tint opacity"
                  min={0}
                  max={65}
                  value={Math.round((draft.imageTintOpacity ?? 0) * 100)}
                  onChange={(e) =>
                    onChangeDraft((p) => ({
                      ...p,
                      imageTint: p.imageTint ?? "#1E322C",
                      imageTintOpacity: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-28 accent-[var(--accent-primary)]"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  onChangeDraft((p) => ({
                    ...p,
                    imageBlurPx: 0,
                    imageBrightness: 1,
                    imageContrast: 1,
                    imageSaturation: 1,
                    imageTint: null,
                    imageTintOpacity: 0,
                    opacity: 1,
                  }))
                }
                className="dewdrop-focus inline-flex items-center gap-1 rounded bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                <RotateCcw className="h-3 w-3" />
                Reset all adjustments
              </button>
            </div>
          )}

          {tab === "readability" && (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
                <span className="text-[11.5px] font-medium text-[var(--text-primary)]">
                  Auto Readability
                </span>
                <input
                  type="checkbox"
                  checked={draft.autoReadability ?? true}
                  onChange={(e) =>
                    onChangeDraft((p) => ({ ...p, autoReadability: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Readability overlay</span>
                  <span>{Math.round((draft.readabilityOverlay ?? 0) * 100)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Image readability overlay"
                  min={0}
                  max={75}
                  value={Math.round((draft.readabilityOverlay ?? 0) * 100)}
                  onChange={(e) =>
                    onChangeDraft((p) => ({
                      ...p,
                      readabilityOverlay: Number(e.target.value) / 100,
                    }))
                  }
                  className="block w-full max-w-full accent-[var(--accent-primary)]"
                />
              </label>

              {analysis && (
                <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-primary)]">
                      Estimated min contrast: <strong>{analysis.estimatedMinContrast}:1</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeDraft((p) => ({
                          ...p,
                          readabilityOverlay: analysis.recommendedOverlay,
                        }))
                      }
                      className="dewdrop-focus rounded bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
                    >
                      Use {Math.round(analysis.recommendedOverlay * 100)}%
                    </button>
                  </div>
                  {analysis.lowContrastWarning && (
                    <p className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-primary)]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--danger-text)]" />
                      Low contrast in bright/dark areas. Increase overlay or blur.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Background Images Storage Management */}
          <div className="border-t border-[var(--border-subtle)] pt-2">
            <button
              type="button"
              onClick={() => {
                const next = !showStorage;
                setShowStorage(next);
                if (next) void refreshManagedAssets();
              }}
              className="dewdrop-focus flex w-full items-center justify-between rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                Background Images Storage
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {showStorage ? "Hide" : "Manage"}
              </span>
            </button>

            {showStorage && (
              <div className="mt-2 space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {managedAssets.length} image{managedAssets.length === 1 ? "" : "s"} ·{" "}
                    {formatBytes(totalBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCleanupUnused()}
                    className="font-medium text-[var(--accent-primary)] underline"
                  >
                    Remove unused
                  </button>
                </div>
                {managedAssets.length === 0 ? (
                  <p className="text-[10.5px] text-[var(--text-muted)]">
                    No managed background images stored.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {managedAssets.map((a) => {
                      const inUse = a.referenceCount > 0 || assetId === a.id;
                      return (
                        <div
                          key={a.id}
                          className="flex items-center gap-2 rounded bg-[var(--surface-hover)] p-1.5"
                        >
                          {thumbs[a.id] ? (
                            <img
                              src={thumbs[a.id]}
                              alt=""
                              className="h-7 w-7 shrink-0 rounded object-cover"
                            />
                          ) : (
                            <div className="h-7 w-7 shrink-0 rounded bg-[var(--border-subtle)]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] font-medium text-[var(--text-primary)]">
                              {a.width}×{a.height} · {formatBytes(a.byteSize)}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {a.existsOnDisk
                                ? `${a.referenceCount} active ref(s)`
                                : "Missing file"}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={inUse}
                            title={
                              inUse ? "In use by widget, note, or active draft" : "Delete image"
                            }
                            aria-label={`Delete image ${a.id}`}
                            onClick={() => void handleDeleteAsset(a.id)}
                            className="dewdrop-focus rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-text)] disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Footer */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2">
        <button
          type="button"
          disabled={saving}
          onClick={onRemoveImage}
          className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--danger-text)] disabled:opacity-50"
        >
          Remove image
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !assetId}
            onClick={onApply}
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-45"
          >
            {saving ? "Saving…" : "Apply"}
          </button>
        </div>
      </div>
    </div>
  );
}
