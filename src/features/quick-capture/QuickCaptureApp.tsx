import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Bell, Calendar, Check, CornerDownLeft, Flag, Hash, Repeat, X } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { TagAutocomplete, type AutocompleteOption } from "@/features/tags/TagAutocomplete";
import { getDewdropAdapter, isTauriRuntime } from "@/services/dewdropService";
import type { TaskListModel } from "@/types/list";
import { DEFAULT_PREFERENCES, type AppPreferences } from "@/types/preferences";
import type { Tag } from "@/types/tag";
import type { TaskPriority } from "@/types/task";
import { formatDueDateLabel, formatRecurrenceLabel, formatReminderLabel } from "@/utils/dates";
import { getActiveHashtagQuery, parseHashtags } from "@/utils/hashtagParse";
import { parsePriorityShortcut, PRIORITY_DISPLAY_META } from "@/utils/priorityParse";
import { parseSmartTaskInput } from "@/utils/smartParse";
import { applyVisualPreferences } from "@/utils/theme";

interface QuickCaptureDraftSnapshot {
  text: string;
  selectedListId: string;
  manualPriority: TaskPriority | null;
  keepOriginal: boolean;
  dismissedDue: boolean;
  dismissedReminder: boolean;
  dismissedRecurrence: boolean;
  dismissedPriority: boolean;
  dismissedTags: string[];
  pendingSubmissionId: string | null;
  pendingRetry?: boolean;
  hasRestoredDraft: boolean;
  error: string | null;
}

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "none", label: "None" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

import { resolveDestinationListId } from "./quickCaptureUtils";

