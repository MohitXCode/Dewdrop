import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Archive,
  Bold,
  Check,
  CheckSquare,
  Copy,
  Flag,
  Italic,
  List,
  ListOrdered,
  MoreHorizontal,
  MoreVertical,
  Palette,
  Plus,
  StickyNote as StickyNoteIcon,
  Strikethrough,
  Trash2,
  Underline,
  X,
} from "lucide-react";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import { WindowModeMenu } from "@/components/layout/WindowModeMenu";
import { seedBackgroundAssetCache } from "@/features/appearance/backgroundAssetCache";
import { CURATED_BACKGROUND_PRESETS } from "@/features/appearance/backgroundPresets";
import type { ImportBackgroundImageResult } from "@/types/background";
import {
  createNoteAutosaveController,
  type AutosaveController,
} from "@/features/notes/noteAutosave";
import {
  applyFormatToRange,
  spliceSpansText,
  spansToText,
  type SpanStyleKey,
} from "@/features/notes/noteSpans";
import {
  createEmptyNoteDocument,
  extractNotePlainText,
  NOTE_COLOR_LIST,
  NOTE_PRESETS,
  parseNoteDocumentWithRecovery,
  resolveNotePalette,
} from "@/features/notes/noteColors";
import { isTauriRuntime } from "@/services/dewdropService";
import { getQuickDueDate } from "@/utils/dates";
import { parsePriorityShortcut, PRIORITY_DISPLAY_META } from "@/utils/priorityParse";
import { getDefaultInboxListId } from "@/utils/taskCreation";
import type { Task } from "@/types/task";
import type { TaskListModel } from "@/types/list";
import type {
  NoteBlock,
  NoteBlockType,
  NoteColorPreset,
  NoteDocument,
  StickyNote,
} from "@/types/note";

const AUTOSAVE_DEBOUNCE_MS = 350;

function getUrlNoteId(): string {
  return new URLSearchParams(window.location.search).get("noteId")?.trim() || "";
}

