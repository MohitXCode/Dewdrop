import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Calendar,
  ChevronRight,
  Clock,
  Copy,
  FolderInput,
  Hash,
  ListPlus,
  Paperclip,
  Pencil,
  Repeat,
  Timer,
  Trash2,
} from "lucide-react";
import { TagPicker } from "@/features/tags/TagPicker";
import { useAppStore } from "@/stores/useAppStore";
import type { RecurrenceKind, RecurrenceRule, Task, TaskPriority } from "@/types/task";
import {
  formatRecurrenceLabel,
  formatReminderLabel,
  fromLocalDateTimeInputValue,
  getQuickDueDate,
  getQuickReminderTimestamp,
  toLocalDateTimeInputValue,
} from "@/utils/dates";

interface TaskContextMenuProps {
  task: Task;
  anchorX: number;
  anchorY: number;
  onEdit: () => void;
  onClose: () => void;
}

type MenuSection = "main" | "reminder" | "recurrence" | "tags";

const PRIORITY_OPTIONS: { value: TaskPriority; label: string; colorVar?: string }[] = [
  { value: "none", label: "None" },
  { value: "low", label: "Low", colorVar: "var(--priority-low)" },
  { value: "medium", label: "Med", colorVar: "var(--priority-medium)" },
  { value: "high", label: "High", colorVar: "var(--priority-high)" },
];

const WEEKDAY_BUTTONS: { iso: number; short: string; label: string }[] = [
  { iso: 1, short: "M", label: "Monday" },
  { iso: 2, short: "T", label: "Tuesday" },
  { iso: 3, short: "W", label: "Wednesday" },
  { iso: 4, short: "T", label: "Thursday" },
  { iso: 5, short: "F", label: "Friday" },
  { iso: 6, short: "S", label: "Saturday" },
  { iso: 7, short: "S", label: "Sunday" },
];

