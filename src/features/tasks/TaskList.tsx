import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { X } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { TaskItem } from "@/features/tasks/TaskItem";
import { useAppStore, type SearchFilter, type SmartViewId } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";
import type { Tag } from "@/types/tag";
import type { Task } from "@/types/task";
import { parseHashtags } from "@/utils/hashtagParse";

const INITIAL_VISIBLE_TASKS = 120;

const EMPTY_SUBTASKS: Subtask[] = [];
const EMPTY_TAGS: Tag[] = [];

function buildSubtasksByTask(subtasks: Subtask[]): Map<string, Subtask[]> {
  const map = new Map<string, Subtask[]>();
  for (const sub of subtasks) {
    const bucket = map.get(sub.taskId);
    if (bucket) bucket.push(sub);
    else map.set(sub.taskId, [sub]);
  }
  return map;
}

function buildTagsByTask(tags: Tag[], taskTags: { taskId: string; tagId: string }[]) {
  const tagById = new Map(tags.map((t) => [t.id, t]));
  const map = new Map<string, Tag[]>();
  for (const link of taskTags) {
    const tag = tagById.get(link.tagId);
    if (!tag) continue;
    const bucket = map.get(link.taskId);
    if (bucket) bucket.push(tag);
    else map.set(link.taskId, [tag]);
  }

  const idSets = new Map<string, Set<string>>();
  const nameSets = new Map<string, Set<string>>();
  for (const [taskId, list] of map) {
    idSets.set(taskId, new Set(list.map((t) => t.id)));
    nameSets.set(taskId, new Set(list.map((t) => t.name.toLowerCase())));
  }
  return { tagsByTask: map, tagIdsByTask: idSets, tagNamesLowerByTask: nameSets };
}
import { formatLocalIsoDate } from "@/utils/dates";

const PRIORITY_WEIGHT: Record<Task["priority"], number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

function matchesSearchFilter(task: Task, filter: SearchFilter, todayIso: string): boolean {
  switch (filter) {
    case "all":
      return true;
    case "active":
      return !task.completed;
    case "completed":
      return task.completed;
    case "overdue":
      return !task.completed && task.dueDate !== null && task.dueDate < todayIso;
    case "today":
      return !task.completed && task.dueDate === todayIso;
    case "upcoming":
      return !task.completed && task.dueDate !== null && task.dueDate > todayIso;
    case "high":
      return task.priority === "high";
    case "recurring":
      return task.recurrenceRule !== null;
  }
}

function filterBySmartView(tasks: Task[], view: SmartViewId, todayIso: string): Task[] {
  switch (view) {
    case "smart:all":
      return tasks;
    case "smart:today":
      return tasks.filter((t) => t.dueDate === todayIso);
    case "smart:upcoming":
      return tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate > todayIso);
    case "smart:overdue":
      return tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate < todayIso);
    case "smart:completed":
      return tasks.filter((t) => t.completed);
  }
}

function buildDisplayTasks(
  tasks: Task[],
  showCompleted: boolean,
  moveCompletedToBottom: boolean,
  sortByPriority: boolean,
): Task[] {
  const filtered = showCompleted ? tasks : tasks.filter((task) => !task.completed);
  const sortGroup = (items: Task[]): Task[] => {
    if (!sortByPriority) return items;
    return [...items].sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
  };

  if (!moveCompletedToBottom || !showCompleted) {
    return sortGroup(filtered);
  }
  const active = sortGroup(filtered.filter((task) => !task.completed));
  const completed = sortGroup(filtered.filter((task) => task.completed));
  return [...active, ...completed];
}