export function QuickCaptureApp() {
  const adapter = useMemo(() => getDewdropAdapter(), []);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listSelectRef = useRef<HTMLSelectElement>(null);
  const pendingSubmissionIdRef = useRef<string | null>(null);
  const pendingRetryRef = useRef(false);
  const submittingRef = useRef(false);
  const textRef = useRef("");
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const hydratedRef = useRef(false);
  const prefsLoadedRef = useRef(false);
  const userEditedBeforeHydrationRef = useRef(false);
  const savedFeedbackTimerRef = useRef<number | null>(null);

  const [prefs, setPrefs] = useState<AppPreferences>({ ...DEFAULT_PREFERENCES });
  const [lists, setLists] = useState<TaskListModel[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedListId, setSelectedListId] = useState("default");
  const [manualPriority, setManualPriority] = useState<TaskPriority | null>(null);
  const [text, setText] = useState("");
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [dismissedDue, setDismissedDue] = useState(false);
  const [dismissedReminder, setDismissedReminder] = useState(false);
  const [dismissedRecurrence, setDismissedRecurrence] = useState(false);
  const [dismissedPriority, setDismissedPriority] = useState(false);
  const [dismissedTags, setDismissedTags] = useState<string[]>([]);
  const [acQuery, setAcQuery] = useState<string | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const acNavigatedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [windowError, setWindowError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [pendingRetry, setPendingRetry] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (savedFeedbackTimerRef.current !== null) {
        window.clearTimeout(savedFeedbackTimerRef.current);
      }
    };
  }, []);

  const focusInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const [loadedLists, loadedTags, loadedPrefs] = await Promise.all([
        adapter.listLists(),
        adapter.listTags(),
        adapter.getPreferences(),
      ]);
      // Discard out-of-order responses or results after unmount.
      if (!mountedRef.current || loadSeqRef.current !== seq) return;
      prefsLoadedRef.current = true;
      applyVisualPreferences(loadedPrefs);
      setPrefs(loadedPrefs);
      setLists(loadedLists);
      setTags(loadedTags);
      setSelectedListId((current) =>
        current && loadedLists.some((l) => l.id === current)
          ? current
          : resolveDestinationListId(loadedLists, loadedPrefs),
      );
    } catch {
      // Keep current state if transient refresh fails.
    }
  }, [adapter]);

  useEffect(() => {
    let active = true;
    const seq = ++loadSeqRef.current;
    void (async () => {
      let draftFetchFailed = false;
      const draftPromise = isTauriRuntime()
        ? invoke<QuickCaptureDraftSnapshot | null>("get_quick_capture_draft").catch(() => {
            draftFetchFailed = true;
            return null;
          })
        : Promise.resolve(null);

      const [listsRes, tagsRes, prefsRes, savedDraft] = await Promise.all([
        adapter.listLists().then(
          (value) => ({ ok: true as const, value }),
          () => ({ ok: false as const }),
        ),
        adapter.listTags().then(
          (value) => ({ ok: true as const, value }),
          () => ({ ok: false as const }),
        ),
        adapter.getPreferences().then(
          (value) => ({ ok: true as const, value }),
          () => ({ ok: false as const }),
        ),
        draftPromise,
      ]);
      if (!active || loadSeqRef.current !== seq) return;

      const loadedLists = listsRes.ok ? listsRes.value : [];
      const loadedPrefs = prefsRes.ok ? prefsRes.value : DEFAULT_PREFERENCES;

      if (prefsRes.ok) {
        prefsLoadedRef.current = true;
        applyVisualPreferences(loadedPrefs);
        setPrefs(loadedPrefs);
      }
      if (listsRes.ok) {
        setLists(loadedLists);
      }
      if (tagsRes.ok) {
        setTags(tagsRes.value);
      }

      if (!userEditedBeforeHydrationRef.current) {
        const hasPendingRetry = Boolean(
          savedDraft?.pendingSubmissionId && (savedDraft?.pendingRetry || savedDraft?.error),
        );
        const shouldRestore =
          Boolean(savedDraft) &&
          (hasPendingRetry || !prefsRes.ok || loadedPrefs.quickCapturePreserveDraft);

        if (savedDraft && shouldRestore) {
          setText(savedDraft.text);
          textRef.current = savedDraft.text;
          setSelectedListId(
            savedDraft.selectedListId &&
              (!listsRes.ok || loadedLists.some((l) => l.id === savedDraft.selectedListId))
              ? savedDraft.selectedListId
              : resolveDestinationListId(loadedLists, loadedPrefs),
          );
          setManualPriority(savedDraft.manualPriority);
          setKeepOriginal(savedDraft.keepOriginal);
          setDismissedDue(savedDraft.dismissedDue);
          setDismissedReminder(savedDraft.dismissedReminder);
          setDismissedRecurrence(savedDraft.dismissedRecurrence);
          setDismissedPriority(savedDraft.dismissedPriority);
          setDismissedTags(savedDraft.dismissedTags);
          pendingSubmissionIdRef.current = savedDraft.pendingSubmissionId;
          pendingRetryRef.current = hasPendingRetry;
          setPendingRetry(hasPendingRetry);
          setHasRestoredDraft(savedDraft.hasRestoredDraft || savedDraft.text.trim().length > 0);
          setError(savedDraft.error);
        } else {
          if (
            savedDraft &&
            prefsRes.ok &&
            !loadedPrefs.quickCapturePreserveDraft &&
            isTauriRuntime()
          ) {
            void invoke("set_quick_capture_draft", { draft: null }).catch(() => {});
          }
          if (listsRes.ok) {
            setSelectedListId((current) =>
              current && loadedLists.some((l) => l.id === current)
                ? current
                : resolveDestinationListId(loadedLists, loadedPrefs),
            );
          }
        }
      }

      if (!draftFetchFailed) {
        hydratedRef.current = true;
        setIsHydrated(true);
      }
      if (active) focusInput();
    })();
    return () => {
      active = false;
    };
  }, [adapter, focusInput]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    const unlisteners: (() => void)[] = [];

    const track = (promise: Promise<() => void>) => {
      void promise.then((unlisten) => {
        if (cancelled) {
          unlisten();
        } else {
          unlisteners.push(unlisten);
        }
      });
    };

    track(
      listen("dewdrop://quick-capture-open", () => {
        if (cancelled) return;
        if (!pendingRetryRef.current) {
          setError(null);
        }
        setWindowError(null);
        setSavedFeedback(false);
        void loadData();
        setHasRestoredDraft((prev) => prev || textRef.current.trim().length > 0);
        focusInput();
      }),
    );

    track(
      listen<{ scope: string }>("dewdrop://data-changed", (event) => {
        if (cancelled) return;
        const scope = event.payload?.scope ?? "";
        if (scope.includes("lists") || scope.includes("tags") || scope.includes("preferences")) {
          void loadData();
        }
      }),
    );

    return () => {
      cancelled = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [loadData, focusInput]);

  // Keep transparent frameless window tightly sized to the floating card (including padding & borders).
  useEffect(() => {
    if (!isTauriRuntime() || !cardRef.current || typeof ResizeObserver === "undefined") {
      return;
    }
    const syncHeight = () => {
      const el = cardRef.current;
      if (!el) return;
      const height = el.offsetHeight + 28;
      void adapter.setQuickCaptureHeight(height);
    };
    const observer = new ResizeObserver(syncHeight);
    observer.observe(cardRef.current);
    syncHeight();
    return () => observer.disconnect();
  }, [adapter]);

  // Sync system theme changes while open.
  useEffect(() => {
    if (prefs.theme !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyVisualPreferences(prefs);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [prefs]);

  const hashtagParsed = useMemo(() => {
    if (!prefs.smartHashtagsEnabled || !text.trim()) return null;
    const res = parseHashtags(text);
    return res.tags.length > 0 ? res : null;
  }, [prefs.smartHashtagsEnabled, text]);

  const activeTagNames = useMemo(() => {
    if (!hashtagParsed || keepOriginal) return [];
    const dismissed = new Set(dismissedTags.map((t) => t.toLowerCase()));
    return hashtagParsed.tags.filter((t) => !dismissed.has(t.toLowerCase()));
  }, [hashtagParsed, keepOriginal, dismissedTags]);

  const parsed = useMemo(() => {
    const baseText = activeTagNames.length > 0 && hashtagParsed ? hashtagParsed.cleanTitle : text;
    if (!prefs.smartParsingEnabled || !baseText.trim()) return null;
    const res = parseSmartTaskInput(baseText, prefs.defaultReminderTime);
    return res.hasMatches ? res : null;
  }, [
    prefs.smartParsingEnabled,
    prefs.defaultReminderTime,
    text,
    hashtagParsed,
    activeTagNames.length,
  ]);

  const autocompleteOptions = useMemo<AutocompleteOption[]>(() => {
    if (!prefs.smartHashtagsEnabled || acQuery === null) return [];
    const q = acQuery.toLowerCase();
    const matches = tags
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .slice(0, 6)
      .map<AutocompleteOption>((tag) => ({ kind: "existing", name: tag.name, tag }));
    const exact = q.length > 0 && tags.some((t) => t.name.toLowerCase() === q);
    if (acQuery.length > 0 && !exact && /[\p{L}]/u.test(acQuery)) {
      matches.push({ kind: "create", name: acQuery });
    }
    return matches;
  }, [prefs.smartHashtagsEnabled, acQuery, tags]);

  const effectiveDueDate =
    !keepOriginal && !dismissedDue && parsed?.dueDate ? parsed.dueDate : null;
  const effectiveReminderAt =
    !keepOriginal && !dismissedReminder && parsed?.reminderAt ? parsed.reminderAt : null;
  const effectiveRecurrence =
    !keepOriginal && !dismissedRecurrence && parsed?.recurrenceRule ? parsed.recurrenceRule : null;
  const parsedPriority =
    !keepOriginal &&
    !dismissedPriority &&
    parsed?.priority !== null &&
    parsed?.priority !== undefined
      ? parsed.priority
      : null;
  const effectivePriority: TaskPriority = manualPriority ?? parsedPriority ?? "none";

  const buildDraftSnapshot = useCallback(
    (overrides?: Partial<QuickCaptureDraftSnapshot>): QuickCaptureDraftSnapshot => ({
      text,
      selectedListId,
      manualPriority,
      keepOriginal,
      dismissedDue,
      dismissedReminder,
      dismissedRecurrence,
      dismissedPriority,
      dismissedTags,
      pendingSubmissionId: pendingSubmissionIdRef.current,
      pendingRetry: pendingRetryRef.current,
      hasRestoredDraft,
      error,
      ...overrides,
    }),
    [
      text,
      selectedListId,
      manualPriority,
      keepOriginal,
      dismissedDue,
      dismissedReminder,
      dismissedRecurrence,
      dismissedPriority,
      dismissedTags,
      hasRestoredDraft,
      error,
    ],
  );

  useEffect(() => {
    if (!isTauriRuntime() || !isHydrated) return;
    const shouldKeep = text.trim().length > 0 && (prefs.quickCapturePreserveDraft || pendingRetry);
    const draft: QuickCaptureDraftSnapshot | null = shouldKeep ? buildDraftSnapshot() : null;
    void invoke("set_quick_capture_draft", { draft }).catch(() => {});
  }, [isHydrated, text, prefs.quickCapturePreserveDraft, pendingRetry, buildDraftSnapshot]);

  const resetDraft = useCallback(() => {
    setText("");
    textRef.current = "";
    setKeepOriginal(false);
    setDismissedDue(false);
    setDismissedReminder(false);
    setDismissedRecurrence(false);
    setDismissedPriority(false);
    setDismissedTags([]);
    setAcQuery(null);
    setAcIndex(0);
    acNavigatedRef.current = false;
    setManualPriority(null);
    setError(null);
    setWindowError(null);
    setHasRestoredDraft(false);
    pendingSubmissionIdRef.current = null;
    pendingRetryRef.current = false;
    setPendingRetry(false);
    if (isTauriRuntime()) {
      void invoke("set_quick_capture_draft", { draft: null }).catch(() => {});
    }
  }, []);

  const dismiss = useCallback(() => {
    if (acQuery !== null && autocompleteOptions.length > 0) {
      setAcQuery(null);
      acNavigatedRef.current = false;
      return;
    }
    if (pendingRetryRef.current) {
      // Failed-save retry must survive dismissal regardless of quickCapturePreserveDraft.
      setHasRestoredDraft(true);
      setWindowError(null);
    } else if (!hydratedRef.current || !prefsLoadedRef.current) {
      // Do not wipe a potentially unhydrated Rust draft on immediate dismissal.
      setError(null);
      setWindowError(null);
    } else if (!prefs.quickCapturePreserveDraft) {
      resetDraft();
    } else {
      if (textRef.current.trim().length > 0) {
        setHasRestoredDraft(true);
      }
      setError(null);
      setWindowError(null);
    }
    void adapter.hideQuickCapture(true).catch((err) => {
      if (mountedRef.current) {
        setWindowError(
          err instanceof Error
            ? `Could not close window: ${err.message}`
            : "Could not close window. Press Escape or close manually.",
        );
      }
    });
  }, [acQuery, autocompleteOptions.length, prefs.quickCapturePreserveDraft, resetDraft, adapter]);

  const submit = useCallback(
    async (keepOpenOverride?: boolean) => {
      if (submittingRef.current) return;
      const trimmedRaw = text.trim();
      if (!trimmedRaw) {
        setError("Enter a task title first.");
        return;
      }

      const hasActiveMetadata =
        !keepOriginal &&
        (effectiveDueDate !== null ||
          effectiveReminderAt !== null ||
          effectiveRecurrence !== null ||
          parsedPriority !== null ||
          activeTagNames.length > 0);

      const strippedCandidate =
        !keepOriginal && parsed
          ? parsed.strippedTitle
          : !keepOriginal && activeTagNames.length > 0 && hashtagParsed
            ? hashtagParsed.strippedTitle
            : trimmedRaw;

      if (hasActiveMetadata && !strippedCandidate.trim()) {
        setError("Enter a task title (not only shortcuts like !high, dates, or #tags).");
        return;
      }

      const finalTitle =
        !keepOriginal && parsed?.cleanTitle
          ? parsed.cleanTitle.trim() || trimmedRaw
          : !keepOriginal && activeTagNames.length > 0 && hashtagParsed?.cleanTitle
            ? hashtagParsed.cleanTitle.trim() || trimmedRaw
            : trimmedRaw;

      if (finalTitle.length > 280) {
        setError("Task title cannot exceed 280 characters.");
        return;
      }

      const targetList = lists.some((l) => l.id === selectedListId)
        ? selectedListId
        : resolveDestinationListId(lists, prefs);

      submittingRef.current = true;
      const requestId = pendingSubmissionIdRef.current ?? crypto.randomUUID();
      pendingSubmissionIdRef.current = requestId;
      setError(null);
      setWindowError(null);

      // Step 1: Persistence (failure preserves the entire draft & idempotency ID for safe retry).
      if (isTauriRuntime()) {
        void invoke("set_quick_capture_busy", { busy: true }).catch(() => {});
      }
      try {
        await adapter.createTask({
          id: requestId,
          listId: targetList,
          title: finalTitle,
          priority: effectivePriority,
          dueDate: effectiveDueDate,
          reminderAt: effectiveReminderAt,
          recurrenceRule: effectiveRecurrence,
          tagNames: activeTagNames.length > 0 ? activeTagNames : undefined,
        });
      } catch (err) {
        submittingRef.current = false;
        const message = err instanceof Error ? err.message : "Could not save task. Please retry.";
        pendingRetryRef.current = true;
        if (isTauriRuntime()) {
          void invoke("set_quick_capture_draft", {
            draft: buildDraftSnapshot({
              pendingSubmissionId: requestId,
              pendingRetry: true,
              error: message,
            }),
          }).catch(() => {});
        }
        if (mountedRef.current) {
          setPendingRetry(true);
          setError(message);
        }
        return;
      } finally {
        if (isTauriRuntime()) {
          void invoke("set_quick_capture_busy", { busy: false }).catch(() => {});
        }
      }

      // Task is durably persisted: clear draft and idempotency ID immediately so retries cannot duplicate.
      const shouldKeepOpen = keepOpenOverride ?? prefs.quickCaptureKeepOpen;
      resetDraft();
      submittingRef.current = false;

      // Step 2: Best-effort preference update (must not show a task-save failure).
      if (prefs.quickCaptureRememberLastList && targetList !== prefs.quickCaptureLastListId) {
        void adapter.updatePreferences({ quickCaptureLastListId: targetList }).catch(() => {
          // Non-fatal: task is already saved; preference will retry on next capture.
        });
      }

      // Step 3: Window feedback / hiding (separate error channel from persistence).
      if (shouldKeepOpen) {
        setSavedFeedback(true);
        if (savedFeedbackTimerRef.current !== null) {
          window.clearTimeout(savedFeedbackTimerRef.current);
        }
        savedFeedbackTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setSavedFeedback(false);
        }, 900);
        focusInput();
      } else {
        try {
          await adapter.hideQuickCapture(true);
        } catch (err) {
          if (mountedRef.current) {
            setSavedFeedback(true);
            setWindowError(
              err instanceof Error
                ? `Task saved, but window could not hide: ${err.message}`
                : "Task saved, but window could not hide.",
            );
          }
        }
      }
    },
    [
      text,
      keepOriginal,
      parsed,
      activeTagNames,
      hashtagParsed,
      lists,
      selectedListId,
      prefs,
      adapter,
      effectivePriority,
      parsedPriority,
      effectiveDueDate,
      effectiveReminderAt,
      effectiveRecurrence,
      buildDraftSnapshot,
      resetDraft,
      focusInput,
    ],
  );

  const insertAutocompleteOption = (option: AutocompleteOption) => {
    const input = inputRef.current;
    const caret = input?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    const replaced = before.replace(/#[\p{L}\p{N}_-]*$/u, `#${option.name} `);
    const next = `${replaced}${after}`;
    setText(next);
    setAcQuery(null);
    setAcIndex(0);
    acNavigatedRef.current = false;
    pendingSubmissionIdRef.current = null;
    pendingRetryRef.current = false;
    setPendingRetry(false);
    userEditedBeforeHydrationRef.current = true;
    window.requestAnimationFrame(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(replaced.length, replaced.length);
      }
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
      event.preventDefault();
      listSelectRef.current?.focus();
      return;
    }

    if (autocompleteOptions.length > 0 && acQuery !== null) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setAcIndex((prev) => (prev + 1) % autocompleteOptions.length);
        acNavigatedRef.current = true;
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setAcIndex((prev) => (prev - 1 + autocompleteOptions.length) % autocompleteOptions.length);
        acNavigatedRef.current = true;
        return;
      }
      if (event.key === "Tab") {
        const picked = autocompleteOptions[acIndex];
        if (picked) {
          event.preventDefault();
          insertAutocompleteOption(picked);
          return;
        }
      }
      if (event.key === "Enter" && acNavigatedRef.current && !event.shiftKey) {
        const picked = autocompleteOptions[acIndex];
        if (picked) {
          event.preventDefault();
          insertAutocompleteOption(picked);
          return;
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setAcQuery(null);
        acNavigatedRef.current = false;
        return;
      }
    }

    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      setAcQuery(null);
      acNavigatedRef.current = false;
      void submit(event.shiftKey ? true : undefined);
    }
  };

  const hasMetadata =
    Boolean(effectiveDueDate) ||
    Boolean(effectiveReminderAt) ||
    Boolean(effectiveRecurrence) ||
    parsedPriority !== null ||
    activeTagNames.length > 0;

  return (
    <div
      className="flex min-h-screen w-full items-start justify-center overflow-hidden bg-transparent p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Quick capture task"
    >
      <div
        ref={cardRef}
        data-tauri-drag-region
        className="dewdrop-panel-enter relative w-full max-w-[600px] rounded-[var(--radius-quick-capture)] border border-[var(--border-strong)] bg-[rgb(var(--surface-canvas-rgb))] p-4 pt-5 [corner-shape:superellipse(1.3)]"
      >
        <div
          data-tauri-drag-region
          title="Drag to move"
          className="absolute inset-x-5 top-0 flex h-5 cursor-grab items-center justify-center active:cursor-grabbing"
        >
          <span className="pointer-events-none h-1 w-9 rounded-full bg-[var(--text-muted)] opacity-35" />
        </div>
        <div className="flex items-center gap-3">
          <span
            data-tauri-drag-region
            title="Move Quick Capture"
            className="shrink-0 cursor-grab active:cursor-grabbing"
          >
            <BrandMark size={20} variant="flat" className="pointer-events-none" />
          </span>
          <input
            ref={inputRef}
            id="quick-capture-input"
            type="text"
            value={text}
            onChange={(e) => {
              const next = e.target.value;
              const prevParsedPrio = parsedPriority;
              const nextParsedPrio = prefs.smartParsingEnabled
                ? parsePriorityShortcut(next).priority
                : null;
              if (nextParsedPrio !== null && nextParsedPrio !== prevParsedPrio) {
                setManualPriority(null);
                setDismissedPriority(false);
              } else if (nextParsedPrio === null && prevParsedPrio !== null) {
                setDismissedPriority(false);
              }
              setText(next);
              textRef.current = next;
              userEditedBeforeHydrationRef.current = true;
              setError(null);
              setKeepOriginal(false);
              setDismissedDue(false);
              setDismissedReminder(false);
              setDismissedRecurrence(false);
              pendingSubmissionIdRef.current = null;
              pendingRetryRef.current = false;
              setPendingRetry(false);
              if (!hydratedRef.current) {
                hydratedRef.current = true;
                setIsHydrated(true);
              }
              const q = getActiveHashtagQuery(next, e.target.selectionStart ?? next.length);
              setAcQuery(q);
              setAcIndex(0);
              acNavigatedRef.current = false;
            }}
            onKeyDown={handleKeyDown}
            placeholder="Add a task… (e.g. Call Alex tomorrow !high #work)"
            aria-label="Task title"
            autoComplete="off"
            className="dewdrop-focus min-w-0 flex-1 rounded bg-transparent py-1 text-[17.5px] font-medium text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)]"
          />
          {hasRestoredDraft && text.trim().length > 0 && (
            <button
              type="button"
              onClick={() => {
                resetDraft();
                focusInput();
              }}
              className="dewdrop-focus shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close Quick Capture"
            className="dewdrop-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Inline autocomplete list flows cleanly below input without overlapping chips/footer */}
        {acQuery !== null && autocompleteOptions.length > 0 && (
          <div className="mt-1.5 mb-1 pr-9 pl-8">
            <TagAutocomplete
              options={autocompleteOptions}
              highlightedIndex={acIndex}
              onSelect={insertAutocompleteOption}
            />
          </div>
        )}

        {/* Metadata chips */}
        {hasMetadata && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-8">
            {effectiveDueDate && (
              <button
                type="button"
                onClick={() => setDismissedDue(true)}
                aria-label="Remove detected due date"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
              >
                <Calendar className="h-3 w-3" aria-hidden="true" />
                {formatDueDateLabel(effectiveDueDate).label}
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}
            {effectiveReminderAt && (
              <button
                type="button"
                onClick={() => setDismissedReminder(true)}
                aria-label="Remove detected reminder"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
              >
                <Bell className="h-3 w-3" aria-hidden="true" />
                {formatReminderLabel(effectiveReminderAt)}
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}
            {effectiveRecurrence && (
              <button
                type="button"
                onClick={() => setDismissedRecurrence(true)}
                aria-label="Remove detected recurrence"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
              >
                <Repeat className="h-3 w-3" aria-hidden="true" />
                {formatRecurrenceLabel(effectiveRecurrence)}
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}
            {parsedPriority !== null && (
              <button
                type="button"
                onClick={() => setDismissedPriority(true)}
                aria-label="Remove detected priority"
                style={{
                  color:
                    effectivePriority === "none"
                      ? "var(--text-secondary)"
                      : PRIORITY_DISPLAY_META[effectivePriority].colorVar,
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[11px] font-medium hover:opacity-80"
              >
                <Flag className="h-3 w-3" aria-hidden="true" />
                {PRIORITY_DISPLAY_META[effectivePriority].label}
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}
            {activeTagNames.map((name) => {
              const isExisting = tags.some((t) => t.name.toLowerCase() === name.toLowerCase());
              return (
                <button
                  key={name.toLowerCase()}
                  type="button"
                  onClick={() => setDismissedTags((prev) => [...prev, name])}
                  aria-label={`Remove tag ${name}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80"
                >
                  <span className="inline-flex items-center gap-0.5">
                    <Hash className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{name}</span>
                  </span>
                  {!isExisting && (
                    <span className="text-[10px] text-[var(--text-muted)]">(new)</span>
                  )}
                  <X className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setKeepOriginal(true);
                setError(null);
                focusInput();
              }}
              className="rounded px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
            >
              Keep literal text
            </button>
          </div>
        )}

        {/* Validation / persistence error */}
        {error && (
          <p role="alert" className="mt-2 pl-8 text-[11.5px] font-medium text-[var(--danger-text)]">
            {error}
          </p>
        )}

        {/* Non-blocking window error (kept separate from task-save failures) */}
        {windowError && (
          <p
            role="status"
            className="mt-2 pl-8 text-[11.5px] font-medium text-[var(--text-secondary)]"
          >
            {windowError}
          </p>
        )}

        {/* Bottom row: destination list + priority + hints + Save */}
        <div
          data-tauri-drag-region
          className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5"
        >
          <div className="flex items-center gap-2">
            <select
              ref={listSelectRef}
              aria-label="Destination list"
              value={selectedListId}
              onChange={(e) => setSelectedListId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  focusInput();
                }
              }}
              className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)]"
            >
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              <Flag
                className="h-3 w-3"
                aria-hidden="true"
                style={{
                  color:
                    effectivePriority === "none"
                      ? "var(--text-muted)"
                      : PRIORITY_DISPLAY_META[effectivePriority].colorVar,
                }}
              />
              <select
                aria-label="Task priority"
                value={effectivePriority}
                onChange={(e) => setManualPriority(e.target.value as TaskPriority)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    focusInput();
                  }
                }}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-1.5 py-1 text-[11.5px] text-[var(--text-primary)]"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              title="!1 High · !2 Medium · !3 Low · !0 None · #tag · Tomorrow"
              className="hidden text-[10.5px] text-[var(--text-muted)] sm:inline"
            >
              Enter save · Shift+Enter add more · Tab accept · Esc close
            </span>
            <button
              type="button"
              onClick={() => void submit()}
              aria-label="Save task"
              className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              {savedFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </>
              ) : (
                <>
                  <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Save
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default QuickCaptureApp;