export function TaskContextMenu({ task, anchorX, anchorY, onEdit, onClose }: TaskContextMenuProps) {
  const lists = useAppStore((state) => state.lists);
  const defaultReminderTime = useAppStore((state) => state.preferences.defaultReminderTime);
  const setTaskPriority = useAppStore((state) => state.setTaskPriority);
  const setTaskDueDate = useAppStore((state) => state.setTaskDueDate);
  const setTaskReminder = useAppStore((state) => state.setTaskReminder);
  const setTaskRecurrence = useAppStore((state) => state.setTaskRecurrence);
  const duplicateTask = useAppStore((state) => state.duplicateTask);
  const moveTaskToList = useAppStore((state) => state.moveTaskToList);
  const startAddingSubtask = useAppStore((state) => state.startAddingSubtask);
  const startFocus = useAppStore((state) => state.startFocus);
  const startStopwatch = useAppStore((state) => state.startStopwatch);
  const openTimeHistory = useAppStore((state) => state.openTimeHistory);
  const openAttachments = useAppStore((state) => state.openAttachments);
  const removeTask = useAppStore((state) => state.removeTask);
  const removeFutureOccurrences = useAppStore((state) => state.removeFutureOccurrences);

  const menuRef = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<MenuSection>("main");
  const [position, setPosition] = useState({ left: anchorX, top: anchorY });
  const [canScrollMore, setCanScrollMore] = useState(false);

  const [recKind, setRecKind] = useState<RecurrenceKind>(task.recurrenceRule?.kind ?? "daily");
  const [recInterval, setRecInterval] = useState<number>(task.recurrenceRule?.interval ?? 1);
  const [recWeekdays, setRecWeekdays] = useState<number[]>(task.recurrenceRule?.weekdays ?? []);
  const [recEndDate, setRecEndDate] = useState<string>(task.recurrenceRule?.endDate ?? "");
  const [recMaxOccurrences, setRecMaxOccurrences] = useState<string>(
    task.recurrenceRule?.maxOccurrences ? String(task.recurrenceRule.maxOccurrences) : "",
  );

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const fitsBelow = anchorY + rect.height + 8 <= window.innerHeight;
    const fitsAbove = anchorY - rect.height - 8 >= 8;
    const preferredTop = !fitsBelow && fitsAbove ? anchorY - rect.height - 4 : anchorY;
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    setPosition({
      left: Math.min(Math.max(8, anchorX), maxLeft),
      top: Math.min(Math.max(8, preferredTop), maxTop),
    });
    setCanScrollMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, [anchorX, anchorY, section]);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (section !== "main") {
          setSection("main");
        } else {
          onClose();
        }
        return;
      }
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && menuRef.current) {
        const focusables = Array.from(
          menuRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input"),
        );
        if (focusables.length === 0) return;
        const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex =
          currentIndex === -1 ? 0 : (currentIndex + delta + focusables.length) % focusables.length;
        event.preventDefault();
        const nextEl = focusables[nextIndex];
        nextEl?.focus();
        nextEl?.scrollIntoView({ block: "nearest" });
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, section]);

  const otherLists = lists.filter((l) => l.id !== task.listId);

  const applyRecurrence = (rule: RecurrenceRule | null) => {
    void setTaskRecurrence(task.id, rule);
    onClose();
  };

  const toggleWeekday = (iso: number) => {
    setRecWeekdays((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort((a, b) => a - b),
    );
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${task.title}`}
      onScroll={(event) => {
        const el = event.currentTarget;
        setCanScrollMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
      }}
      style={{ left: position.left, top: position.top }}
      className="dewdrop-panel-enter dewdrop-scroll fixed z-40 max-h-[calc(100vh-16px)] w-56 max-w-[calc(100vw-16px)] scroll-py-2 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-1.5 text-xs text-[var(--text-toast)] shadow-xl backdrop-blur-md"
    >
      {section === "reminder" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
            <button
              type="button"
              autoFocus
              onClick={() => setSection("main")}
              className="dewdrop-focus inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] hover:bg-white/10"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Reminder
            </button>
            {task.reminderAt !== null && (
              <button
                type="button"
                onClick={() => {
                  void setTaskReminder(task.id, null);
                  onClose();
                }}
                className="text-[10.5px] text-red-300 hover:underline"
              >
                Remove
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ["laterToday", "Later today"],
                ["in15m", "In 15 min"],
                ["in30m", "In 30 min"],
                ["in1h", "In 1 hour"],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  void setTaskReminder(
                    task.id,
                    getQuickReminderTimestamp(preset, defaultReminderTime),
                  );
                  onClose();
                }}
                className="dewdrop-focus rounded bg-white/5 px-1.5 py-1 text-left text-[11px] hover:bg-white/12"
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              void setTaskReminder(
                task.id,
                getQuickReminderTimestamp("tomorrowMorning", defaultReminderTime),
              );
              onClose();
            }}
            className="dewdrop-focus w-full rounded bg-white/5 px-2 py-1 text-left text-[11px] hover:bg-white/12"
          >
            Tomorrow morning ({defaultReminderTime})
          </button>

          <div>
            <label className="mb-1 block px-0.5 text-[10px] uppercase tracking-wider opacity-60">
              Custom date & time
            </label>
            <input
              aria-label="Custom reminder date and time"
              type="datetime-local"
              value={task.reminderAt ? toLocalDateTimeInputValue(task.reminderAt) : ""}
              onChange={(event) => {
                const ts = fromLocalDateTimeInputValue(event.target.value);
                void setTaskReminder(task.id, ts);
                if (ts !== null) {
                  onClose();
                }
              }}
              className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            />
          </div>
        </div>
      )}

      {section === "recurrence" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
            <button
              type="button"
              autoFocus
              onClick={() => setSection("main")}
              className="dewdrop-focus inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] hover:bg-white/10"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Repeat
            </button>
            {task.recurrenceRule && (
              <button
                type="button"
                onClick={() => applyRecurrence(null)}
                className="text-[10.5px] text-red-300 hover:underline"
              >
                Does not repeat
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ["daily", "Daily"],
                ["weekdays", "Weekdays"],
                ["weekly", "Weekly"],
                ["monthly", "Monthly"],
                ["yearly", "Yearly"],
                ["custom", "Custom"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                aria-pressed={recKind === kind}
                onClick={() => setRecKind(kind)}
                className={`dewdrop-focus rounded px-1.5 py-1 text-left text-[11px] ${
                  recKind === kind ? "bg-white/20 font-semibold" : "bg-white/5 hover:bg-white/12"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {recKind !== "weekdays" && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] opacity-80">Every</span>
              <input
                aria-label="Recurrence interval"
                type="number"
                min={1}
                max={365}
                value={recInterval}
                onChange={(event) =>
                  setRecInterval(Math.max(1, Math.min(365, Number(event.target.value) || 1)))
                }
                className="dewdrop-focus w-14 rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-center text-[11px] text-[var(--text-primary)]"
              />
              <span className="text-[11px] opacity-80">
                {recKind === "weekly"
                  ? "wk(s)"
                  : recKind === "monthly"
                    ? "mo(s)"
                    : recKind === "yearly"
                      ? "yr(s)"
                      : "day(s)"}
              </span>
            </div>
          )}

          {(recKind === "weekly" || recKind === "custom") && (
            <div>
              <span className="mb-1 block text-[10px] uppercase tracking-wider opacity-60">
                On weekdays
              </span>
              <div className="grid grid-cols-7 gap-0.5">
                {WEEKDAY_BUTTONS.map((day) => {
                  const selected = recWeekdays.includes(day.iso);
                  return (
                    <button
                      key={day.iso}
                      type="button"
                      aria-label={day.label}
                      aria-pressed={selected}
                      onClick={() => toggleWeekday(day.iso)}
                      className={`dewdrop-focus rounded py-1 text-[10px] font-medium ${
                        selected
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-row)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <div>
              <label className="mb-0.5 block text-[10px] opacity-60">End date</label>
              <input
                aria-label="Recurrence end date"
                type="date"
                value={recEndDate}
                onChange={(event) => setRecEndDate(event.target.value)}
                className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] opacity-60">Max repeats</label>
              <input
                aria-label="Max occurrences"
                type="number"
                min={1}
                placeholder="∞"
                value={recMaxOccurrences}
                onChange={(event) => setRecMaxOccurrences(event.target.value)}
                className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-primary)]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const maxParsed = Number(recMaxOccurrences);
              applyRecurrence({
                kind: recKind,
                interval: recKind === "weekdays" ? 1 : recInterval,
                weekdays: recKind === "weekly" || recKind === "custom" ? recWeekdays : [],
                endDate: recEndDate.trim() ? recEndDate.trim() : null,
                maxOccurrences:
                  recMaxOccurrences.trim() && Number.isFinite(maxParsed) && maxParsed >= 1
                    ? Math.floor(maxParsed)
                    : null,
                completedCount: task.recurrenceRule?.completedCount ?? 0,
              });
            }}
            className="dewdrop-focus w-full rounded bg-white/20 py-1 text-center text-[11px] font-semibold hover:bg-white/30"
          >
            Apply repeat
          </button>
        </div>
      )}

      {section === "tags" && (
        <div className="space-y-1.5 p-1">
          <div className="flex items-center gap-1.5 pb-0.5">
            <button
              type="button"
              onClick={() => setSection("main")}
              aria-label="Back to task actions"
              className="dewdrop-focus rounded p-0.5 hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="text-[11.5px] font-semibold">Manage tags</span>
          </div>
          <TagPicker taskId={task.id} onClose={onClose} />
        </div>
      )}

      {section === "main" && (
        <>
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              onEdit();
              onClose();
            }}
            className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
          >
            <Pencil className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
            Edit task
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void startAddingSubtask(task.id);
              onClose();
            }}
            className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
          >
            <ListPlus className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
            Add subtask
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => setSection("tags")}
            className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <Hash className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
              Manage tags
            </span>
            <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              openAttachments(task.id);
              onClose();
            }}
            className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
          >
            <Paperclip className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
            Links &amp; Files
          </button>

          {/* Priority */}
          <div className="mt-1.5 border-t border-white/10 pt-1.5">
            <span className="mb-1 block px-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
              Priority
            </span>
            <div className="grid grid-cols-4 gap-1">
              {PRIORITY_OPTIONS.map((opt) => {
                const active = task.priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      void setTaskPriority(task.id, opt.value);
                      onClose();
                    }}
                    className={`dewdrop-focus flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] transition-colors ${
                      active ? "bg-white/20 font-semibold" : "bg-white/5 hover:bg-white/12"
                    }`}
                  >
                    {opt.colorVar && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: opt.colorVar }}
                        className="h-1.5 w-1.5 rounded-full"
                      />
                    )}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Due Date */}
          <div className="mt-1.5 border-t border-white/10 pt-1.5">
            <div className="mb-1 flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
                <Calendar className="h-3 w-3" aria-hidden="true" />
                Due date
              </span>
              {task.dueDate && (
                <button
                  type="button"
                  onClick={() => {
                    void setTaskDueDate(task.id, null);
                    onClose();
                  }}
                  className="text-[10.5px] text-red-300 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ["today", "Today"],
                  ["tomorrow", "Tomorrow"],
                  ["weekend", "This weekend"],
                  ["nextWeek", "Next week"],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    void setTaskDueDate(task.id, getQuickDueDate(preset));
                    onClose();
                  }}
                  className="dewdrop-focus rounded bg-white/5 px-1.5 py-1 text-left text-[11px] hover:bg-white/12"
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              aria-label="Custom due date"
              type="date"
              value={task.dueDate ?? ""}
              onChange={(event) => {
                const val = event.target.value;
                void setTaskDueDate(task.id, val || null);
                onClose();
              }}
              className="dewdrop-focus mt-1.5 w-full rounded bg-white/10 px-2 py-1 text-[11px] text-white outline-none"
            />
          </div>

          {/* Reminder & Repeat triggers */}
          <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void startFocus({
                  taskId: task.id,
                  taskTitle: task.title,
                  sessionType: "focus",
                });
                onClose();
              }}
              className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <Timer className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              <span>Start Focus</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void startStopwatch(task.id, task.title);
                onClose();
              }}
              className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              <span>Track Time</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void openTimeHistory(task.id);
                onClose();
              }}
              className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <Clock className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
              <span>Time &amp; Estimate</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => setSection("reminder")}
              className="dewdrop-focus flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <span className="inline-flex min-w-0 items-center gap-2 truncate">
                <Bell className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span className="truncate">
                  {task.reminderAt ? formatReminderLabel(task.reminderAt) : "Set reminder"}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => setSection("recurrence")}
              className="dewdrop-focus flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <span className="inline-flex min-w-0 items-center gap-2 truncate">
                <Repeat className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span className="truncate">
                  {task.recurrenceRule ? formatRecurrenceLabel(task.recurrenceRule) : "Repeat"}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
            </button>
          </div>

          {/* Move to list */}
          {otherLists.length > 0 && (
            <div className="mt-1.5 border-t border-white/10 pt-1.5">
              <span className="mb-1 inline-flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
                <FolderInput className="h-3 w-3" aria-hidden="true" />
                Move to list
              </span>
              <div className="max-h-20 space-y-0.5 overflow-y-auto">
                {otherLists.map((list) => (
                  <button
                    key={list.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void moveTaskToList(task.id, list.id);
                      onClose();
                    }}
                    className="dewdrop-focus flex w-full items-center truncate rounded px-2 py-1 text-left text-[11.5px] hover:bg-white/10"
                  >
                    {list.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Duplicate & Delete */}
          <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void duplicateTask(task.id);
                onClose();
              }}
              className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
              Duplicate task
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void removeTask(task.id);
                onClose();
              }}
              className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete task
            </button>

            {task.recurrenceSeriesId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void removeFutureOccurrences(task.id);
                  onClose();
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left text-[11px] text-red-300/90 hover:bg-red-500/20"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                Delete future occurrences
              </button>
            )}
          </div>
          {canScrollMore && (
            <div
              aria-hidden="true"
              className="pointer-events-none sticky -bottom-1.5 -mx-1.5 mt-1 h-4 rounded-b-[var(--radius-md)] bg-gradient-to-t from-[var(--surface-toast)] to-transparent"
            />
          )}
        </>
      )}
    </div>
  );
}
