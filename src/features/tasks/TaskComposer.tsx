import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Bell, Calendar, Flag, Hash, Plus, Repeat, X } from "lucide-react";
import { TagAutocomplete, type AutocompleteOption } from "@/features/tags/TagAutocomplete";
import { appStore, useAppStore } from "@/stores/useAppStore";
import { formatDueDateLabel, formatRecurrenceLabel, formatReminderLabel } from "@/utils/dates";
import { resolveTaskCreationDefaults } from "@/utils/taskCreation";
import { getActiveHashtagQuery, parseHashtags } from "@/utils/hashtagParse";
import { PRIORITY_DISPLAY_META } from "@/utils/priorityParse";
import { parseSmartTaskInput } from "@/utils/smartParse";

export function TaskComposer() {
  const [title, setTitle] = useState("");
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [dismissedDue, setDismissedDue] = useState(false);
  const [dismissedReminder, setDismissedReminder] = useState(false);
  const [dismissedRecurrence, setDismissedRecurrence] = useState(false);
  const [dismissedPriority, setDismissedPriority] = useState(false);
  const [dismissedTags, setDismissedTags] = useState<string[]>([]);
  const [acQuery, setAcQuery] = useState<string | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const acNavigatedRef = useRef(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const addTask = useAppStore((state) => state.addTask);
  const tags = useAppStore((state) => state.tags);
  const smartParsingEnabled = useAppStore((state) => state.preferences.smartParsingEnabled);
  const smartHashtagsEnabled = useAppStore((state) => state.preferences.smartHashtagsEnabled);
  const defaultReminderTime = useAppStore((state) => state.preferences.defaultReminderTime);
  const activeSmartView = useAppStore((state) => state.activeSmartView);

  useEffect(() => {
    const hasDraft = title.trim().length > 0;
    appStore.getState().setDirtySource("composer", hasDraft);
    return () => {
      appStore.getState().setDirtySource("composer", false);
    };
  }, [title]);

  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const hashtagParsed = useMemo(() => {
    if (!smartHashtagsEnabled || !title.trim()) {
      return null;
    }
    const res = parseHashtags(title);
    return res.tags.length > 0 ? res : null;
  }, [smartHashtagsEnabled, title]);

  const activeTagNames = useMemo(() => {
    if (!hashtagParsed || keepOriginal) return [];
    const dismissed = new Set(dismissedTags.map((t) => t.toLowerCase()));
    return hashtagParsed.tags.filter((t) => !dismissed.has(t.toLowerCase()));
  }, [hashtagParsed, keepOriginal, dismissedTags]);

  const parsed = useMemo(() => {
    const baseText = activeTagNames.length > 0 && hashtagParsed ? hashtagParsed.cleanTitle : title;
    if (!smartParsingEnabled || !baseText.trim()) {
      return null;
    }
    const result = parseSmartTaskInput(baseText, defaultReminderTime);
    return result.hasMatches ? result : null;
  }, [smartParsingEnabled, title, hashtagParsed, activeTagNames.length, defaultReminderTime]);

  const autocompleteOptions = useMemo<AutocompleteOption[]>(() => {
    if (!smartHashtagsEnabled || acQuery === null) return [];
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
  }, [smartHashtagsEnabled, acQuery, tags]);

  const lists = useAppStore((state) => state.lists);
  const effectiveDueDate =
    !keepOriginal && !dismissedDue && parsed?.dueDate
      ? parsed.dueDate
      : resolveTaskCreationDefaults({
          lists,
          selectedListId: null,
          activeSmartView,
        }).dueDate;

  const effectiveReminderAt =
    !keepOriginal && !dismissedReminder ? (parsed?.reminderAt ?? null) : null;
  const effectiveRecurrence =
    !keepOriginal && !dismissedRecurrence ? (parsed?.recurrenceRule ?? null) : null;
  const parsedPriority =
    !keepOriginal &&
    !dismissedPriority &&
    parsed?.priority !== null &&
    parsed?.priority !== undefined
      ? parsed.priority
      : null;

  const resetPreviewFlags = () => {
    setKeepOriginal(false);
    setDismissedDue(false);
    setDismissedReminder(false);
    setDismissedRecurrence(false);
    setDismissedPriority(false);
    setDismissedTags([]);
    setAcQuery(null);
    setAcIndex(0);
    acNavigatedRef.current = false;
    setValidationError(null);
  };

  const applyAutocomplete = (option: AutocompleteOption) => {
    const input = inputRef.current;
    const cursor = input?.selectionStart ?? title.length;
    const before = title.slice(0, cursor);
    const after = title.slice(cursor);
    const replacedBefore = before.replace(/(^|\s)#[\p{L}\p{N}_-]*$/u, `$1#${option.name} `);
    const nextTitle = `${replacedBefore}${after}`;
    setTitle(nextTitle);
    setAcQuery(null);
    setAcIndex(0);
    acNavigatedRef.current = false;
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(replacedBefore.length, replacedBefore.length);
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedRaw = title.trim();
    if (!trimmedRaw) return;

    const hasActiveMetadata =
      !keepOriginal &&
      ((parsed?.dueDate !== null && !dismissedDue) ||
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
      setValidationError("Enter a task title (not only shortcuts like !high, dates, or #tags).");
      return;
    }

    const useSmartClean =
      parsed &&
      !keepOriginal &&
      ((!dismissedDue && parsed.dueDate !== null) ||
        effectiveReminderAt !== null ||
        effectiveRecurrence !== null ||
        parsedPriority !== null);
    const submitTitle = useSmartClean
      ? parsed.cleanTitle
      : activeTagNames.length > 0 && hashtagParsed && !keepOriginal
        ? hashtagParsed.cleanTitle
        : title;
    const created = await addTask(submitTitle, {
      priority: parsedPriority ?? undefined,
      dueDate: effectiveDueDate,
      reminderAt: effectiveReminderAt,
      recurrenceRule: effectiveRecurrence,
      tagNames: activeTagNames,
    });
    if (created) {
      setTitle("");
      resetPreviewFlags();
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (autocompleteOptions.length > 0) {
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
          applyAutocomplete(picked);
          return;
        }
      }
      if (event.key === "Enter" && acNavigatedRef.current) {
        const picked = autocompleteOptions[acIndex];
        if (picked) {
          event.preventDefault();
          applyAutocomplete(picked);
          return;
        }
      }
      if (event.key === "Enter") {
        setAcQuery(null);
        acNavigatedRef.current = false;
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setAcQuery(null);
        acNavigatedRef.current = false;
        return;
      }
    }
    if (event.key === "Escape") {
      setTitle("");
      resetPreviewFlags();
      inputRef.current?.blur();
    }
  };

  const showPreview =
    !keepOriginal &&
    ((parsed !== null &&
      ((!dismissedDue && parsed.dueDate !== null) ||
        (!dismissedReminder && parsed.reminderAt !== null) ||
        (!dismissedRecurrence && parsed.recurrenceRule !== null) ||
        parsedPriority !== null)) ||
      activeTagNames.length > 0);

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="relative px-4 pb-2.5">
      <label htmlFor="new-task-input" className="sr-only">
        Add a new task
      </label>
      <div className="dewdrop-surface flex items-center gap-2 px-3 py-[var(--composer-py)] transition-colors duration-[var(--motion-hover)] focus-within:border-[var(--accent-primary)]">
        <Plus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id="new-task-input"
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={autocompleteOptions.length > 0}
          aria-autocomplete="list"
          value={title}
          onChange={(event) => {
            const val = event.target.value;
            setTitle(val);
            setValidationError(null);
            if (!val.trim()) {
              resetPreviewFlags();
              return;
            }
            const nextQuery = getActiveHashtagQuery(val, event.target.selectionStart ?? val.length);
            setAcQuery(nextQuery);
            setAcIndex(0);
            acNavigatedRef.current = false;
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setAcQuery(null)}
          maxLength={280}
          aria-label="New task title"
          placeholder="Add a task..."
          className="dewdrop-focus w-full rounded bg-transparent text-[length:var(--font-size-task)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      {autocompleteOptions.length > 0 && (
        <div className="relative px-0">
          <TagAutocomplete
            options={autocompleteOptions}
            highlightedIndex={acIndex}
            onSelect={applyAutocomplete}
          />
        </div>
      )}

      {showPreview && (
        <div
          aria-label="Detected task metadata"
          className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1"
        >
          {parsed && !dismissedDue && parsed.dueDate && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-primary)]">
              <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
              {formatDueDateLabel(parsed.dueDate).label}
              <button
                type="button"
                aria-label="Remove detected due date"
                onClick={() => setDismissedDue(true)}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          )}

          {parsed && !dismissedReminder && parsed.reminderAt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-primary)]">
              <Bell className="h-2.5 w-2.5" aria-hidden="true" />
              {formatReminderLabel(parsed.reminderAt)}
              <button
                type="button"
                aria-label="Remove detected reminder"
                onClick={() => setDismissedReminder(true)}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          )}

          {parsed && !dismissedRecurrence && parsed.recurrenceRule && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-primary)]">
              <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
              {formatRecurrenceLabel(parsed.recurrenceRule)}
              <button
                type="button"
                aria-label="Remove detected repeat"
                onClick={() => setDismissedRecurrence(true)}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          )}

          {parsedPriority !== null && (
            <span
              style={{
                color:
                  parsedPriority === "none"
                    ? "var(--text-secondary)"
                    : PRIORITY_DISPLAY_META[parsedPriority].colorVar,
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[10.5px] font-medium"
            >
              <Flag className="h-2.5 w-2.5" aria-hidden="true" />
              {PRIORITY_DISPLAY_META[parsedPriority].label}
              <button
                type="button"
                aria-label="Remove detected priority"
                onClick={() => setDismissedPriority(true)}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          )}

          {activeTagNames.map((tagName) => (
            <span
              key={tagName}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-primary)]"
            >
              <Hash className="h-2.5 w-2.5" aria-hidden="true" />
              {tagName}
              <button
                type="button"
                aria-label={`Remove detected tag ${tagName}`}
                onClick={() => setDismissedTags((prev) => [...prev, tagName])}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          ))}

          <button
            type="button"
            onClick={() => {
              setKeepOriginal(true);
              setValidationError(null);
              inputRef.current?.focus();
            }}
            className="text-[10.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-secondary)] hover:underline"
          >
            Keep text
          </button>
        </div>
      )}

      {validationError && (
        <p role="alert" className="mt-1 px-1 text-[11px] font-medium text-[var(--danger-text)]">
          {validationError}
        </p>
      )}
    </form>
  );
}
