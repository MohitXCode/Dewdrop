import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  FolderOpen,
  History,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import { CURATED_BACKGROUND_PRESETS } from "@/features/appearance/backgroundPresets";
import {
  copyAppearanceSnapshot,
  readAppearanceClipboard,
  subscribeAppearanceClipboard,
} from "@/features/appearance/appearanceClipboard";
import { isTauriRuntime } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import { DEFAULT_BACKGROUND_CONFIG, type BackgroundConfig } from "@/types/background";
import type { DesktopWidget } from "@/types/widget";
import type {
  AppearancePreset,
  AppearanceSnapshot,
  DewthemeImportPreview,
  FavoriteAppearance,
  PersonalizationLibraryState,
  RecentAppearance,
  ThemeConflictResolution,
  WorkspaceTheme,
} from "@/types/themeLibrary";

type LibraryTab = "all" | "favorites" | "recent" | "workspaces";

interface PersonalizationLibrarySubpageProps {
  onBack: () => void;
  onOpenBackgroundEditor?: () => void;
}

function MiniatureThemeCard({
  name,
  subtitle,
  config,
  themeMode,
  accentHex,
  applied,
  isFavorite,
  onToggleFavorite,
  onPreview,
  onApply,
  actions,
}: {
  name: string;
  subtitle: string;
  config: BackgroundConfig;
  themeMode: "light" | "dark" | "system";
  accentHex?: string | null;
  applied?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onPreview?: () => void;
  onApply: () => void;
  actions?: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] shadow-sm">
      <BackgroundLayer
        config={config}
        themeMode={themeMode}
        className="border-b border-[var(--border-subtle)] p-2"
      >
        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[var(--text-primary)]">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: accentHex || "var(--accent-primary)" }}
            />
            <span className="truncate">{name}</span>
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {applied && (
              <span className="inline-flex items-center gap-0.5 rounded bg-[var(--accent-primary)] px-1 py-0.5 text-[9px] font-semibold text-[var(--accent-contrast)]">
                <Check className="h-2.5 w-2.5" />
                Applied
              </span>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                aria-label={isFavorite ? `Unfavorite ${name}` : `Favorite ${name}`}
                aria-pressed={Boolean(isFavorite)}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                className="dewdrop-focus rounded bg-[var(--surface-elevated)] p-0.5 text-[var(--text-primary)] hover:opacity-90"
              >
                <Star
                  className={`h-3 w-3 ${isFavorite ? "fill-amber-400 text-amber-400" : "text-[var(--text-muted)]"}`}
                />
              </button>
            )}
          </div>
        </div>
        <div className="mt-1.5 space-y-0.5 text-[9.5px]">
          <div className="flex items-center gap-1.5 rounded bg-[var(--surface-row)] px-1.5 py-0.5 text-[var(--text-completed)] line-through">
            <span className="inline-block h-2 w-2 rounded-[2px] bg-[var(--accent-primary)]" />
            <span className="truncate">Morning check-in</span>
          </div>
          <div className="flex items-center gap-1.5 rounded bg-[var(--surface-row)] px-1.5 py-0.5 text-[var(--text-primary)]">
            <span className="inline-block h-2 w-2 rounded-[2px] border border-[var(--border-strong)]" />
            <span className="truncate">Design sprint review</span>
          </div>
        </div>
      </BackgroundLayer>

      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[10.5px] text-[var(--text-secondary)]">
          {subtitle}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {onPreview && (
            <button
              type="button"
              onClick={onPreview}
              className="dewdrop-focus rounded bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Preview
            </button>
          )}
          <button
            type="button"
            onClick={onApply}
            className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            Apply
          </button>
          {actions}
        </div>
      </div>
    </div>
  );
}

