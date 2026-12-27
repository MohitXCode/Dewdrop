import {
  memo,
  useEffect,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  Bell,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  GripVertical,
  MoreHorizontal,
  Paperclip,
  Repeat,
  Trash2,
} from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { TagChip } from "@/features/tags/TagChip";
import { useLiveTaskTrackedMs } from "@/features/time-tracking/useLiveTaskTrackedMs";
import { SubtaskList } from "@/features/tasks/SubtaskList";
import { TaskContextMenu } from "@/features/tasks/TaskContextMenu";
import { TaskProgress } from "@/features/tasks/TaskProgress";
import { appStore, useAppStore } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";
import type { Tag } from "@/types/tag";
import type { Task } from "@/types/task";
import { formatDueDateLabel, formatRecurrenceLabel, formatReminderLabel } from "@/utils/dates";
import { formatDurationCompact } from "@/utils/duration";

const PRIORITY_BADGE: Record<
  Exclude<Task["priority"], "none">,
  { label: string; shortLabel: string; colorVar: string }
> = {
  low: { label: "Low priority", shortLabel: "Low", colorVar: "var(--priority-low)" },
  medium: { label: "Medium priority", shortLabel: "Med", colorVar: "var(--priority-medium)" },
  high: { label: "High priority", shortLabel: "High", colorVar: "var(--priority-high)" },
};

interface TaskItemProps {
  task: Task;
  subtasks: Subtask[];
  taskTags: Tag[];
  showTags: boolean;
  isExpanded: boolean;
  showSubtaskProgress: boolean;
  isAddingSubtask: boolean;
  searchQuery: string;
  hasMatchingSubtask: boolean;
  animateEntry: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  isHighlighted?: boolean;
  onDragStartTask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDragOverTask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDropTask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDragEndTask: () => void;
}

function arraysShallowEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areTaskItemPropsEqual(prev: TaskItemProps, next: TaskItemProps): boolean {
  return (
    prev.task === next.task &&
    prev.showTags === next.showTags &&
    prev.isExpanded === next.isExpanded &&
    prev.showSubtaskProgress === next.showSubtaskProgress &&
    prev.isAddingSubtask === next.isAddingSubtask &&
    prev.searchQuery === next.searchQuery &&
    prev.hasMatchingSubtask === next.hasMatchingSubtask &&
    prev.animateEntry === next.animateEntry &&
    prev.isDragging === next.isDragging &&
    prev.isDropTarget === next.isDropTarget &&
    prev.isHighlighted === next.isHighlighted &&
    prev.onDragStartTask === next.onDragStartTask &&
    prev.onDragOverTask === next.onDragOverTask &&
    prev.onDropTask === next.onDropTask &&
    prev.onDragEndTask === next.onDragEndTask &&
    arraysShallowEqual(prev.subtasks, next.subtasks) &&
    arraysShallowEqual(prev.taskTags, next.taskTags)
  );
}

