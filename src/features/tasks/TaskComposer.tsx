import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Bell, Calendar, Plus, Repeat, X } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import {
  formatDueDateLabel,
  formatRecurrenceLabel,
  formatReminderLabel,
  getQuickDueDate,
} from "@/utils/dates";
import { parseSmartTaskInput } from "@/utils/smartParse";

export function TaskComposer() {
  const [title, setTitle] = useState("");
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [dismissedDue, setDismissedDue] = useState(false);
  const [dismissedReminder, setDismissedReminder] = useState(false);
  const [dismissedRecurrence, setDismissedRecurrence] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const addTask = useAppStore((state) => state.addTask);
  const smartParsingEnabled = useAppStore((state) => state.preferences.smartParsingEnabled);
  const defaultReminderTime = useAppStore((state) => state.preferences.defaultReminderTime);
  const activeSmartView = useAppStore((state) => state.activeSmartView);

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

  const parsed = useMemo(() => {
    if (!smartParsingEnabled || !title.trim()) {
      return null;
    }
    const result = parseSmartTaskInput(title, defaultReminderTime);
    return result.hasMatches ? result : null;
  }, [smartParsingEnabled, title, defaultReminderTime]);

  const effectiveDueDate =
    !keepOriginal && !dismissedDue && parsed?.dueDate
      ? parsed.dueDate
      : activeSmartView === "smart:today"
        ? getQuickDueDate("today")
        : activeSmartView === "smart:upcoming"
          ? getQuickDueDate("tomorrow")
          : null;

  const effectiveReminderAt =
    !keepOriginal && !dismissedReminder ? (parsed?.reminderAt ?? null) : null;
  const effectiveRecurrence =
    !keepOriginal && !dismissedRecurrence ? (parsed?.recurrenceRule ?? null) : null;

  const resetPreviewFlags = () => {
    setKeepOriginal(false);
    setDismissedDue(false);
    setDismissedReminder(false);
    setDismissedRecurrence(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const useClean =
      parsed &&
      !keepOriginal &&
      (effectiveDueDate !== null || effectiveReminderAt !== null || effectiveRecurrence !== null);
    const submitTitle = useClean ? parsed.cleanTitle : title;
    const created = await addTask(submitTitle, {
      dueDate: effectiveDueDate,
      reminderAt: effectiveReminderAt,
      recurrenceRule: effectiveRecurrence,
    });
    if (created) {
      setTitle("");
      resetPreviewFlags();
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setTitle("");
      resetPreviewFlags();
      inputRef.current?.blur();
    }
  };

  const showPreview =
    parsed !== null &&
    !keepOriginal &&
    ((!dismissedDue && parsed.dueDate !== null) ||
      (!dismissedReminder && parsed.reminderAt !== null) ||
      (!dismissedRecurrence && parsed.recurrenceRule !== null));

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="px-4 pb-2.5">
      <label htmlFor="new-task-input" className="sr-only">
        Add a new task
      </label>
      <div className="dewdrop-surface flex items-center gap-2 px-3 py-[var(--composer-py)] transition-colors duration-[var(--motion-hover)] focus-within:border-[var(--accent-primary)]">
        <Plus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id="new-task-input"
          ref={inputRef}
          type="text"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (!event.target.value.trim()) {
              resetPreviewFlags();
            }
          }}
          onKeyDown={handleKeyDown}
          maxLength={280}
          placeholder="Add a task..."
          className="w-full bg-transparent text-[length:var(--font-size-task)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
      </div>

      {showPreview && parsed && (
        <div
          aria-label="Detected schedule metadata"
          className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1"
        >
          {!dismissedDue && parsed.dueDate && (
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

          {!dismissedReminder && parsed.reminderAt && (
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

          {!dismissedRecurrence && parsed.recurrenceRule && (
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

          <button
            type="button"
            onClick={() => setKeepOriginal(true)}
            className="text-[10.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-secondary)] hover:underline"
          >
            Keep text
          </button>
        </div>
      )}
    </form>
  );
}