export function TaskList() {
  const tasks = useAppStore((state) => state.tasks);
  const subtasks = useAppStore((state) => state.subtasks);
  const tags = useAppStore((state) => state.tags);
  const taskTags = useAppStore((state) => state.taskTags);
  const selectedListId = useAppStore((state) => state.preferences.selectedListId);
  const activeSmartView = useAppStore((state) => state.activeSmartView);
  const isSearchOpen = useAppStore((state) => state.isSearchOpen);
  const searchQuery = useAppStore((state) => state.searchQuery);
  const searchFilter = useAppStore((state) => state.searchFilter);
  const searchTagIds = useAppStore((state) => state.searchTagIds);
  const searchTagMatchMode = useAppStore((state) => state.searchTagMatchMode);
  const searchUntaggedOnly = useAppStore((state) => state.searchUntaggedOnly);
  const searchHasSubtasksOnly = useAppStore((state) => state.searchHasSubtasksOnly);
  const showCompleted = useAppStore((state) => state.preferences.showCompleted);
  const moveCompletedToBottom = useAppStore((state) => state.preferences.moveCompletedToBottom);
  const sortByPriority = useAppStore((state) => state.preferences.sortByPriority);
  const showSubtaskProgress = useAppStore((state) => state.preferences.showSubtaskProgress);
  const showTagsOnTasks = useAppStore((state) => state.preferences.showTagsOnTasks);
  const expandedTaskIds = useAppStore((state) => state.preferences.expandedTaskIds);
  const addingSubtaskForTaskId = useAppStore((state) => state.addingSubtaskForTaskId);
  const highlightedTaskId = useAppStore((state) => state.highlightedTaskId);
  const clearHighlightedTask = useAppStore((state) => state.clearHighlightedTask);
  const selectSmartView = useAppStore((state) => state.selectSmartView);
  const selectList = useAppStore((state) => state.selectList);
  const isLoading = useAppStore((state) => state.isLoading);
  const error = useAppStore((state) => state.error);
  const lastDeletedTask = useAppStore((state) => state.lastDeletedTask);
  const lastDeletedSubtask = useAppStore((state) => state.lastDeletedSubtask);
  const clearError = useAppStore((state) => state.clearError);
  const emptyGuidanceDismissed = useAppStore(
    (state) => state.preferences.emptyGuidanceDismissed ?? false,
  );
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const baseViewKey = `${selectedListId}|${activeSmartView ?? ""}`;
  const searchViewKey = `${baseViewKey}|${isSearchOpen ? 1 : 0}|${searchQuery}|${searchFilter}|${searchTagIds.join(",")}|${searchTagMatchMode}|${searchUntaggedOnly ? 1 : 0}|${searchHasSubtasksOnly ? 1 : 0}`;
  const [normalRenderState, setNormalRenderState] = useState<{ viewKey: string; limit: number }>({
    viewKey: baseViewKey,
    limit: INITIAL_VISIBLE_TASKS,
  });
  const [searchRenderState, setSearchRenderState] = useState<{ viewKey: string; limit: number }>({
    viewKey: searchViewKey,
    limit: INITIAL_VISIBLE_TASKS,
  });
  const renderLimit = isSearchOpen
    ? searchRenderState.viewKey === searchViewKey
      ? searchRenderState.limit
      : INITIAL_VISIBLE_TASKS
    : normalRenderState.viewKey === baseViewKey
      ? normalRenderState.limit
      : INITIAL_VISIBLE_TASKS;
  const reorderTaskIds = useAppStore((state) => state.reorderTaskIds);
  const clearCompleted = useAppStore((state) => state.clearCompleted);
  const undoDelete = useAppStore((state) => state.undoDelete);
  const dismissUndo = useAppStore((state) => state.dismissUndo);
  const undoDeleteSubtask = useAppStore((state) => state.undoDeleteSubtask);
  const dismissUndoSubtask = useAppStore((state) => state.dismissUndoSubtask);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const tasksRef = useRef(tasks);
  const visibleTasksRef = useRef<Task[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const taskListRef = useRef<HTMLUListElement | null>(null);
  const prevIsSearchOpenRef = useRef(isSearchOpen);
  const prevBaseViewKeyRef = useRef(baseViewKey);
  const lastNormalScrollRef = useRef<{
    baseViewKey: string;
    scrollTop: number;
    anchorTaskId: string | null;
    anchorOffset: number;
  } | null>(null);
  const preSearchScrollRef = useRef<{
    baseViewKey: string;
    scrollTop: number;
    anchorTaskId: string | null;
    anchorOffset: number;
  } | null>(null);

  const todayIso = formatLocalIsoDate(new Date());

  const subtasksByTask = useMemo(() => buildSubtasksByTask(subtasks), [subtasks]);

  const { tagsByTask, tagIdsByTask, tagNamesLowerByTask } = useMemo(
    () => buildTagsByTask(tags, taskTags),
    [tags, taskTags],
  );

  const lowerTitleByTaskId = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of tasks) {
      map.set(task.id, task.title.toLowerCase());
    }
    return map;
  }, [tasks]);

  const lowerSubtasks = useMemo(
    () => subtasks.map((sub) => ({ taskId: sub.taskId, lowerTitle: sub.title.toLowerCase() })),
    [subtasks],
  );

  const expandedSet = useMemo(() => new Set(expandedTaskIds), [expandedTaskIds]);

  const parsedSearch = useMemo(
    () =>
      isSearchOpen ? parseHashtags(searchQuery) : { cleanTitle: "", strippedTitle: "", tags: [] },
    [isSearchOpen, searchQuery],
  );
  const parsedSearchTagsLower = useMemo(
    () => parsedSearch.tags.map((n) => n.toLowerCase()),
    [parsedSearch.tags],
  );
  const trimmedSearchQuery = isSearchOpen
    ? (parsedSearch.tags.length > 0 ? parsedSearch.strippedTitle : searchQuery).trim().toLowerCase()
    : "";

  const subtaskMatchTaskIds = useMemo(() => {
    const set = new Set<string>();
    if (!trimmedSearchQuery) return set;
    for (const sub of lowerSubtasks) {
      if (sub.lowerTitle.includes(trimmedSearchQuery)) {
        set.add(sub.taskId);
      }
    }
    return set;
  }, [lowerSubtasks, trimmedSearchQuery]);

  const listTasks = useMemo(() => {
    if (isSearchOpen) {
      return tasks.filter((task) => {
        const assigned = tagsByTask.get(task.id) ?? EMPTY_TAGS;
        if (searchUntaggedOnly && assigned.length > 0) return false;
        if (searchHasSubtasksOnly && !(subtasksByTask.get(task.id)?.length ?? 0)) return false;

        if (searchTagIds.length > 0) {
          const assignedIds = tagIdsByTask.get(task.id);
          if (!assignedIds) return false;
          const ok =
            searchTagMatchMode === "all"
              ? searchTagIds.every((id) => assignedIds.has(id))
              : searchTagIds.some((id) => assignedIds.has(id));
          if (!ok) return false;
        }

        if (parsedSearchTagsLower.length > 0) {
          const assignedNames = tagNamesLowerByTask.get(task.id);
          if (!assignedNames || !parsedSearchTagsLower.every((n) => assignedNames.has(n))) {
            return false;
          }
        }

        if (trimmedSearchQuery) {
          const lowerTitle = lowerTitleByTaskId.get(task.id) ?? "";
          if (!lowerTitle.includes(trimmedSearchQuery) && !subtaskMatchTaskIds.has(task.id)) {
            return false;
          }
        }
        return matchesSearchFilter(task, searchFilter, todayIso);
      });
    }
    if (activeSmartView) {
      return filterBySmartView(tasks, activeSmartView, todayIso);
    }
    return tasks.filter((task) => task.listId === selectedListId);
  }, [
    tasks,
    tagsByTask,
    tagIdsByTask,
    tagNamesLowerByTask,
    lowerTitleByTaskId,
    subtasksByTask,
    selectedListId,
    activeSmartView,
    isSearchOpen,
    parsedSearchTagsLower,
    trimmedSearchQuery,
    subtaskMatchTaskIds,
    searchFilter,
    searchTagIds,
    searchTagMatchMode,
    searchUntaggedOnly,
    searchHasSubtasksOnly,
    todayIso,
  ]);

  const effectiveShowCompleted =
    isSearchOpen || activeSmartView === "smart:completed" ? true : showCompleted;

  const visibleTasks = useMemo(
    () =>
      buildDisplayTasks(listTasks, effectiveShowCompleted, moveCompletedToBottom, sortByPriority),
    [listTasks, effectiveShowCompleted, moveCompletedToBottom, sortByPriority],
  );

  useEffect(() => {
    tasksRef.current = listTasks;
    visibleTasksRef.current = visibleTasks;
  }, [listTasks, visibleTasks]);

  useEffect(() => {
    if (!lastDeletedTask) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissUndo();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [lastDeletedTask, dismissUndo]);

  useEffect(() => {
    if (!lastDeletedSubtask) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissUndoSubtask();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [lastDeletedSubtask, dismissUndoSubtask]);

  const completedCount = useMemo(
    () => listTasks.reduce((count, task) => (task.completed ? count + 1 : count), 0),
    [listTasks],
  );

  const handleDragStart = useCallback((id: string, event: DragEvent<HTMLLIElement>) => {
    draggingIdRef.current = id;
    setDraggingId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  }, []);

  const handleDragOver = useCallback((id: string, event: DragEvent<HTMLLIElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (draggingIdRef.current && draggingIdRef.current !== id) {
      setDropTargetId(id);
    }
  }, []);

  const handleDrop = useCallback(
    (targetId: string, event: DragEvent<HTMLLIElement>) => {
      event.preventDefault();
      const sourceId = draggingIdRef.current ?? event.dataTransfer.getData("text/plain");
      draggingIdRef.current = null;
      setDraggingId(null);
      setDropTargetId(null);

      if (!sourceId || sourceId === targetId) {
        return;
      }

      // Reorder relative to the visible sequence, then append any hidden tasks in their order.
      const visibleIds = visibleTasksRef.current.map((task) => task.id);
      const fromIndex = visibleIds.indexOf(sourceId);
      const toIndex = visibleIds.indexOf(targetId);
      if (fromIndex === -1 || toIndex === -1) {
        return;
      }

      const reorderedVisible = [...visibleIds];
      const [moved] = reorderedVisible.splice(fromIndex, 1);
      if (!moved) {
        return;
      }
      reorderedVisible.splice(toIndex, 0, moved);

      const visibleSet = new Set(reorderedVisible);
      const hiddenIds = tasksRef.current
        .filter((task) => !visibleSet.has(task.id))
        .map((task) => task.id);

      void reorderTaskIds([...reorderedVisible, ...hiddenIds]);
    },
    [reorderTaskIds],
  );

  const handleDragEnd = useCallback(() => {
    draggingIdRef.current = null;
    setDraggingId(null);
    setDropTargetId(null);
  }, []);

  useEffect(() => {
    if (!highlightedTaskId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-task-id="${highlightedTaskId}"]`);
      if (el && typeof el.scrollIntoView === "function") {
        const reduced =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
      }
    });
    const timer = window.setTimeout(() => {
      clearHighlightedTask();
    }, 2200);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [highlightedTaskId, clearHighlightedTask]);

  useLayoutEffect(() => {
    const prevBaseViewKey = prevBaseViewKeyRef.current;
    prevBaseViewKeyRef.current = baseViewKey;
    if (prevBaseViewKey !== baseViewKey && !isSearchOpen) {
      lastNormalScrollRef.current = null;
      preSearchScrollRef.current = null;
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }

    const wasSearchOpen = prevIsSearchOpenRef.current;
    prevIsSearchOpenRef.current = isSearchOpen;

    if (!wasSearchOpen && isSearchOpen) {
      const saved = lastNormalScrollRef.current;
      preSearchScrollRef.current =
        saved && saved.baseViewKey === baseViewKey
          ? saved
          : {
              baseViewKey,
              scrollTop: scrollContainerRef.current?.scrollTop ?? 0,
              anchorTaskId: null,
              anchorOffset: 0,
            };
      return;
    }

    if (wasSearchOpen && !isSearchOpen) {
      const saved = preSearchScrollRef.current;
      preSearchScrollRef.current = null;
      const container = scrollContainerRef.current;
      if (saved && saved.baseViewKey === baseViewKey && container) {
        let targetScrollTop = saved.scrollTop;
        if (saved.anchorTaskId) {
          const escaped =
            typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(saved.anchorTaskId)
              : saved.anchorTaskId.replace(/"/g, '\\"');
          const anchorEl = container.querySelector<HTMLElement>(`[data-task-id="${escaped}"]`);
          if (anchorEl && (anchorEl.offsetTop > 0 || saved.scrollTop === 0)) {
            targetScrollTop = Math.max(0, anchorEl.offsetTop + saved.anchorOffset);
          }
        }
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        container.scrollTop = Math.min(targetScrollTop, maxScroll);
      }
    }
  }, [isSearchOpen, baseViewKey]);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <p className="text-[13px] text-[var(--text-muted)]">Loading tasks...</p>
      </div>
    );
  }

  const animateEntries = visibleTasks.length <= 60;
  const highlightedIndex = highlightedTaskId
    ? visibleTasks.findIndex((t) => t.id === highlightedTaskId)
    : -1;
  const effectiveLimit = highlightedIndex >= renderLimit ? highlightedIndex + 1 : renderLimit;
  const renderedTasks =
    visibleTasks.length > effectiveLimit ? visibleTasks.slice(0, effectiveLimit) : visibleTasks;

  const expandRenderLimit = () => {
    const nextLimit = Math.min(visibleTasks.length, renderLimit + INITIAL_VISIBLE_TASKS);
    if (isSearchOpen) {
      setSearchRenderState({ viewKey: searchViewKey, limit: nextLimit });
    } else {
      setNormalRenderState({ viewKey: baseViewKey, limit: nextLimit });
    }
  };

  const captureScrollAnchor = (el: HTMLDivElement) => {
    const scrollTop = el.scrollTop;
    let anchorTaskId: string | null = null;
    let anchorOffset = 0;
    const ul = taskListRef.current;
    if (ul && ul.children.length > 0 && scrollTop > 0) {
      let lo = 0;
      let hi = ul.children.length - 1;
      let best = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const child = ul.children[mid] as HTMLElement;
        if (child.offsetTop + child.offsetHeight > scrollTop) {
          best = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      const anchorEl = ul.children[best] as HTMLElement | undefined;
      if (anchorEl) {
        anchorTaskId = anchorEl.getAttribute("data-task-id");
        anchorOffset = scrollTop - anchorEl.offsetTop;
      }
    }
    lastNormalScrollRef.current = { baseViewKey, scrollTop, anchorTaskId, anchorOffset };
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (!isSearchOpen) {
      captureScrollAnchor(el);
    }
    if (renderLimit >= visibleTasks.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
      expandRenderLimit();
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        className="dewdrop-scroll flex-1 overflow-y-auto px-4 pb-3"
        onScroll={handleScroll}
      >
        {error && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-text)]"
          >
            <span>{error}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={clearError}
              className="dewdrop-focus rounded p-0.5 hover:opacity-80"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {visibleTasks.length === 0 ? (
          <div className="dewdrop-panel-enter flex h-full min-h-[200px] flex-col items-center justify-center gap-2.5 px-4 text-center">
            <BrandMark variant="gradient" size={40} />
            <div className="space-y-1">
              <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                {isSearchOpen
                  ? "No matching tasks."
                  : activeSmartView === "smart:today"
                    ? "Nothing scheduled for today."
                    : !activeSmartView && selectedListId === "default"
                      ? "Your inbox is clear."
                      : "All clear."}
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                {isSearchOpen
                  ? "Try a different search term or filter."
                  : activeSmartView === "smart:today"
                    ? "Tasks without a due date live in Inbox."
                    : "Enjoy a little breathing room."}
              </p>
              {!isSearchOpen && activeSmartView === "smart:today" && (
                <button
                  type="button"
                  onClick={() => {
                    selectSmartView(null);
                    void selectList("default");
                  }}
                  className="dewdrop-focus mt-1 inline-flex items-center rounded-[var(--radius-sm)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  Open Inbox
                </button>
              )}
              {!isSearchOpen &&
                !activeSmartView &&
                selectedListId === "default" &&
                !emptyGuidanceDismissed && (
                  <div className="dewdrop-surface mx-auto mt-3 max-w-[250px] space-y-1.5 p-2.5 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Quick tips
                      </span>
                      <button
                        type="button"
                        onClick={() => void updatePreferences({ emptyGuidanceDismissed: true })}
                        className="dewdrop-focus rounded px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                      Try adding a task like:
                    </p>
                    <code className="block rounded bg-[var(--surface-hover)] px-2 py-1 font-mono text-[10.5px] text-[var(--text-primary)]">
                      Review proposal tomorrow !high #work
                    </code>
                    <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                      Press Ctrl+F to search · Notes &amp; Focus in ⋮
                    </p>
                  </div>
                )}
            </div>
          </div>
        ) : (
          <>
            <ul
              ref={taskListRef}
              aria-label="Task list"
              className="flex flex-col gap-[var(--task-gap)]"
            >
              {renderedTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  subtasks={subtasksByTask.get(task.id) ?? EMPTY_SUBTASKS}
                  taskTags={tagsByTask.get(task.id) ?? EMPTY_TAGS}
                  showTags={showTagsOnTasks}
                  isExpanded={expandedSet.has(task.id)}
                  showSubtaskProgress={showSubtaskProgress}
                  isAddingSubtask={addingSubtaskForTaskId === task.id}
                  searchQuery={
                    trimmedSearchQuery &&
                    (lowerTitleByTaskId.get(task.id)?.includes(trimmedSearchQuery) ?? false)
                      ? trimmedSearchQuery
                      : ""
                  }
                  hasMatchingSubtask={subtaskMatchTaskIds.has(task.id)}
                  animateEntry={animateEntries}
                  isDragging={draggingId === task.id}
                  isDropTarget={dropTargetId === task.id}
                  isHighlighted={highlightedTaskId === task.id}
                  onDragStartTask={handleDragStart}
                  onDragOverTask={handleDragOver}
                  onDropTask={handleDrop}
                  onDragEndTask={handleDragEnd}
                />
              ))}
            </ul>
            {renderedTasks.length < visibleTasks.length && (
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  onClick={expandRenderLimit}
                  className="dewdrop-focus rounded-[var(--radius-sm)] px-3 py-1 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Show more ({visibleTasks.length - renderedTasks.length} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {completedCount > 0 && showCompleted && !isSearchOpen && !activeSmartView && (
        <div className="flex items-center justify-end border-t border-[var(--border-subtle)] px-4 py-2">
          <button
            type="button"
            onClick={() => void clearCompleted()}
            className="dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--motion-hover)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            Clear completed ({completedCount})
          </button>
        </div>
      )}

      {lastDeletedTask && (
        <div
          role="status"
          aria-live="polite"
          className="dewdrop-panel-enter absolute right-4 bottom-3 left-4 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--surface-toast)] px-3 py-2 text-xs text-[var(--text-toast)] shadow-lg"
        >
          <span className="truncate">Deleted &ldquo;{lastDeletedTask.title}&rdquo;</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void undoDelete()}
              className="dewdrop-focus rounded px-2 py-0.5 font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Undo
            </button>
            <button
              type="button"
              aria-label="Dismiss undo"
              onClick={dismissUndo}
              className="dewdrop-focus rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {!lastDeletedTask && lastDeletedSubtask && (
        <div
          role="status"
          aria-live="polite"
          className="dewdrop-panel-enter absolute right-4 bottom-3 left-4 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--surface-toast)] px-3 py-2 text-xs text-[var(--text-toast)] shadow-lg"
        >
          <span className="truncate">Deleted subtask &ldquo;{lastDeletedSubtask.title}&rdquo;</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void undoDeleteSubtask()}
              className="dewdrop-focus rounded px-2 py-0.5 font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Undo
            </button>
            <button
              type="button"
              aria-label="Dismiss subtask undo"
              onClick={dismissUndoSubtask}
              className="dewdrop-focus rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