export function PersonalizationLibrarySubpage({
  onBack,
  onOpenBackgroundEditor,
}: PersonalizationLibrarySubpageProps) {
  const preferences = useAppStore((s) => s.preferences);
  const globalPreferences = useAppStore((s) => s.globalPreferences);
  const activeWidget = useAppStore((s) => s.activeWidget);
  const setDraftBackgroundPreview = useAppStore((s) => s.setDraftBackgroundPreview);
  const setActiveWidgetBackground = useAppStore((s) => s.setActiveWidgetBackground);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const refreshWidgets = useAppStore((s) => s.initialize);
  const [widgets, setWidgets] = useState<DesktopWidget[]>([]);

  const [tab, setTab] = useState<LibraryTab>("all");
  const [search, setSearch] = useState("");
  const [library, setLibrary] = useState<PersonalizationLibraryState>({
    presets: [],
    favorites: [],
    recents: [],
    workspaces: [],
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");
  const [saveAsFav, setSaveAsFav] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmUpdateId, setConfirmUpdateId] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    filePath: string;
    preview: DewthemeImportPreview;
  } | null>(null);
  const [confirmReplaceImport, setConfirmReplaceImport] = useState(false);
  const [applyTargetPreset, setApplyTargetPreset] = useState<AppearancePreset | null>(null);
  const [selectedWidgetIds, setSelectedWidgetIds] = useState<string[]>([]);
  const [wsSaveName, setWsSaveName] = useState("");
  const [showWsSave, setShowWsSave] = useState(false);
  const [wsPreviewId, setWsPreviewId] = useState<string | null>(null);
  const [confirmApplyStarterId, setConfirmApplyStarterId] = useState<string | null>(null);
  const [previousWorkspaceSnap, setPreviousWorkspaceSnap] = useState<unknown | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [visiblePresetLimit, setVisiblePresetLimit] = useState(24);
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [clipboardAvailable, setClipboardAvailable] = useState(() =>
    Boolean(readAppearanceClipboard()),
  );

  const currentSnapshot: AppearanceSnapshot = useMemo(
    () => ({
      theme: preferences.theme,
      accentColor: preferences.accentColor,
      customAccentHex: preferences.customAccentColor ?? null,
      opacity: preferences.opacity,
      backgroundConfig:
        activeWidget?.backgroundConfig ??
        globalPreferences.backgroundConfig ??
        DEFAULT_BACKGROUND_CONFIG,
    }),
    [
      preferences.theme,
      preferences.accentColor,
      preferences.customAccentColor,
      preferences.opacity,
      activeWidget?.backgroundConfig,
      globalPreferences.backgroundConfig,
    ],
  );

  const loadLibrary = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [state, widgetList] = await Promise.all([
        invoke<PersonalizationLibraryState>("get_personalization_library_state"),
        invoke<DesktopWidget[]>("list_widgets").catch(() => [] as DesktopWidget[]),
      ]);
      setLibrary(state);
      setWidgets(widgetList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const unsubClip = subscribeAppearanceClipboard(setClipboardAvailable);
    if (!isTauriRuntime()) return unsubClip;
    let cancelled = false;
    void Promise.all([
      invoke<PersonalizationLibraryState>("get_personalization_library_state"),
      invoke<DesktopWidget[]>("list_widgets").catch(() => [] as DesktopWidget[]),
    ])
      .then(([s, wl]) => {
        if (!cancelled) {
          setLibrary(s);
          setWidgets(wl);
        }
      })
      .catch(() => {});
    let unlisten: (() => void) | undefined;
    void listen("dewdrop://library-changed", () => {
      void loadLibrary();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      cancelled = true;
      unsubClip();
      unlisten?.();
      setDraftBackgroundPreview(null);
    };
  }, [loadLibrary, setDraftBackgroundPreview]);

  const applySnapshotToActive = async (snap: AppearanceSnapshot, label: string) => {
    setErrorMsg(null);
    try {
      if (activeWidget) {
        await setActiveWidgetBackground(snap.backgroundConfig);
      } else {
        await updatePreferences({
          theme: snap.theme,
          accentColor: snap.accentColor,
          customAccentColor: snap.customAccentHex ?? undefined,
          clearCustomAccentColor: !snap.customAccentHex,
          opacity: snap.opacity,
          backgroundConfig: snap.backgroundConfig,
        });
      }
      if (isTauriRuntime()) {
        await invoke("record_recent_appearance", { label, snapshot: snap }).catch(() => {});
        await loadLibrary();
      }
      setDraftBackgroundPreview(null);
      setStatusMsg(`Applied "${label}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveCurrent = async () => {
    if (!saveName.trim()) {
      setErrorMsg("Enter a theme name.");
      return;
    }
    setErrorMsg(null);
    try {
      if (isTauriRuntime()) {
        const created = await invoke<AppearancePreset>("save_appearance_preset", {
          name: saveName.trim(),
          description: saveDesc.trim() || null,
          author: null,
          snapshot: currentSnapshot,
          isFavorite: saveAsFav,
        });
        if (saveAsFav) {
          await invoke("add_favorite_appearance", {
            label: created.name,
            presetId: created.id,
            snapshot: currentSnapshot,
          });
        }
        await loadLibrary();
      }
      setShowSaveForm(false);
      setSaveName("");
      setSaveDesc("");
      setStatusMsg("Saved theme to library.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportPreset = async (preset: AppearancePreset) => {
    if (!isTauriRuntime()) return;
    setErrorMsg(null);
    if (preset.backgroundConfig.mode === "image") {
      setStatusMsg(
        "Note: Exported .dewtheme includes the managed background image (EXIF stripped).",
      );
    }
    try {
      const path = await invoke<string | null>("export_theme_file", {
        presetId: preset.id,
        suggestedName: preset.name,
      });
      if (path) {
        setStatusMsg(`Exported "${preset.name}".`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickImport = async () => {
    if (!isTauriRuntime()) return;
    setErrorMsg(null);
    try {
      const picked = await invoke<[string, DewthemeImportPreview] | null>(
        "pick_and_preview_theme_file",
      );
      if (!picked) return;
      setImportPreview({ filePath: picked[0], preview: picked[1] });
      setConfirmReplaceImport(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmImport = async (
    resolution: ThemeConflictResolution,
    applyImmediately: boolean,
  ) => {
    if (!importPreview || !isTauriRuntime()) return;
    setErrorMsg(null);
    try {
      const imported = await invoke<AppearancePreset | null>("import_theme_file", {
        filePath: importPreview.filePath,
        resolution,
      });
      setImportPreview(null);
      setConfirmReplaceImport(false);
      if (imported) {
        await loadLibrary();
        if (applyImmediately) {
          await applySnapshotToActive(
            {
              theme: imported.theme,
              accentColor: imported.accentColor,
              customAccentHex: imported.customAccentHex ?? null,
              opacity: imported.opacity,
              backgroundConfig: imported.backgroundConfig,
            },
            imported.name,
          );
        } else {
          setStatusMsg(`Imported "${imported.name}" into library.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const q = search.trim().toLowerCase();
  const filteredBuiltins = useMemo(
    () =>
      CURATED_BACKGROUND_PRESETS.filter(
        (p) => !q || p.label.toLowerCase().includes(q) || p.tone.includes(q),
      ),
    [q],
  );
  const filteredPresets = useMemo(
    () =>
      library.presets.filter(
        (p) =>
          !q || p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q),
      ),
    [library.presets, q],
  );
  const filteredFavorites = useMemo(
    () => library.favorites.filter((f) => !q || f.label.toLowerCase().includes(q)),
    [library.favorites, q],
  );
  const filteredRecents = useMemo(
    () => library.recents.filter((r) => !q || r.label.toLowerCase().includes(q)),
    [library.recents, q],
  );
  const filteredWorkspaces = useMemo(
    () =>
      library.workspaces.filter(
        (w) =>
          !q || w.name.toLowerCase().includes(q) || (w.description ?? "").toLowerCase().includes(q),
      ),
    [library.workspaces, q],
  );

  const favFingerprints = useMemo(
    () => new Set(library.favorites.map((f) => f.presetId ?? f.fingerprint)),
    [library.favorites],
  );

  const toggleBuiltinFavorite = async (
    id: string,
    label: string,
    config: BackgroundConfig,
    tone: "light" | "dark",
  ) => {
    if (!isTauriRuntime()) return;
    if (favFingerprints.has(id)) {
      const match = library.favorites.find((f) => f.presetId === id);
      if (match) {
        await invoke("remove_favorite_appearance", { idOrFingerprint: match.id });
      }
    } else {
      await invoke("add_favorite_appearance", {
        label,
        presetId: id,
        snapshot: {
          theme: tone,
          accentColor: preferences.accentColor,
          customAccentHex: preferences.customAccentColor ?? null,
          opacity: config.opacity,
          backgroundConfig: config,
        },
      });
    }
    await loadLibrary();
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-label="Personalization Library"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Appearance"
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <h3 className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
            Library
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              copyAppearanceSnapshot(currentSnapshot);
              setClipboardAvailable(true);
              setStatusMsg("Copied appearance to clipboard.");
            }}
            title="Copy current appearance"
            aria-label="Copy appearance"
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!clipboardAvailable}
            onClick={() => {
              const clip = readAppearanceClipboard();
              if (clip) void applySnapshotToActive(clip, "Pasted Appearance");
            }}
            title="Paste appearance"
            aria-label="Paste appearance"
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handlePickImport()}
            title="Import .dewtheme file"
            aria-label="Import theme"
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)]"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSaveForm((v) => !v)}
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[10.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            <Plus className="h-3 w-3" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="dewdrop-scroll min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-3 py-2.5">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--danger-text)]"
          >
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]"
          >
            <span className="min-w-0 flex-1">{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="text-[10px] text-[var(--text-muted)] underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Save Current Appearance Form */}
        {showSaveForm && (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2.5 shadow-sm">
            <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">
              Save Current Appearance
            </div>
            <input
              type="text"
              aria-label="Theme name"
              placeholder="Theme name (e.g. Emerald Focus)"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              maxLength={60}
              className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
            />
            <input
              type="text"
              aria-label="Theme description"
              placeholder="Optional description"
              value={saveDesc}
              onChange={(e) => setSaveDesc(e.target.value)}
              maxLength={200}
              className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            />
            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={saveAsFav}
                onChange={(e) => setSaveAsFav(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Add to Favorites</span>
            </label>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="rounded px-2 py-1 text-[11px] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCurrent()}
                className="rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
              >
                Save Theme
              </button>
            </div>
          </div>
        )}

        {/* .dewtheme Import Preview Modal */}
        {importPreview && (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--accent-primary)] bg-[var(--surface-elevated)] p-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                Import Preview: {importPreview.preview.name}
              </span>
              {importPreview.preview.embeddedAssetCount > 0 && (
                <span className="rounded bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                  {importPreview.preview.embeddedAssetCount} image
                </span>
              )}
            </div>
            <BackgroundLayer
              config={importPreview.preview.backgroundConfig}
              themeMode={importPreview.preview.theme}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] p-2"
            >
              <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                {importPreview.preview.name}
              </div>
              {importPreview.preview.description && (
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {importPreview.preview.description}
                </div>
              )}
            </BackgroundLayer>
            {importPreview.preview.hasNameConflict && (
              <div className="flex items-center gap-1.5 rounded bg-[var(--danger-soft)] px-2 py-1 text-[10.5px] text-[var(--danger-text)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>A theme with this name already exists.</span>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-1.5">
              <button
                type="button"
                onClick={() => void handleConfirmImport("cancel", false)}
                className="rounded bg-[var(--surface-hover)] px-2 py-1 text-[10.5px] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              {importPreview.preview.hasNameConflict && !confirmReplaceImport && (
                <button
                  type="button"
                  onClick={() => setConfirmReplaceImport(true)}
                  className="rounded bg-[var(--danger-soft)] px-2 py-1 text-[10.5px] font-medium text-[var(--danger-text)]"
                >
                  Replace existing
                </button>
              )}
              {confirmReplaceImport && (
                <button
                  type="button"
                  onClick={() => void handleConfirmImport("replace", false)}
                  className="rounded bg-[var(--danger-text)] px-2 py-1 text-[10.5px] font-medium text-white"
                >
                  Confirm Replace
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleConfirmImport("keep_both", false)}
                className="rounded bg-[var(--surface-hover)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)]"
              >
                {importPreview.preview.hasNameConflict ? "Keep Both" : "Import to Library"}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmImport("keep_both", true)}
                className="rounded bg-[var(--accent-primary)] px-2 py-1 text-[10.5px] font-medium text-[var(--accent-contrast)]"
              >
                Import & Apply
              </button>
            </div>
          </div>
        )}

        {/* Search + Tabs */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            aria-label="Search themes"
            placeholder="Search themes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-1 pr-2 pl-7 text-[11.5px] text-[var(--text-primary)]"
          />
        </div>

        <div
          role="tablist"
          aria-label="Library sections"
          className="grid grid-cols-4 gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-elevated)] p-0.5"
        >
          {(
            [
              { id: "all", label: "All Themes" },
              { id: "favorites", label: "Favorites" },
              { id: "recent", label: "Recent" },
              { id: "workspaces", label: "Workspaces" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`dewdrop-focus truncate rounded-[5px] px-1 py-1 text-[10.5px] font-medium ${
                tab === t.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ALL THEMES */}
        {tab === "all" && (
          <div className="space-y-2.5">
            {filteredPresets.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  Saved Themes ({filteredPresets.length})
                </div>
                {filteredPresets.slice(0, visiblePresetLimit).map((p) => {
                  const isApplied =
                    activeWidget?.backgroundConfig?.mode === p.backgroundConfig.mode &&
                    JSON.stringify(activeWidget?.backgroundConfig) ===
                      JSON.stringify(p.backgroundConfig);
                  const menuOpen = openMenuId === p.id;
                  return (
                    <div key={p.id} className="relative space-y-1">
                      <MiniatureThemeCard
                        name={p.name}
                        subtitle={p.description || `${p.theme} · ${p.backgroundConfig.mode}`}
                        config={p.backgroundConfig}
                        themeMode={p.theme}
                        accentHex={p.customAccentHex}
                        applied={isApplied}
                        isFavorite={p.isFavorite}
                        onToggleFavorite={() => {
                          if (!isTauriRuntime()) return;
                          void invoke("toggle_favorite_appearance_preset", { id: p.id }).then(() =>
                            loadLibrary(),
                          );
                        }}
                        onPreview={() => setDraftBackgroundPreview(p.backgroundConfig)}
                        onApply={() =>
                          void applySnapshotToActive(
                            {
                              theme: p.theme,
                              accentColor: p.accentColor,
                              customAccentHex: p.customAccentHex ?? null,
                              opacity: p.opacity,
                              backgroundConfig: p.backgroundConfig,
                            },
                            p.name,
                          )
                        }
                        actions={
                          <button
                            ref={(el) => {
                              menuTriggerRefs.current[p.id] = el;
                            }}
                            type="button"
                            aria-label={`More actions for ${p.name}`}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            onClick={() => setOpenMenuId(menuOpen ? null : p.id)}
                            className="dewdrop-focus rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                          >
                            <MoreVertical className="h-3.5 w-3.5" />
                          </button>
                        }
                      />

                      {menuOpen && (
                        <div
                          role="menu"
                          aria-label={`Actions for ${p.name}`}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.stopPropagation();
                              setOpenMenuId(null);
                              menuTriggerRefs.current[p.id]?.focus();
                              return;
                            }
                            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                              e.preventDefault();
                              const items = Array.from(
                                e.currentTarget.querySelectorAll<HTMLButtonElement>(
                                  '[role="menuitem"]',
                                ),
                              );
                              const idx = items.indexOf(
                                document.activeElement as HTMLButtonElement,
                              );
                              const next =
                                e.key === "ArrowDown"
                                  ? (idx + 1) % items.length
                                  : (idx - 1 + items.length) % items.length;
                              items[next]?.focus();
                            }
                          }}
                          className="absolute right-2 z-20 w-48 space-y-0.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1 text-[11px] shadow-lg"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRenamingId(p.id);
                              setRenameValue(p.name);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setConfirmUpdateId(p.id);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>Update from current</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              if (!isTauriRuntime()) return;
                              void invoke("duplicate_appearance_preset", { id: p.id }).then(() =>
                                loadLibrary(),
                              );
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <Copy className="h-3 w-3" />
                            <span>Duplicate</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              copyAppearanceSnapshot({
                                theme: p.theme,
                                accentColor: p.accentColor,
                                customAccentHex: p.customAccentHex ?? null,
                                opacity: p.opacity,
                                backgroundConfig: p.backgroundConfig,
                              });
                              setClipboardAvailable(true);
                              setStatusMsg(`Copied "${p.name}" appearance.`);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <ClipboardCopy className="h-3 w-3" />
                            <span>Copy appearance</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setApplyTargetPreset(applyTargetPreset?.id === p.id ? null : p);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <Layers className="h-3 w-3" />
                            <span>Apply to selected…</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              void handleExportPreset(p);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <Download className="h-3 w-3" />
                            <span>Export .dewtheme</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setConfirmDeleteId(p.id);
                            }}
                            className="dewdrop-focus flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}

                      {renamingId === p.id && (
                        <div className="flex items-center gap-1 rounded bg-[var(--surface-elevated)] p-1.5">
                          <input
                            type="text"
                            aria-label="Rename theme input"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-transparent px-1.5 py-0.5 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!isTauriRuntime()) return;
                              void invoke("update_appearance_preset", {
                                id: p.id,
                                name: renameValue,
                              }).then(() => {
                                setRenamingId(null);
                                void loadLibrary();
                              });
                            }}
                            className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] text-[var(--accent-contrast)]"
                          >
                            Save
                          </button>
                        </div>
                      )}

                      {confirmUpdateId === p.id && (
                        <div className="flex items-center justify-between gap-2 rounded bg-[var(--surface-elevated)] p-1.5 text-[10.5px]">
                          <span>Overwrite "{p.name}" with current appearance?</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmUpdateId(null)}
                              className="rounded px-1.5 py-0.5 text-[var(--text-muted)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!isTauriRuntime()) return;
                                void invoke("update_appearance_preset", {
                                  id: p.id,
                                  snapshot: currentSnapshot,
                                }).then(() => {
                                  setConfirmUpdateId(null);
                                  void loadLibrary();
                                });
                              }}
                              className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[var(--accent-contrast)]"
                            >
                              Update
                            </button>
                          </div>
                        </div>
                      )}

                      {confirmDeleteId === p.id && (
                        <div className="flex items-center justify-between gap-2 rounded bg-[var(--danger-soft)] p-1.5 text-[10.5px] text-[var(--danger-text)]">
                          <span>Delete "{p.name}"?</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-1.5 py-0.5"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!isTauriRuntime()) return;
                                void invoke("delete_appearance_preset", { id: p.id }).then(() => {
                                  setConfirmDeleteId(null);
                                  void loadLibrary();
                                });
                              }}
                              className="rounded bg-[var(--danger-text)] px-2 py-0.5 text-white"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}

                      {applyTargetPreset?.id === p.id && (
                        <div className="space-y-1.5 rounded bg-[var(--surface-elevated)] p-2 text-[10.5px]">
                          <div className="font-medium text-[var(--text-primary)]">
                            Apply "{p.name}" to:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (!isTauriRuntime()) return;
                                void invoke("apply_appearance_to_targets", {
                                  snapshot: {
                                    theme: p.theme,
                                    accentColor: p.accentColor,
                                    customAccentHex: p.customAccentHex ?? null,
                                    opacity: p.opacity,
                                    backgroundConfig: p.backgroundConfig,
                                  },
                                  scope: "global",
                                }).then(() => {
                                  void refreshWidgets();
                                  setApplyTargetPreset(null);
                                  setStatusMsg(`Applied "${p.name}" globally.`);
                                });
                              }}
                              className="rounded bg-[var(--surface-hover)] px-2 py-0.5"
                            >
                              Global Default
                            </button>
                            {widgets.map((w) => (
                              <label key={w.id} className="flex items-center gap-1 px-1">
                                <input
                                  type="checkbox"
                                  checked={selectedWidgetIds.includes(w.id)}
                                  onChange={(e) =>
                                    setSelectedWidgetIds((prev) =>
                                      e.target.checked
                                        ? [...prev, w.id]
                                        : prev.filter((x) => x !== w.id),
                                    )
                                  }
                                />
                                <span>{w.name}</span>
                              </label>
                            ))}
                            {selectedWidgetIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isTauriRuntime()) return;
                                  void invoke("apply_appearance_to_targets", {
                                    snapshot: {
                                      theme: p.theme,
                                      accentColor: p.accentColor,
                                      customAccentHex: p.customAccentHex ?? null,
                                      opacity: p.opacity,
                                      backgroundConfig: p.backgroundConfig,
                                    },
                                    scope: "selected_widgets",
                                    widgetIds: selectedWidgetIds,
                                  }).then(() => {
                                    void refreshWidgets();
                                    setApplyTargetPreset(null);
                                    setStatusMsg(
                                      `Applied "${p.name}" to ${selectedWidgetIds.length} widget(s).`,
                                    );
                                  });
                                }}
                                className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[var(--accent-contrast)]"
                              >
                                Apply Selected
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredPresets.length > visiblePresetLimit && (
                  <button
                    type="button"
                    onClick={() => setVisiblePresetLimit((n) => n + 24)}
                    className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    Show more ({filteredPresets.length - visiblePresetLimit} remaining)
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Built-In Curated Themes ({filteredBuiltins.length})
              </div>
              {filteredBuiltins.map((preset) => (
                <MiniatureThemeCard
                  key={preset.id}
                  name={preset.label}
                  subtitle={`Built-in · ${preset.tone}`}
                  config={preset.config}
                  themeMode={preset.tone}
                  accentHex={preset.accentHex}
                  applied={activeWidget?.backgroundConfig?.presetId === preset.id}
                  isFavorite={favFingerprints.has(preset.id)}
                  onToggleFavorite={() =>
                    void toggleBuiltinFavorite(preset.id, preset.label, preset.config, preset.tone)
                  }
                  onPreview={() => setDraftBackgroundPreview(preset.config)}
                  onApply={() =>
                    void applySnapshotToActive(
                      {
                        theme: preset.tone,
                        accentColor: preferences.accentColor,
                        customAccentHex: preferences.customAccentColor ?? null,
                        opacity: preset.config.opacity,
                        backgroundConfig: preset.config,
                      },
                      preset.label,
                    )
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* FAVORITES */}
        {tab === "favorites" && (
          <div className="space-y-2">
            {filteredFavorites.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] p-4 text-center text-[11px] text-[var(--text-muted)]">
                No favorite themes yet. Star any built-in or saved theme to keep it one click away.
              </div>
            ) : (
              filteredFavorites.map((fav: FavoriteAppearance) => (
                <MiniatureThemeCard
                  key={fav.id}
                  name={fav.label}
                  subtitle={`${fav.theme} · ${fav.backgroundConfig.mode}`}
                  config={fav.backgroundConfig}
                  themeMode={fav.theme}
                  accentHex={fav.customAccentHex}
                  isFavorite
                  onToggleFavorite={() => {
                    if (!isTauriRuntime()) return;
                    void invoke("remove_favorite_appearance", { idOrFingerprint: fav.id }).then(
                      () => loadLibrary(),
                    );
                  }}
                  onPreview={() => setDraftBackgroundPreview(fav.backgroundConfig)}
                  onApply={() =>
                    void applySnapshotToActive(
                      {
                        theme: fav.theme,
                        accentColor: fav.accentColor,
                        customAccentHex: fav.customAccentHex ?? null,
                        opacity: fav.opacity,
                        backgroundConfig: fav.backgroundConfig,
                      },
                      fav.label,
                    )
                  }
                />
              ))
            )}
          </div>
        )}

        {/* RECENT */}
        {tab === "recent" && (
          <div className="space-y-2">
            {filteredRecents.length > 0 && (
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="flex items-center gap-1 text-[var(--text-muted)]">
                  <History className="h-3 w-3" />
                  Latest {filteredRecents.length} applied
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!isTauriRuntime()) return;
                    void invoke("clear_recent_appearances").then(() => loadLibrary());
                  }}
                  className="text-[var(--danger-text)] underline"
                >
                  Clear history
                </button>
              </div>
            )}
            {filteredRecents.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] p-4 text-center text-[11px] text-[var(--text-muted)]">
                No recent appearances recorded yet. Applied styles appear here automatically.
              </div>
            ) : (
              filteredRecents.map((rec: RecentAppearance) => (
                <MiniatureThemeCard
                  key={rec.id}
                  name={rec.label}
                  subtitle={`Applied · ${rec.backgroundConfig.mode}`}
                  config={rec.backgroundConfig}
                  themeMode={rec.theme}
                  accentHex={rec.customAccentHex}
                  onPreview={() => setDraftBackgroundPreview(rec.backgroundConfig)}
                  onApply={() =>
                    void applySnapshotToActive(
                      {
                        theme: rec.theme,
                        accentColor: rec.accentColor,
                        customAccentHex: rec.customAccentHex ?? null,
                        opacity: rec.opacity,
                        backgroundConfig: rec.backgroundConfig,
                      },
                      rec.label,
                    )
                  }
                  actions={
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Save ${rec.label} as preset`}
                        title="Save as preset"
                        onClick={() => {
                          if (!isTauriRuntime()) return;
                          void invoke("promote_recent_to_preset", {
                            recentId: rec.id,
                            name: rec.label,
                          }).then(() => {
                            setStatusMsg(`Saved "${rec.label}" to presets.`);
                            void loadLibrary();
                          });
                        }}
                        className="rounded bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove recent ${rec.label}`}
                        onClick={() => {
                          if (!isTauriRuntime()) return;
                          void invoke("remove_recent_appearance", { id: rec.id }).then(() =>
                            loadLibrary(),
                          );
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-text)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  }
                />
              ))
            )}
          </div>
        )}

        {/* WORKSPACES */}
        {tab === "workspaces" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-[var(--text-muted)]">
                Coordinated appearance-only workspace presets
              </span>
              <button
                type="button"
                onClick={() => setShowWsSave((v) => !v)}
                className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-contrast)]"
              >
                Save Workspace
              </button>
            </div>

            {previousWorkspaceSnap !== null && (
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px]">
                <span>Workspace theme applied.</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!isTauriRuntime()) return;
                    void invoke("restore_workspace_snapshot", {
                      snapshot: previousWorkspaceSnap,
                    }).then(() => {
                      setPreviousWorkspaceSnap(null);
                      void refreshWidgets();
                      setStatusMsg("Restored previous workspace appearance.");
                    });
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore Previous
                </button>
              </div>
            )}

            {showWsSave && (
              <div className="flex items-center gap-1.5 rounded bg-[var(--surface-elevated)] p-2">
                <input
                  type="text"
                  aria-label="Workspace theme name"
                  placeholder="Workspace name"
                  value={wsSaveName}
                  onChange={(e) => setWsSaveName(e.target.value)}
                  className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-transparent px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!wsSaveName.trim() || !isTauriRuntime()) return;
                    void invoke("save_workspace_theme", {
                      name: wsSaveName.trim(),
                      description: null,
                    }).then(() => {
                      setWsSaveName("");
                      setShowWsSave(false);
                      void loadLibrary();
                    });
                  }}
                  className="rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--accent-contrast)]"
                >
                  Save
                </button>
              </div>
            )}

            {filteredWorkspaces.map((ws: WorkspaceTheme) => (
              <div key={ws.id} className="space-y-1">
                <MiniatureThemeCard
                  name={ws.name}
                  subtitle={
                    ws.description ||
                    `${ws.isStarter ? "Starter" : "Saved"} · ${ws.widgetSnapshots.length || widgets.length} widget(s)`
                  }
                  config={ws.globalSnapshot.backgroundConfig}
                  themeMode={ws.globalSnapshot.theme}
                  accentHex={ws.globalSnapshot.customAccentHex}
                  onPreview={() => setWsPreviewId(wsPreviewId === ws.id ? null : ws.id)}
                  onApply={() => {
                    if (ws.isStarter) {
                      setConfirmApplyStarterId(ws.id);
                      return;
                    }
                    if (!isTauriRuntime()) return;
                    void invoke<{ previousSnapshot: unknown }>("apply_workspace_theme", {
                      id: ws.id,
                    }).then((res) => {
                      setPreviousWorkspaceSnap(res.previousSnapshot);
                      void refreshWidgets();
                      setStatusMsg(`Applied workspace "${ws.name}".`);
                    });
                  }}
                  actions={
                    !ws.isStarter ? (
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Duplicate workspace ${ws.name}`}
                          onClick={() => {
                            if (!isTauriRuntime()) return;
                            void invoke("duplicate_workspace_theme", { id: ws.id }).then(() =>
                              loadLibrary(),
                            );
                          }}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete workspace ${ws.name}`}
                          onClick={() => {
                            if (!isTauriRuntime()) return;
                            void invoke("delete_workspace_theme", { id: ws.id }).then(() =>
                              loadLibrary(),
                            );
                          }}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ) : undefined
                  }
                />
                {confirmApplyStarterId === ws.id && (
                  <div className="flex items-center justify-between gap-2 rounded bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[10.5px]">
                    <span>
                      Apply "{ws.name}" across all {widgets.length} widget(s)?
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmApplyStarterId(null)}
                        className="rounded px-1.5 py-0.5 text-[var(--text-muted)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmApplyStarterId(null);
                          if (!isTauriRuntime()) return;
                          void invoke<{ previousSnapshot: unknown }>("apply_workspace_theme", {
                            id: ws.id,
                          }).then((res) => {
                            setPreviousWorkspaceSnap(res.previousSnapshot);
                            void refreshWidgets();
                            setStatusMsg(`Applied workspace "${ws.name}".`);
                          });
                        }}
                        className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[var(--accent-contrast)]"
                      >
                        Apply to All
                      </button>
                    </div>
                  </div>
                )}
                {wsPreviewId === ws.id && (
                  <div className="rounded bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[10.5px] text-[var(--text-secondary)]">
                    Affects {widgets.length} widget(s)
                    {ws.noteSnapshots.length > 0
                      ? ` and ${ws.noteSnapshots.length} Sticky Note(s)`
                      : ""}
                    . Window positions, visibility, Desktop Mode, Click-through, and tasks are
                    preserved.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      {onOpenBackgroundEditor && (
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-1.5">
          <span className="text-[10.5px] text-[var(--text-muted)]">
            Customize colors, gradients, or images
          </span>
          <button
            type="button"
            onClick={onOpenBackgroundEditor}
            className="dewdrop-focus inline-flex items-center gap-1 rounded bg-[var(--surface-hover)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)]"
          >
            <FolderOpen className="h-3 w-3" />
            <span>Background Studio</span>
          </button>
        </div>
      )}
    </div>
  );
}