function makeBlockId(): string {
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StickyNoteApp() {
  const noteId = getUrlNoteId();
  const [note, setNote] = useState<StickyNote | null>(null);
  const [title, setTitle] = useState("");
  const [doc, setDoc] = useState<NoteDocument>(createEmptyNoteDocument);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showColors, setShowColors] = useState(false);
  const [noteBgTab, setNoteBgTab] = useState<"presets" | "solid" | "gradient" | "glass" | "image">(
    "presets",
  );
  const [noteSolidHex, setNoteSolidHex] = useState("#FBF7F0");
  const [noteGradStart, setNoteGradStart] = useState("#F2F7F5");
  const [noteGradEnd, setNoteGradEnd] = useState("#DCEAE4");
  const [noteGlassOpacity, setNoteGlassOpacity] = useState(0.84);
  const [noteMissingAssetId, setNoteMissingAssetId] = useState<string | null>(null);
  const [noteImageBusy, setNoteImageBusy] = useState(false);
  const [noteImageError, setNoteImageError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [showMoreFormatting, setShowMoreFormatting] = useState(false);
  const [lists, setLists] = useState<TaskListModel[]>([]);
  const [convertText, setConvertText] = useState<string | null>(null);
  const [convertListId, setConvertListId] = useState<string>("");
  const [convertDueDate, setConvertDueDate] = useState<string | null>(null);
  const [convertKeepLiteral, setConvertKeepLiteral] = useState(false);
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertNotice, setConvertNotice] = useState<{
    taskId: string;
    listId: string;
    message: string;
  } | null>(null);
  const [lastConverted, setLastConverted] = useState<{
    taskId: string;
    listId: string;
    signature: string;
  } | null>(null);
  const convertBusyRef = useRef(false);
  const convertNoticeTimerRef = useRef<number | null>(null);
  const convertBodyRef = useRef<HTMLDivElement>(null);
  const convertInputRef = useRef<HTMLInputElement>(null);
  const [activeBlockId, setActiveBlockId] = useState<string>("b-1");
  const selectionRef = useRef<{ blockId: string; start: number; end: number }>({
    blockId: "b-1",
    start: 0,
    end: 0,
  });

  const revRef = useRef<number>(1);
  const prevConvertOpenRef = useRef(false);
  useEffect(() => {
    const isOpen = convertText !== null;
    if (isOpen && !prevConvertOpenRef.current && convertBodyRef.current) {
      convertBodyRef.current.scrollTop = 0;
    }
    prevConvertOpenRef.current = isOpen;
  }, [convertText]);
  const composingRef = useRef(false);
  const noteRef = useRef<StickyNote | null>(null);
  const latestRef = useRef<{ title: string; doc: NoteDocument }>({
    title: "",
    doc: createEmptyNoteDocument(),
  });
  const autosaveRef = useRef<AutosaveController<{ title: string; doc: NoteDocument }> | null>(null);

  useEffect(() => {
    latestRef.current = { title, doc };
  }, [title, doc]);

  useEffect(() => {
    noteRef.current = note;
  }, [note]);

  useEffect(() => {
    const controller = createNoteAutosaveController<{ title: string; doc: NoteDocument }>({
      debounceMs: AUTOSAVE_DEBOUNCE_MS,
      isComposing: () => composingRef.current,
      save: async (snapshot) => {
        const active = noteRef.current;
        if (!active || !isTauriRuntime()) return;
        const saved = await invoke<StickyNote>("save_note_content", {
          input: {
            id: active.id,
            title: snapshot.title,
            contentJson: JSON.stringify(snapshot.doc),
            contentText: extractNotePlainText(snapshot.doc),
            contentFormatVersion: 1,
            expectedRevision: revRef.current,
          },
        });
        revRef.current = saved.revision;
        setNote(saved);
      },
      onStatus: (next, err) => {
        setSaveState(next);
        setSaveError(err);
      },
    });
    autosaveRef.current = controller;
    return () => {
      controller.cancelTimer();
      autosaveRef.current = null;
    };
  }, []);

  const loadNote = useCallback(async () => {
    if (!noteId || !isTauriRuntime()) {
      setLoadError("Note identifier is missing or unavailable.");
      return;
    }
    try {
      const [loaded, taskLists] = await Promise.all([
        invoke<StickyNote | null>("get_note", { idOrLabel: noteId }),
        invoke<TaskListModel[]>("list_lists").catch(() => [] as TaskListModel[]),
      ]);
      if (!loaded || loaded.deletedAt !== null) {
        setLoadError("This note was deleted or could not be found.");
        return;
      }
      setNote(loaded);
      noteRef.current = loaded;
      setTitle(loaded.title);
      const parsed = parseNoteDocumentWithRecovery(loaded.contentJson, loaded.contentText);
      if (parsed.status === "invalid") {
        setRecoveryNotice(null);
        setLoadError(
          parsed.reason === "unsupported_version"
            ? "This note uses an unsupported newer document format. Editing is paused to protect the original data."
            : "This note's saved document format is corrupted. Editing is paused to protect the original data.",
        );
        return;
      }
      setRecoveryNotice(
        parsed.status === "recovered_text"
          ? "Recovered plain text from a malformed note. Original data is preserved until you edit."
          : null,
      );
      setDoc(parsed.doc);
      revRef.current = loaded.revision;
      setLists(taskLists);
      setConvertListId(getDefaultInboxListId(taskLists));
      setLoadError(null);
      setSaveState("saved");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [noteId]);

  useEffect(() => {
    const id = window.setTimeout(() => void loadNote(), 0);
    return () => window.clearTimeout(id);
  }, [loadNote]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    if (!autosaveRef.current) return true;
    return autosaveRef.current.flush();
  }, []);

  const scheduleSave = useCallback((nextTitle?: string, nextDoc?: NoteDocument) => {
    const snap = {
      title: nextTitle ?? latestRef.current.title,
      doc: nextDoc ?? latestRef.current.doc,
    };
    latestRef.current = snap;
    autosaveRef.current?.markDirty(snap);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    const unlisteners: (() => void)[] = [];
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        event.preventDefault();
        const ok = await flushSave();
        if (ok && noteRef.current) {
          await invoke("hide_note", { id: noteRef.current.id }).catch(() => {});
        }
      })
      .then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      });
    void listen<{ requestId: string; windowLabel: string }>(
      "dewdrop://request-note-flush",
      async (event) => {
        const ok = await flushSave();
        await invoke("acknowledge_note_flush", {
          requestId: event.payload.requestId,
          ok,
        }).catch(() => {});
      },
    ).then((fn) => {
      if (!active) fn();
      else unlisteners.push(fn);
    });
    return () => {
      active = false;
      for (const u of unlisteners) u();
    };
  }, [flushSave]);

  const updateMeta = async (patch: Record<string, unknown>) => {
    if (!note || !isTauriRuntime()) return;
    if (patch.archived === true) {
      const ok = await flushSave();
      if (!ok) return;
    }
    try {
      const updated = await invoke<StickyNote>("update_note", {
        input: { id: note.id, ...patch },
      });
      setNote(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClose = async () => {
    const ok = await flushSave();
    if (!ok) {
      // Never hide a note when unsaved edits failed to persist.
      return;
    }
    if (note && isTauriRuntime()) {
      await invoke("hide_note", { id: note.id }).catch(() => {});
    }
  };

  const updateBlock = (blockId: string, updater: (b: NoteBlock) => NoteBlock) => {
    setDoc((prev) => {
      const next = {
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
      };
      scheduleSave(undefined, next);
      return next;
    });
  };

  const addBlock = (type: NoteBlockType, afterId?: string) => {
    const newBlock: NoteBlock = {
      id: makeBlockId(),
      type,
      checked: type === "checklist" ? false : undefined,
      spans: [{ text: "" }],
    };
    setDoc((prev) => {
      const blocks = !afterId
        ? [...prev.blocks, newBlock]
        : (() => {
            const idx = prev.blocks.findIndex((b) => b.id === afterId);
            const copy = [...prev.blocks];
            copy.splice(idx === -1 ? copy.length : idx + 1, 0, newBlock);
            return copy;
          })();
      const next = { ...prev, blocks };
      scheduleSave(undefined, next);
      return next;
    });
    setActiveBlockId(newBlock.id);
  };

  const removeBlock = (blockId: string) => {
    setDoc((prev) => {
      const next =
        prev.blocks.length <= 1
          ? createEmptyNoteDocument()
          : { ...prev, blocks: prev.blocks.filter((b) => b.id !== blockId) };
      scheduleSave(undefined, next);
      return next;
    });
  };

  const toggleActiveSpanStyle = (key: SpanStyleKey) => {
    const sel = selectionRef.current;
    const targetId = sel.blockId || activeBlockId;
    updateBlock(targetId, (b) => {
      const len = spansToText(b.spans).length;
      if (sel.blockId === b.id && sel.end > sel.start) {
        return { ...b, spans: applyFormatToRange(b.spans, sel.start, sel.end, key) };
      }
      if (len === 0) return b;
      return { ...b, spans: applyFormatToRange(b.spans, 0, len, key) };
    });
  };

  const openConvertPanel = (prefill: string) => {
    setConvertText(prefill);
    setConvertListId((prev) =>
      prev && lists.some((l) => l.id === prev) ? prev : getDefaultInboxListId(lists),
    );
    setConvertDueDate(null);
    setConvertKeepLiteral(false);
    setConvertError(null);
    window.requestAnimationFrame(() => {
      if (convertBodyRef.current) {
        convertBodyRef.current.scrollTop = 0;
      }
      convertInputRef.current?.focus();
    });
  };

  const parsedConvertPriority =
    convertText !== null && !convertKeepLiteral ? parsePriorityShortcut(convertText) : null;

  const handleConvertToTask = async () => {
    const trimmed = convertText?.trim() ?? "";
    if (!trimmed || convertBusyRef.current || !isTauriRuntime()) return;
    if (
      parsedConvertPriority &&
      parsedConvertPriority.hasMatch &&
      !parsedConvertPriority.strippedTitle.trim()
    ) {
      setConvertError("Enter a task title (not only a priority shortcut).");
      return;
    }
    const finalTitle =
      parsedConvertPriority && parsedConvertPriority.hasMatch
        ? parsedConvertPriority.cleanTitle
        : trimmed;
    const targetPriority =
      parsedConvertPriority && parsedConvertPriority.priority !== null
        ? parsedConvertPriority.priority
        : undefined;
    convertBusyRef.current = true;
    setConvertBusy(true);
    setConvertError(null);
    const targetListId = convertListId || getDefaultInboxListId(lists);
    const targetListName = lists.find((l) => l.id === targetListId)?.name ?? "Inbox";
    const todayIso = getQuickDueDate("today");
    const tomorrowIso = getQuickDueDate("tomorrow");
    try {
      const created = await invoke<Task>("create_task", {
        input: {
          listId: targetListId,
          title: finalTitle.slice(0, 200),
          priority: targetPriority,
          dueDate: convertDueDate,
        },
      });
      const dueSuffix =
        convertDueDate === todayIso
          ? " for today"
          : convertDueDate === tomorrowIso
            ? " for tomorrow"
            : convertDueDate
              ? ` for ${convertDueDate}`
              : "";
      const sig = `${trimmed}|${targetListId}|${convertDueDate ?? ""}`;
      setLastConverted({ taskId: created.id, listId: created.listId, signature: sig });
      setConvertNotice({
        taskId: created.id,
        listId: created.listId,
        message: `Task added to ${targetListName}${dueSuffix}`,
      });
      if (convertNoticeTimerRef.current !== null) {
        window.clearTimeout(convertNoticeTimerRef.current);
      }
      convertNoticeTimerRef.current = window.setTimeout(() => {
        setConvertNotice(null);
      }, 7000);
      setConvertText(null);
    } catch (err) {
      setConvertError(err instanceof Error ? err.message : String(err));
    } finally {
      convertBusyRef.current = false;
      setConvertBusy(false);
    }
  };

  const handleViewConvertedTask = async (taskId: string, listId: string) => {
    if (!isTauriRuntime()) return;
    try {
      await invoke("focus_task_in_widget", { taskId, listId });
      setConvertNotice(null);
    } catch (err) {
      setConvertError(err instanceof Error ? err.message : String(err));
    }
  };

  if (loadError || !note) {
    return (
      <main className="dewdrop-shell dewdrop-note-shell flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
        <p role="alert" className="text-xs font-semibold text-[var(--text-primary)]">
          {loadError ?? "Loading note..."}
        </p>
        {loadError && (
          <button
            type="button"
            onClick={() => void loadNote()}
            className="rounded bg-[var(--accent-primary)] px-3 py-1 text-xs font-medium text-[var(--accent-contrast)]"
          >
            Retry
          </button>
        )}
      </main>
    );
  }

  const palette = resolveNotePalette(note.colorPreset as NoteColorPreset, note.themeOverride);
  const fontClass =
    note.fontSize === "sm"
      ? "text-[12px] leading-relaxed"
      : note.fontSize === "lg"
        ? "text-[15px] leading-relaxed"
        : "text-[13px] leading-relaxed";

  const hasCustomBg = Boolean(note.backgroundConfig && note.backgroundConfig.mode !== "default");
  const noteMissingAsset = Boolean(
    note.backgroundConfig?.mode === "image" &&
    note.backgroundConfig.imageAssetId &&
    noteMissingAssetId === note.backgroundConfig.imageAssetId,
  );

  const handleChooseNoteImage = async () => {
    if (!isTauriRuntime() || noteImageBusy) return;
    setNoteImageBusy(true);
    setNoteImageError(null);
    try {
      const result = await invoke<ImportBackgroundImageResult | null>(
        "pick_and_import_background_image",
      );
      if (!result) return;
      seedBackgroundAssetCache(result.asset.id, result.dataUrl);
      setNoteMissingAssetId(null);
      try {
        await updateMeta({
          backgroundConfig: {
            version: 1,
            mode: "image",
            imageAssetId: result.asset.id,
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
          },
        });
        await invoke("commit_window_background_draft", {
          committedAssetId: result.asset.id,
        }).catch(() => {});
        setShowColors(false);
      } catch (saveErr) {
        await invoke("set_window_background_draft_assets", { assetIds: [] }).catch(() => {});
        throw saveErr;
      }
    } catch (err) {
      setNoteImageError(err instanceof Error ? err.message : String(err));
    } finally {
      setNoteImageBusy(false);
    }
  };

  return (
    <BackgroundLayer
      config={note.backgroundConfig ?? null}
      themeMode={note.themeOverride ?? "system"}
      onMissingAsset={(id) => setNoteMissingAssetId(id)}
      className="dewdrop-note-shell h-full w-full border"
      style={{
        borderColor: hasCustomBg ? "var(--border-subtle)" : palette.border,
      }}
    >
      <main
        className="@container/note flex h-full w-full flex-col overflow-hidden"
        style={
          hasCustomBg
            ? { color: "var(--text-primary)" }
            : {
                backgroundColor: palette.bg,
                color: palette.fg,
                opacity: note.opacity,
              }
        }
      >
        <header
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("button, input")) return;
            if (isTauriRuntime()) void getCurrentWindow().startDragging();
          }}
          className="relative flex items-center gap-1 px-2 pt-2 pb-1.5"
          style={{ borderBottom: `1px solid ${palette.border}` }}
        >
          <StickyNoteIcon className="h-3.5 w-3.5 shrink-0" style={{ color: palette.accent }} />
          <input
            type="text"
            aria-label="Note title"
            placeholder="Untitled note"
            title={title || "Untitled note"}
            value={title}
            onChange={(e) => {
              const val = e.target.value;
              setTitle(val);
              scheduleSave(val, undefined);
            }}
            onBlur={() => void flushSave()}
            maxLength={120}
            className="dewdrop-focus min-w-0 flex-1 truncate rounded bg-transparent px-1 text-[13px] font-semibold placeholder:opacity-50"
          />
          <WindowModeMenu
            mode={note.windowMode ?? (note.alwaysOnTop ? "always_on_top" : "normal")}
            onChange={(m) => void updateMeta({ windowMode: m, alwaysOnTop: m === "always_on_top" })}
            clickThrough={note.clickThrough ?? false}
            onToggleClickThrough={async (enabled) => {
              if (enabled) {
                if (composingRef.current) {
                  setLoadError("Finish text composition before enabling click-through.");
                  return;
                }
                const ok = await flushSave();
                if (!ok) {
                  setLoadError("Could not save pending note edits before enabling click-through.");
                  return;
                }
              }
              await updateMeta({ clickThrough: enabled });
            }}
          />
          <button
            type="button"
            aria-label="Note color"
            onClick={() => {
              setShowColors((v) => !v);
              setShowMore(false);
              setShowMoreFormatting(false);
            }}
            className="dewdrop-focus rounded p-1 hover:opacity-80"
            style={{ color: palette.muted }}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="More note actions"
            onClick={() => {
              setShowMore((v) => !v);
              setShowColors(false);
              setShowMoreFormatting(false);
            }}
            className="dewdrop-focus rounded p-1 hover:opacity-80"
            style={{ color: palette.muted }}
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close note"
            onClick={() => void handleClose()}
            className="dewdrop-focus rounded p-1 hover:opacity-80"
            style={{ color: palette.muted }}
          >
            <X className="h-3.5 w-3.5" />
          </button>

          {showColors && (
            <div
              role="dialog"
              aria-label="Choose note appearance"
              className="absolute top-9 right-8 z-30 max-h-[260px] w-56 space-y-2 overflow-y-auto rounded-lg border p-2.5 shadow-lg"
              style={{
                backgroundColor: hasCustomBg ? "var(--surface-elevated)" : palette.bg,
                borderColor: hasCustomBg ? "var(--border-subtle)" : palette.border,
                color: hasCustomBg ? "var(--text-primary)" : palette.fg,
              }}
            >
              <div className="flex items-center justify-between text-[10.5px] font-semibold">
                <span>Note Appearance</span>
                {hasCustomBg && (
                  <button
                    type="button"
                    onClick={() => {
                      void updateMeta({ clearBackgroundConfig: true });
                      setShowColors(false);
                    }}
                    className="underline"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {NOTE_COLOR_LIST.map((preset) => {
                  const p = NOTE_PRESETS[preset].light;
                  const selected = !hasCustomBg && note.colorPreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      title={p.label}
                      aria-label={p.label}
                      aria-pressed={selected}
                      onClick={() => {
                        void updateMeta({ colorPreset: preset, clearBackgroundConfig: true });
                        setShowColors(false);
                      }}
                      className="flex h-5 w-5 items-center justify-center rounded-full border"
                      style={{
                        backgroundColor: p.swatch,
                        borderColor: selected ? palette.fg : palette.border,
                      }}
                    >
                      {selected && <Check className="h-3 w-3" style={{ color: p.fg }} />}
                    </button>
                  );
                })}
              </div>

              <div
                className="flex gap-1 border-t pt-1.5 text-[10px]"
                style={{ borderColor: palette.border }}
              >
                {(["presets", "solid", "gradient", "glass", "image"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setNoteBgTab(tab)}
                    className="flex-1 rounded px-1 py-0.5 font-medium capitalize"
                    style={
                      noteBgTab === tab
                        ? { backgroundColor: palette.accent, color: "#fff" }
                        : { opacity: 0.75 }
                    }
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {noteBgTab === "presets" && (
                <div className="grid grid-cols-6 gap-1">
                  {CURATED_BACKGROUND_PRESETS.map((preset) => {
                    const selected = note.backgroundConfig?.presetId === preset.id;
                    const swatchBg =
                      preset.config.mode === "gradient" && preset.config.gradientStops
                        ? `linear-gradient(135deg, ${preset.config.gradientStops[0]?.color}, ${preset.config.gradientStops[1]?.color})`
                        : (preset.config.glassTint ?? preset.config.solidColor ?? preset.accentHex);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        aria-label={`${preset.label} note background`}
                        aria-pressed={selected}
                        onClick={() => {
                          void updateMeta({ backgroundConfig: preset.config });
                          setShowColors(false);
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded border"
                        style={{
                          background: swatchBg,
                          borderColor: selected ? palette.fg : palette.border,
                        }}
                      >
                        {selected && (
                          <Check
                            className="h-2.5 w-2.5"
                            style={{ color: preset.tone === "dark" ? "#fff" : "#16181d" }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {noteBgTab === "solid" && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Note solid color"
                    value={noteSolidHex}
                    onChange={(e) => setNoteSolidHex(e.target.value.toUpperCase())}
                    className="h-6 w-7 rounded border bg-transparent p-0.5"
                  />
                  <span className="font-mono text-[10.5px]">{noteSolidHex}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void updateMeta({
                        backgroundConfig: {
                          version: 1,
                          mode: "solid",
                          solidColor: noteSolidHex,
                          opacity: 0.96,
                          readabilityOverlay: 0,
                        },
                      });
                      setShowColors(false);
                    }}
                    className="ml-auto rounded px-2 py-0.5 text-[10.5px] font-medium text-white"
                    style={{ backgroundColor: palette.accent }}
                  >
                    Apply
                  </button>
                </div>
              )}

              {noteBgTab === "gradient" && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Note gradient start"
                    value={noteGradStart}
                    onChange={(e) => setNoteGradStart(e.target.value.toUpperCase())}
                    className="h-6 w-7 rounded border bg-transparent p-0.5"
                  />
                  <input
                    type="color"
                    aria-label="Note gradient end"
                    value={noteGradEnd}
                    onChange={(e) => setNoteGradEnd(e.target.value.toUpperCase())}
                    className="h-6 w-7 rounded border bg-transparent p-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void updateMeta({
                        backgroundConfig: {
                          version: 1,
                          mode: "gradient",
                          gradientKind: "linear",
                          gradientAngle: 155,
                          gradientStops: [
                            { color: noteGradStart, position: 0 },
                            { color: noteGradEnd, position: 100 },
                          ],
                          opacity: 0.96,
                          readabilityOverlay: 0,
                        },
                      });
                      setShowColors(false);
                    }}
                    className="ml-auto rounded px-2 py-0.5 text-[10.5px] font-medium text-white"
                    style={{ backgroundColor: palette.accent }}
                  >
                    Apply
                  </button>
                </div>
              )}

              {noteBgTab === "glass" && (
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between text-[10.5px]">
                    <span>Opacity ({Math.round(noteGlassOpacity * 100)}%)</span>
                    <input
                      type="range"
                      aria-label="Note glass opacity"
                      min={40}
                      max={95}
                      value={Math.round(noteGlassOpacity * 100)}
                      onChange={(e) => setNoteGlassOpacity(Number(e.target.value) / 100)}
                      className="w-24"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      void updateMeta({
                        backgroundConfig: {
                          version: 1,
                          mode: "glass",
                          glassTint: "#F4F8F6",
                          glassBlurPx: 14,
                          opacity: noteGlassOpacity,
                          readabilityOverlay: 0.14,
                        },
                      });
                      setShowColors(false);
                    }}
                    className="w-full rounded px-2 py-1 text-[10.5px] font-medium text-white"
                    style={{ backgroundColor: palette.accent }}
                  >
                    Apply Glass
                  </button>
                </div>
              )}

              {noteBgTab === "image" && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={noteImageBusy || !isTauriRuntime()}
                      onClick={() => void handleChooseNoteImage()}
                      className="flex-1 rounded px-2 py-1 text-[10.5px] font-medium text-white disabled:opacity-50"
                      style={{ backgroundColor: palette.accent }}
                    >
                      {noteImageBusy
                        ? "Importing..."
                        : note.backgroundConfig?.mode === "image"
                          ? "Replace Image"
                          : "Choose Image"}
                    </button>
                    {note.backgroundConfig?.mode === "image" && (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteMissingAssetId(null);
                          void updateMeta({ backgroundConfig: null });
                          setShowColors(false);
                        }}
                        className="rounded border px-2 py-1 text-[10.5px]"
                        style={{ borderColor: palette.border }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  {noteImageError && (
                    <p className="text-[10px] text-[var(--status-danger)]">{noteImageError}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {showMore && (
            <div
              role="menu"
              className="absolute top-9 right-2 z-30 w-44 rounded-lg border p-1 text-xs shadow-lg"
              style={{ backgroundColor: palette.bg, borderColor: palette.border }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const selection = window.getSelection()?.toString().trim();
                  const firstLine = extractNotePlainText(doc)
                    .split("\n")
                    .map((l) => l.trim())
                    .find(Boolean);
                  openConvertPanel(selection || title.trim() || firstLine || "");
                  setShowMore(false);
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:opacity-80"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Convert to task
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMore(false);
                  void flushSave().then((ok) => {
                    if (ok) void invoke("duplicate_note", { id: note.id });
                  });
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:opacity-80"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate note
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMore(false);
                  void flushSave().then((ok) => {
                    if (ok) void updateMeta({ archived: true });
                  });
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:opacity-80"
              >
                <Archive className="h-3.5 w-3.5" />
                Archive note
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowMore(false);
                  void flushSave().then((ok) => {
                    if (ok) void invoke("soft_delete_note", { id: note.id });
                  });
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-red-600 hover:opacity-80"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete note
              </button>
            </div>
          )}
        </header>

        {recoveryNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]"
            style={{
              backgroundColor: "var(--surface-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <span className="truncate" title={recoveryNotice}>
              {recoveryNotice}
            </span>
            <button
              type="button"
              aria-label="Dismiss recovery notice"
              onClick={() => setRecoveryNotice(null)}
              className="dewdrop-focus shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {noteMissingAsset && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]"
            style={{
              backgroundColor: "var(--surface-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <span className="truncate">Background image missing.</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleChooseNoteImage()}
                className="rounded px-2 py-0.5 text-[10.5px] font-medium text-white"
                style={{ backgroundColor: palette.accent }}
              >
                Choose
              </button>
              <button
                type="button"
                onClick={() => {
                  setNoteMissingAssetId(null);
                  void updateMeta({ backgroundConfig: null });
                }}
                className="rounded border px-2 py-0.5 text-[10.5px]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        <div className={`dewdrop-scroll flex-1 space-y-1 overflow-y-auto px-3 py-2.5 ${fontClass}`}>
          {doc.blocks.map((block, idx) => {
            const text = spansToText(block.spans);

            let numberedValue = 0;
            if (block.type === "numbered") {
              numberedValue = 1;
              for (let j = idx - 1; j >= 0 && doc.blocks[j]?.type === "numbered"; j--) {
                numberedValue += 1;
              }
            }

            return (
              <div key={block.id} className="group flex items-start gap-1.5">
                {block.type === "checklist" && (
                  <input
                    type="checkbox"
                    aria-label="Checklist item complete"
                    checked={Boolean(block.checked)}
                    onChange={(e) =>
                      updateBlock(block.id, (b) => ({ ...b, checked: e.target.checked }))
                    }
                    className="mt-1 shrink-0"
                    style={{ accentColor: palette.accent }}
                  />
                )}
                {block.type === "bullet" && (
                  <span className="mt-0.5 shrink-0 select-none" style={{ color: palette.muted }}>
                    •
                  </span>
                )}
                {block.type === "numbered" && (
                  <span
                    className="mt-0.5 shrink-0 tabular-nums select-none"
                    style={{ color: palette.muted }}
                  >
                    {numberedValue}.
                  </span>
                )}
                <div
                  className="relative min-w-0 flex-1 rounded focus-within:ring-1 focus-within:ring-[var(--accent-primary)]"
                  style={{ opacity: block.checked ? 0.6 : 1 }}
                >
                  {/* Read-only mixed-span rich text layer kept in identical metrics beneath transparent textarea */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none min-h-[1.5em] break-words whitespace-pre-wrap"
                  >
                    {text.length === 0 ? (
                      <span className="opacity-45">
                        {doc.blocks.length === 1 ? "Write a note..." : "\u200b"}
                      </span>
                    ) : (
                      block.spans.map((s, sIdx) => (
                        <span
                          key={sIdx}
                          style={{
                            fontWeight: s.bold ? 700 : 400,
                            fontStyle: s.italic ? "italic" : "normal",
                            textDecoration:
                              [
                                s.underline ? "underline" : "",
                                s.strike || block.checked ? "line-through" : "",
                              ]
                                .filter(Boolean)
                                .join(" ") || "none",
                          }}
                        >
                          {s.text}
                        </span>
                      ))
                    )}
                  </div>
                  <textarea
                    rows={1}
                    aria-label={block.type === "checklist" ? "Checklist item" : "Note text"}
                    value={text}
                    onFocus={() => setActiveBlockId(block.id)}
                    onSelect={(e) => {
                      const el = e.currentTarget;
                      selectionRef.current = {
                        blockId: block.id,
                        start: el.selectionStart ?? 0,
                        end: el.selectionEnd ?? 0,
                      };
                    }}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                      scheduleSave();
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateBlock(block.id, (b) => ({
                        ...b,
                        spans: spliceSpansText(b.spans, val),
                      }));
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
                        const lower = e.key.toLowerCase();
                        if (lower === "b" || lower === "i" || lower === "u") {
                          e.preventDefault();
                          const el = e.currentTarget;
                          selectionRef.current = {
                            blockId: block.id,
                            start: el.selectionStart ?? 0,
                            end: el.selectionEnd ?? 0,
                          };
                          toggleActiveSpanStyle(
                            lower === "b" ? "bold" : lower === "i" ? "italic" : "underline",
                          );
                          return;
                        }
                      }
                      if (e.key === "Enter" && !e.shiftKey && !composingRef.current) {
                        e.preventDefault();
                        addBlock(block.type, block.id);
                      } else if (e.key === "Backspace" && text === "" && doc.blocks.length > 1) {
                        e.preventDefault();
                        removeBlock(block.id);
                      }
                    }}
                    className="absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent text-transparent outline-none"
                    style={{ caretColor: palette.fg }}
                  />
                </div>
                {block.type === "checklist" && text.trim() && (
                  <button
                    type="button"
                    title="Convert checklist item to task"
                    aria-label="Convert checklist item to task"
                    onClick={() => openConvertPanel(text.trim())}
                    className="dewdrop-focus mt-0.5 hidden shrink-0 rounded p-0.5 group-focus-within:inline-flex group-hover:inline-flex"
                    style={{ color: palette.muted }}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {convertText !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Convert to task"
            className="absolute inset-0 z-40 flex flex-col text-xs backdrop-blur-sm"
            style={{
              backgroundColor: palette.bg,
              color: palette.fg,
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setConvertText(null);
              }
            }}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2"
              style={{ borderColor: palette.border }}
            >
              <p className="font-semibold">Convert to task</p>
              <button
                type="button"
                aria-label="Close conversion panel"
                onClick={() => setConvertText(null)}
                className="dewdrop-focus rounded p-0.5 hover:opacity-80"
                style={{ color: palette.muted }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div
              ref={convertBodyRef}
              className="dewdrop-scroll min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pt-3 pb-2.5"
            >
              {lastConverted &&
                lastConverted.signature ===
                  `${convertText.trim()}|${convertListId || getDefaultInboxListId(lists)}|${convertDueDate ?? ""}` && (
                  <p
                    className="rounded border px-2 py-1 text-[10.5px]"
                    style={{ borderColor: palette.border, color: palette.muted }}
                  >
                    Already added just now ·{" "}
                    <button
                      type="button"
                      onClick={() =>
                        void handleViewConvertedTask(lastConverted.taskId, lastConverted.listId)
                      }
                      className="dewdrop-focus underline hover:opacity-80"
                      style={{ color: palette.accent }}
                    >
                      View task
                    </button>
                  </p>
                )}

              {convertError && (
                <p
                  role="alert"
                  className="rounded bg-red-500/15 px-2 py-1 text-[11px] text-red-700 dark:text-red-300"
                >
                  {convertError}
                </p>
              )}

              <label className="block space-y-1.5">
                <span className="block text-[10.5px] font-medium" style={{ color: palette.muted }}>
                  Task title
                </span>
                <input
                  ref={convertInputRef}
                  type="text"
                  aria-label="Task title"
                  autoFocus
                  value={convertText}
                  onChange={(e) => {
                    setConvertText(e.target.value);
                    setConvertKeepLiteral(false);
                    setConvertError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleConvertToTask();
                    }
                  }}
                  className="dewdrop-focus w-full rounded border bg-transparent px-2 py-1 text-xs"
                  style={{ borderColor: palette.border }}
                />
              </label>

              {parsedConvertPriority && parsedConvertPriority.priority !== null && (
                <div className="flex items-center gap-1.5 text-[10.5px]">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium"
                    style={{
                      backgroundColor: "var(--surface-hover)",
                      color:
                        parsedConvertPriority.priority === "none"
                          ? "var(--text-secondary)"
                          : PRIORITY_DISPLAY_META[parsedConvertPriority.priority].colorVar,
                    }}
                  >
                    <Flag className="h-2.5 w-2.5" aria-hidden="true" />
                    {PRIORITY_DISPLAY_META[parsedConvertPriority.priority].label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConvertKeepLiteral(true)}
                    className="underline opacity-75 hover:opacity-100"
                    style={{ color: palette.muted }}
                  >
                    Keep literal text
                  </button>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-[10.5px] font-medium" style={{ color: palette.muted }}>
                  Add to
                </span>
                <select
                  aria-label="Add to"
                  value={convertListId}
                  onChange={(e) => setConvertListId(e.target.value)}
                  className="dewdrop-focus w-full truncate rounded border bg-transparent px-1.5 py-1 text-[11px]"
                  style={{ borderColor: palette.border }}
                >
                  {lists.map((l) => (
                    <option key={l.id} value={l.id} style={{ color: "#111" }}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <span className="block text-[10.5px] font-medium" style={{ color: palette.muted }}>
                  Due date
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { label: "No date", value: null },
                      { label: "Today", value: getQuickDueDate("today") },
                      { label: "Tomorrow", value: getQuickDueDate("tomorrow") },
                    ] as const
                  ).map((opt) => {
                    const active = convertDueDate === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setConvertDueDate(opt.value)}
                        aria-pressed={active}
                        className="dewdrop-focus rounded border px-1.5 py-0.5 text-[10.5px] font-medium"
                        style={{
                          borderColor: active ? palette.accent : palette.border,
                          backgroundColor: active ? palette.accent : "transparent",
                          color: active ? "#fff" : palette.fg,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  <input
                    type="date"
                    aria-label="Choose date"
                    value={convertDueDate ?? ""}
                    onChange={(e) => setConvertDueDate(e.target.value || null)}
                    className="dewdrop-focus rounded border bg-transparent px-1 py-0.5 text-[10.5px]"
                    style={{ borderColor: palette.border }}
                  />
                </div>
              </div>
            </div>

            <div
              className="flex shrink-0 items-center justify-end gap-1.5 border-t px-3 py-2"
              style={{ borderColor: palette.border }}
            >
              <button
                type="button"
                onClick={() => setConvertText(null)}
                className="dewdrop-focus rounded px-2.5 py-1 text-[11px]"
                style={{ color: palette.muted }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!convertText.trim() || convertBusy}
                onClick={() => void handleConvertToTask()}
                className="dewdrop-focus rounded px-3 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: palette.accent }}
              >
                {convertBusy ? "Adding..." : "Add task"}
              </button>
            </div>
          </div>
        )}

        {convertNotice && convertText === null && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px]"
            style={{ borderColor: palette.border }}
          >
            <span className="truncate">{convertNotice.message}</span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleViewConvertedTask(convertNotice.taskId, convertNotice.listId)
                }
                className="dewdrop-focus font-semibold underline hover:opacity-80"
                style={{ color: palette.accent }}
              >
                View task
              </button>
              <button
                type="button"
                aria-label="Dismiss confirmation"
                onClick={() => setConvertNotice(null)}
                className="dewdrop-focus rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <footer
          className="relative flex items-center justify-between gap-1 px-2.5 py-1.5 text-[10.5px]"
          style={{ borderTop: `1px solid ${palette.border}`, color: palette.muted }}
        >
          <div className="flex min-w-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Bold"
              onClick={() => toggleActiveSpanStyle("bold")}
              className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
            >
              <Bold className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Italic"
              onClick={() => toggleActiveSpanStyle("italic")}
              className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
            >
              <Italic className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Underline"
              onClick={() => toggleActiveSpanStyle("underline")}
              className="dewdrop-focus hidden h-6 w-6 items-center justify-center rounded hover:opacity-80 @[250px]/note:inline-flex"
            >
              <Underline className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Strikethrough"
              onClick={() => toggleActiveSpanStyle("strike")}
              className="dewdrop-focus hidden h-6 w-6 items-center justify-center rounded hover:opacity-80 @[250px]/note:inline-flex"
            >
              <Strikethrough className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Add bullet item"
              onClick={() => addBlock("bullet", activeBlockId)}
              className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
            >
              <List className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Add numbered item"
              onClick={() => addBlock("numbered", activeBlockId)}
              className="dewdrop-focus hidden h-6 w-6 items-center justify-center rounded hover:opacity-80 @[250px]/note:inline-flex"
            >
              <ListOrdered className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Add checklist item"
              onClick={() => addBlock("checklist", activeBlockId)}
              className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
            >
              <CheckSquare className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="More formatting"
              aria-expanded={showMoreFormatting}
              aria-haspopup="menu"
              onClick={() => setShowMoreFormatting((v) => !v)}
              className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80 @[250px]/note:hidden"
            >
              <MoreHorizontal className="h-3 w-3" />
            </button>
          </div>
          {showMoreFormatting && (
            <div
              role="menu"
              aria-label="More formatting options"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setShowMoreFormatting(false);
                }
              }}
              className="absolute bottom-8 left-2 z-30 flex items-center gap-0.5 rounded-[var(--radius-sm)] border p-1 shadow-lg backdrop-blur-md @[250px]/note:hidden"
              style={{
                backgroundColor: hasCustomBg ? "var(--surface-elevated)" : palette.bg,
                borderColor: hasCustomBg ? "var(--border-subtle)" : palette.border,
                color: hasCustomBg ? "var(--text-primary)" : palette.fg,
              }}
            >
              <button
                type="button"
                role="menuitem"
                aria-label="Underline"
                onClick={() => {
                  toggleActiveSpanStyle("underline");
                  setShowMoreFormatting(false);
                }}
                className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
              >
                <Underline className="h-3 w-3" />
              </button>
              <button
                type="button"
                role="menuitem"
                aria-label="Strikethrough"
                onClick={() => {
                  toggleActiveSpanStyle("strike");
                  setShowMoreFormatting(false);
                }}
                className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
              >
                <Strikethrough className="h-3 w-3" />
              </button>
              <button
                type="button"
                role="menuitem"
                aria-label="Add numbered item"
                onClick={() => {
                  addBlock("numbered", activeBlockId);
                  setShowMoreFormatting(false);
                }}
                className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:opacity-80"
              >
                <ListOrdered className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className="shrink-0">
            {saveState === "error" ? (
              <button
                type="button"
                onClick={() => void flushSave()}
                className="underline text-red-600"
                title={saveError ?? "Save failed"}
              >
                Retry save
              </button>
            ) : saveState === "saving" ? (
              <span>Saving…</span>
            ) : saveState === "dirty" ? (
              <span>Unsaved…</span>
            ) : (
              <span>Saved</span>
            )}
          </div>
        </footer>
      </main>
    </BackgroundLayer>
  );
}