export const TaskItem = memo(function TaskItem({
  task,
  subtasks,
  taskTags,
  showTags,
  isExpanded,
  showSubtaskProgress,
  isAddingSubtask,
  searchQuery,
  hasMatchingSubtask,
  animateEntry,
  isDragging,
  isDropTarget,
  isHighlighted = false,
  onDragStartTask,
  onDragOverTask,
  onDropTask,
  onDragEndTask,
}: TaskItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [showAllTags, setShowAllTags] = useState(false);
  const trackedMs = useAppStore((s) => s.taskTimeTotals[task.id]?.totalMs ?? 0);
  const liveTrackedMs = useLiveTaskTrackedMs(task.id, trackedMs);
  const showTrackedTime = useAppStore((s) => s.preferences.showTrackedTimeOnTasks);
  const attachmentCount = useAppStore((s) => s.attachmentCounts[task.id] ?? 0);

  useEffect(() => {
    if (!isEditing) return;
    appStore.getState().setDirtySource(`task-edit-${task.id}`, true);
    return () => {
      appStore.getState().setDirtySource(`task-edit-${task.id}`, false);
    };
  }, [task.id, isEditing]);

  useEffect(() => {
    if (!isAddingSubtask) return;
    appStore.getState().setDirtySource(`subtask-draft-${task.id}`, true);
    return () => {
      appStore.getState().setDirtySource(`subtask-draft-${task.id}`, false);
    };
  }, [task.id, isAddingSubtask]);

  const startEditing = () => {
    setDraftTitle(task.title);
    setIsEditing(true);
  };

  const commitEdit = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(task.title);
      setIsEditing(false);
      return;
    }
    if (trimmed !== task.title) {
      await appStore.getState().renameTask(task.id, trimmed);
    }
    setIsEditing(false);
  };

  const handleEditSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void commitEdit();
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setDraftTitle(task.title);
      setIsEditing(false);
    }
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (isEditing) {
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void appStore.getState().startAddingSubtask(task.id);
      return;
    }
    if (!event.altKey) {
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      void appStore.getState().moveTask(task.id, "up");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      void appStore.getState().moveTask(task.id, "down");
    }
  };

  const hasSubtasks = subtasks.length > 0;
  const completedSubtaskCount = subtasks.reduce((acc, s) => acc + (s.completed ? 1 : 0), 0);
  const effectivelyExpanded = isExpanded || isAddingSubtask || hasMatchingSubtask;

  const handleContextMenu = (event: MouseEvent<HTMLLIElement>) => {
    if (isEditing) return;
    event.preventDefault();
    setMenuAnchor({ x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <li
        data-task-id={task.id}
        draggable={!isEditing}
        onDragStart={(event) => onDragStartTask(task.id, event)}
        onDragOver={(event) => onDragOverTask(task.id, event)}
        onDrop={(event) => onDropTask(task.id, event)}
        onDragEnd={onDragEndTask}
        onContextMenu={handleContextMenu}
        onKeyDown={handleRowKeyDown}
        tabIndex={0}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Control+Enter"
        aria-label={`Task: ${task.title}${task.completed ? ", completed" : ""}`}
        className={`dewdrop-row dewdrop-focus group relative flex items-start gap-1.5 pr-1 pl-2.5 ${
          animateEntry ? "dewdrop-task-enter" : ""
        } ${isDragging ? "opacity-45" : "opacity-100"} ${
          isDropTarget || isHighlighted
            ? "ring-2 ring-[var(--accent-primary)] bg-[var(--accent-soft)]"
            : ""
        }`}
      >
        <span
          aria-hidden="true"
          title="Drag to reorder (or Alt+Up / Alt+Down)"
          className="absolute top-2 left-0 flex h-4 w-3 cursor-grab items-center justify-center text-[var(--text-muted)] opacity-0 transition-opacity duration-[var(--motion-hover)] group-focus-within:opacity-75 group-hover:opacity-75 active:cursor-grabbing"
        >
          <GripVertical className="h-3 w-3" />
        </span>

        {hasSubtasks && !isEditing && (
          <button
            type="button"
            aria-expanded={effectivelyExpanded}
            aria-label={
              effectivelyExpanded
                ? `Collapse subtasks for "${task.title}"`
                : `Expand subtasks for "${task.title}"`
            }
            onClick={(event) => {
              event.stopPropagation();
              void appStore.getState().toggleTaskExpanded(task.id);
            }}
            className="dewdrop-focus mt-[3px] -ml-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ChevronRight
              className={`h-3 w-3 transition-transform duration-[var(--motion-standard)] ${
                effectivelyExpanded ? "rotate-90" : "rotate-0"
              }`}
              aria-hidden="true"
            />
          </button>
        )}

        <button
          type="button"
          role="checkbox"
          aria-checked={task.completed}
          aria-label={
            task.completed ? `Mark "${task.title}" as incomplete` : `Complete "${task.title}"`
          }
          onClick={() => void appStore.getState().toggleTask(task.id)}
          className={`dewdrop-focus mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-all duration-[var(--motion-standard)] ${
            task.completed
              ? "scale-100 border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
              : "border-[var(--border-strong)] bg-transparent hover:border-[var(--accent-primary)] active:scale-90"
          }`}
        >
          <Check
            className={`h-3 w-3 transition-transform duration-[var(--motion-standard)] ${
              task.completed ? "scale-100 opacity-100" : "scale-50 opacity-0"
            }`}
            strokeWidth={2.75}
            aria-hidden="true"
          />
        </button>

        {isEditing ? (
          <form onSubmit={handleEditSubmit} className="min-w-0 flex-1">
            <input
              aria-label={`Edit "${task.title}"`}
              type="text"
              autoFocus
              value={draftTitle}
              maxLength={280}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={() => void commitEdit()}
              onKeyDown={handleEditKeyDown}
              className="w-full rounded-[var(--radius-sm)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[length:var(--font-size-task)] leading-[1.45] text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
            />
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <span
              onDoubleClick={startEditing}
              className={`block min-w-0 cursor-text break-words [overflow-wrap:anywhere] text-[length:var(--font-size-task)] leading-[1.45] transition-colors duration-[var(--motion-standard)] ${
                task.completed
                  ? "text-[var(--text-completed)] line-through"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {task.title}
            </span>

            {(task.priority !== "none" ||
              Boolean(task.dueDate) ||
              task.reminderAt != null ||
              task.recurrenceRule != null ||
              (showTrackedTime && liveTrackedMs > 0) ||
              attachmentCount > 0 ||
              (showTags && taskTags.length > 0)) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                {task.priority !== "none" && (
                  <span
                    aria-label={PRIORITY_BADGE[task.priority].label}
                    title={PRIORITY_BADGE[task.priority].label}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: PRIORITY_BADGE[task.priority].colorVar }}
                      className="h-1.5 w-1.5 rounded-full"
                    />
                    {PRIORITY_BADGE[task.priority].shortLabel}
                  </span>
                )}

                {task.dueDate &&
                  (() => {
                    const due = formatDueDateLabel(task.dueDate);
                    const showOverdue = !task.completed && due.isOverdue;
                    return (
                      <span
                        className={`inline-flex items-center gap-1 text-[length:var(--font-size-meta)] ${
                          showOverdue
                            ? "font-medium text-[var(--priority-high)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                        {due.label}
                      </span>
                    );
                  })()}

                {task.reminderAt != null && (
                  <span
                    title="Scheduled reminder"
                    className={`inline-flex items-center gap-1 text-[length:var(--font-size-meta)] ${
                      !task.completed &&
                      task.reminderFiredAt == null &&
                      task.reminderAt <= Date.now()
                        ? "font-medium text-[var(--priority-medium)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    <Bell className="h-2.5 w-2.5" aria-hidden="true" />
                    {formatReminderLabel(task.reminderAt)}
                  </span>
                )}

                {task.recurrenceRule != null && (
                  <span
                    title="Recurring task"
                    className="inline-flex items-center gap-1 text-[length:var(--font-size-meta)] text-[var(--text-muted)]"
                  >
                    <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                    {formatRecurrenceLabel(task.recurrenceRule)}
                  </span>
                )}

                {showTrackedTime && liveTrackedMs > 0 && (
                  <button
                    type="button"
                    title="View time history"
                    onClick={() => void appStore.getState().openTimeHistory(task.id)}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded px-1 text-[length:var(--font-size-meta)] text-[var(--text-muted)] tabular-nums hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    {formatDurationCompact(liveTrackedMs)}
                  </button>
                )}

                {attachmentCount > 0 && (
                  <button
                    type="button"
                    title={`${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}`}
                    aria-label={`Open ${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"} for "${task.title}"`}
                    onClick={(event) => {
                      event.stopPropagation();
                      appStore.getState().openAttachments(task.id);
                    }}
                    className="dewdrop-focus inline-flex items-center gap-1 rounded px-1 text-[length:var(--font-size-meta)] text-[var(--text-muted)] tabular-nums hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Paperclip className="h-2.5 w-2.5" aria-hidden="true" />
                    {attachmentCount}
                  </button>
                )}

                {showTags &&
                  taskTags.length > 0 &&
                  (showAllTags ? taskTags : taskTags.slice(0, 2)).map((tag) => (
                    <TagChip
                      key={tag.id}
                      name={tag.name}
                      color={tag.color}
                      onClick={() => appStore.getState().clickTagFilter(tag.id)}
                    />
                  ))}
                {showTags && taskTags.length > 2 && !showAllTags && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAllTags(true);
                    }}
                    aria-label={`Show ${taskTags.length - 2} more tags`}
                    className="dewdrop-focus rounded-full bg-[var(--surface-hover)] px-1.5 py-[1px] text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    +{taskTags.length - 2}
                  </button>
                )}
              </div>
            )}

            {hasSubtasks && showSubtaskProgress && (
              <TaskProgress
                completed={completedSubtaskCount}
                total={subtasks.length}
                taskTitle={task.title}
              />
            )}

            {((hasSubtasks && effectivelyExpanded) || isAddingSubtask) && (
              <SubtaskList
                taskId={task.id}
                subtasks={subtasks}
                searchQuery={searchQuery}
                showComposer={isAddingSubtask}
                onCloseComposer={() => appStore.getState().stopAddingSubtask()}
              />
            )}
          </div>
        )}

        {!isEditing && (
          <div className="flex shrink-0 items-center self-start rounded-[var(--radius-sm)] opacity-0 transition-opacity duration-[var(--motion-hover)] group-focus-within:opacity-100 group-hover:opacity-100 focus-within:opacity-100">
            <IconButton
              label={`Task actions for "${task.title}"`}
              aria-haspopup="menu"
              aria-expanded={menuAnchor !== null}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                setMenuAnchor({ x: rect.left, y: rect.bottom + 4 });
              }}
              className="h-6 w-6"
            >
              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>

            <IconButton
              label={`Delete "${task.title}"`}
              onClick={() => void appStore.getState().removeTask(task.id)}
              className="h-6 w-6 hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          </div>
        )}
      </li>
      {menuAnchor && (
        <TaskContextMenu
          task={task}
          anchorX={menuAnchor.x}
          anchorY={menuAnchor.y}
          onEdit={startEditing}
          onClose={() => setMenuAnchor(null)}
        />
      )}
    </>
  );
}, areTaskItemPropsEqual);
