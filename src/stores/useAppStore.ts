import { invoke } from "@tauri-apps/api/core";
import { createStore, useStore } from "zustand";
import {
  getDewdropAdapter,
  isTauriRuntime,
  type DewdropAdapter,
  type NotificationDiagnostics,
  type NotificationPermissionState,
} from "@/services/dewdropService";
import type { TaskAttachment, TaskAttachmentCount } from "@/types/attachment";
import type { BackupPreview, ImportMode } from "@/types/backup";
import type { BackgroundConfig } from "@/types/background";
import {
  DEFAULT_FOCUS_SNAPSHOT,
  type FocusTimerSnapshot,
  type StartFocusInput,
} from "@/types/focus";
import type { TaskListModel } from "@/types/list";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type GlobalShortcutStatus,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type { Subtask } from "@/types/subtask";
import type { Tag, TagColor, TaskTagLink } from "@/types/tag";
import type { RecurrenceRule, Task, TaskPriority, UpdateTaskInput } from "@/types/task";
import { resolveTaskCreationDefaults } from "@/utils/taskCreation";
import {
  DEFAULT_STOPWATCH_SNAPSHOT,
  type ActiveStopwatchSnapshot,
  type AddManualTimeInput,
  type TaskTimeHistory,
  type TaskTimeTotal,
  type TimeEntry,
  type UpdateTimeEntryInput,
} from "@/types/timeTracking";
import type { DesktopWidget, UpdateWidgetInput, WindowMode } from "@/types/widget";
import { applyVisualPreferences, resolveEffectivePreferences } from "@/utils/theme";

function getUrlWidgetId(): string {
  if (typeof window === "undefined") return "main";
  return new URLSearchParams(window.location.search).get("widgetId")?.trim() || "main";
}

export type SmartViewId =
  "smart:all" | "smart:today" | "smart:upcoming" | "smart:overdue" | "smart:completed";

export type SearchFilter =
  "all" | "active" | "completed" | "overdue" | "today" | "upcoming" | "high" | "recurring";

export interface AddTaskOptions {
  listId?: string;
  priority?: TaskPriority;
  dueDate?: string | null;
  reminderAt?: number | null;
  recurrenceRule?: RecurrenceRule | null;
  tagNames?: string[];
}

export type SettingsSection =
  | "appearance"
  | "backgrounds"
  | "general"
  | "widgets"
  | "notes"
  | "tasks"
  | "reminders"
  | "focus"
  | "time"
  | "shortcuts"
  | "data"
  | "about";

export interface AppState {
  lists: TaskListModel[];
  tasks: Task[];
  tasksScopeListId: string | null;
  subtasks: Subtask[];
  tags: Tag[];
  taskTags: TaskTagLink[];
  preferences: AppPreferences;
  activeWidget: DesktopWidget | null;
  globalPreferences: AppPreferences;
  shortcutStatus: GlobalShortcutStatus | null;
  quickCaptureShortcutStatus: GlobalShortcutStatus | null;
  clickThroughShortcutStatus: GlobalShortcutStatus | null;
  isLoading: boolean;
  error: string | null;
  widgetHydrationError: string | null;
  isSettingsOpen: boolean;
  isQuickSettingsOpen: boolean;
  settingsHighlightId: string | null;
  isFocusOpen: boolean;
  isShortcutsOpen: boolean;
  focusState: FocusTimerSnapshot;
  focusStateReceivedAt: number;
  pendingFocusReplacement: StartFocusInput | null;
  isFocusCommandInFlight: boolean;
  stopwatchState: ActiveStopwatchSnapshot;
  stopwatchReceivedAt: number;
  taskTimeTotals: Record<string, TaskTimeTotal>;
  attachmentCounts: Record<string, number>;
  attachmentsTaskId: string | null;
  timeHistoryTaskId: string | null;
  timeHistory: TaskTimeHistory | null;
  pendingStopwatchSwitch: { taskId: string; taskTitle: string | null } | null;
  lastDeletedTimeEntry: TimeEntry | null;
  settingsSection: SettingsSection;
  draftBackgroundPreview: BackgroundConfig | null;
  activeSmartView: SmartViewId | null;
  highlightedTaskId: string | null;
  isSearchOpen: boolean;
  searchQuery: string;
  searchFilter: SearchFilter;
  searchTagIds: string[];
  searchTagMatchMode: "any" | "all";
  searchUntaggedOnly: boolean;
  searchHasSubtasksOnly: boolean;
  lastDeletedTask: Task | null;
  lastDeletedTaskSubtasks: Subtask[];
  lastDeletedTaskTagIds: string[];
  lastDeletedTaskAttachments: TaskAttachment[];
  lastDeletedSubtask: Subtask | null;
  addingSubtaskForTaskId: string | null;
  initialize: () => Promise<void>;
  selectList: (listId: string) => Promise<void>;
  selectSmartView: (view: SmartViewId | null) => void;
  openListInNewWidget: (listId: string) => Promise<DesktopWidget | null>;
  navigateToTask: (taskId: string, listId: string) => Promise<boolean>;
  clearHighlightedTask: () => void;
  openSearch: () => void;
  closeSearch: () => void;
  setSearchQuery: (query: string) => void;
  setSearchFilter: (filter: SearchFilter) => void;
  createList: (name: string) => Promise<TaskListModel | null>;
  renameList: (id: string, name: string) => Promise<boolean>;
  deleteList: (id: string) => Promise<boolean>;
  addTask: (title: string, options?: AddTaskOptions) => Promise<boolean>;
  toggleTask: (id: string) => Promise<void>;
  updateTaskDetails: (input: UpdateTaskInput) => Promise<boolean>;
  renameTask: (id: string, title: string) => Promise<boolean>;
  setTaskPriority: (id: string, priority: TaskPriority) => Promise<void>;
  setTaskDueDate: (id: string, dueDate: string | null) => Promise<void>;
  setTaskReminder: (id: string, reminderAt: number | null) => Promise<void>;
  setTaskRecurrence: (id: string, rule: RecurrenceRule | null) => Promise<void>;
  duplicateTask: (id: string) => Promise<void>;
  moveTaskToList: (taskId: string, targetListId: string) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  removeFutureOccurrences: (id: string) => Promise<void>;
  undoDelete: () => Promise<void>;
  dismissUndo: () => void;
  startAddingSubtask: (taskId: string) => Promise<void>;
  stopAddingSubtask: () => void;
  toggleTaskExpanded: (taskId: string) => Promise<void>;
  addSubtask: (taskId: string, title: string) => Promise<boolean>;
  renameSubtask: (id: string, title: string) => Promise<boolean>;
  toggleSubtask: (id: string) => Promise<void>;
  removeSubtask: (id: string) => Promise<void>;
  undoDeleteSubtask: () => Promise<void>;
  dismissUndoSubtask: () => void;
  moveSubtask: (taskId: string, subtaskId: string, direction: "up" | "down") => Promise<void>;
  reorderSubtaskIds: (taskId: string, orderedIds: string[]) => Promise<void>;
  createTag: (name: string, color?: TagColor) => Promise<Tag | null>;
  updateTag: (id: string, name?: string, color?: TagColor) => Promise<boolean>;
  deleteTag: (id: string) => Promise<void>;
  setTaskTags: (taskId: string, tagIds: string[]) => Promise<void>;
  clickTagFilter: (tagId: string) => void;
  toggleSearchTag: (tagId: string) => void;
  setSearchTagMatchMode: (mode: "any" | "all") => void;
  setSearchUntaggedOnly: (enabled: boolean) => void;
  setSearchHasSubtasksOnly: (enabled: boolean) => void;
  clearSearchFilters: () => void;
  clearCompleted: () => Promise<void>;
  moveTask: (id: string, direction: "up" | "down") => Promise<void>;
  reorderTaskIds: (orderedIds: string[]) => Promise<void>;
  updatePreferences: (input: UpdatePreferencesInput) => Promise<void>;
  togglePin: () => Promise<void>;
  setActiveWidgetContext: (widget: DesktopWidget) => void;
  updateWidget: (input: UpdateWidgetInput) => Promise<void>;
  setWindowMode: (mode: WindowMode) => Promise<void>;
  setClickThrough: (enabled: boolean) => Promise<void>;
  retryGlobalShortcut: () => Promise<void>;
  retryQuickCaptureShortcut: () => Promise<void>;
  retryClickThroughShortcut: () => Promise<void>;
  openQuickCapture: () => Promise<void>;
  refreshFromExternalEvent: (scope: string) => Promise<void>;
  refreshActiveWidget: () => Promise<void>;
  resetAppearance: () => Promise<void>;
  setSettingsSection: (section: SettingsSection) => void;
  openSettingsSection: (section: SettingsSection) => void;
  openShortcuts: () => void;
  closeShortcuts: () => void;
  getNotificationPermissionState: () => Promise<NotificationPermissionState>;
  getNotificationDiagnostics: () => Promise<NotificationDiagnostics>;
  openSystemNotificationSettings: () => Promise<void>;
  sendTestNotification: () => Promise<void>;
  toggleSettings: () => void;
  openQuickSettings: () => void;
  closeQuickSettings: () => void;
  toggleQuickSettings: () => void;
  openFullSettings: (section?: SettingsSection, highlightId?: string | null) => Promise<void>;
  setSettingsHighlightId: (id: string | null) => void;
  openFocus: () => void;
  closeFocus: () => void;
  receiveFocusEvent: (snapshot: FocusTimerSnapshot) => void;
  startFocus: (input?: StartFocusInput) => Promise<void>;
  confirmFocusReplacement: () => Promise<void>;
  cancelFocusReplacement: () => void;
  pauseFocus: () => Promise<void>;
  resumeFocus: () => Promise<void>;
  restartFocus: () => Promise<void>;
  skipFocus: () => Promise<void>;
  endFocus: () => Promise<void>;
  refreshFocusState: () => Promise<void>;
  resetFocusPreferences: () => Promise<void>;
  receiveStopwatchEvent: (snapshot: ActiveStopwatchSnapshot) => void;
  refreshTimeTotals: () => Promise<void>;
  startStopwatch: (taskId: string, taskTitle?: string | null) => Promise<void>;
  confirmStopwatchSwitch: () => Promise<void>;
  cancelStopwatchSwitch: () => void;
  pauseStopwatch: () => Promise<void>;
  resumeStopwatch: () => Promise<void>;
  stopStopwatch: () => Promise<void>;
  openTimeHistory: (taskId: string) => Promise<void>;
  closeTimeHistory: () => void;
  openAttachments: (taskId: string) => void;
  closeAttachments: () => void;
  refreshAttachmentCounts: () => Promise<void>;
  addManualTimeEntry: (input: AddManualTimeInput) => Promise<boolean>;
  updateTimeEntry: (input: UpdateTimeEntryInput) => Promise<boolean>;
  deleteTimeEntry: (id: string) => Promise<boolean>;
  undoDeleteTimeEntry: () => Promise<void>;
  dismissUndoTimeEntry: () => void;
  setTaskEstimate: (taskId: string, estimateMs: number | null) => Promise<boolean>;
  resetTimeTrackingPreferences: () => Promise<void>;
  hideWindow: () => Promise<void>;
  startWindowDrag: () => Promise<void>;
  exportBackupJson: (includeBackgroundImages?: boolean) => Promise<string | null>;
  exportBackupMarkdown: () => Promise<string | null>;
  pickAndPreviewBackup: () => Promise<BackupPreview | null>;
  clearPendingBackupSelection: () => Promise<void>;
  importBackup: (
    importToken: string,
    mode: ImportMode,
    activateReminders?: boolean,
  ) => Promise<string | null>;
  clearError: () => void;
  setDraftBackgroundPreview: (config: BackgroundConfig | null) => void;
  setDirtySource: (key: string, active: boolean) => void;
  setActiveWidgetBackground: (config: BackgroundConfig | null) => Promise<boolean>;
  applyBackgroundToAllWidgets: (config: BackgroundConfig | null) => Promise<boolean>;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "An unexpected error occurred.";
}

export function createAppStore(adapter: DewdropAdapter = getDewdropAdapter()) {
  const refreshRev = {
    tasks: 0,
    subtasks: 0,
    lists: 0,
    tags: 0,
    totals: 0,
    attachments: 0,
    preferences: 0,
  };
  const openingWidgetListIds = new Set<string>();
  let prefWriteSeq = 0;
  let widgetWriteSeq = 0;
  let listSelectSeq = 0;
  let inFlightAllTasks: { rev: number; promise: Promise<void> } | null = null;

  const getDesiredTaskScopeListId = (st: AppState): string | null => {
    const activeWidget = st.activeWidget;
    if (
      activeWidget &&
      activeWidget.windowLabel !== "main" &&
      !st.isSearchOpen &&
      st.activeSmartView === null
    ) {
      return activeWidget.listId;
    }
    return null;
  };

  const ensureAllTasksLoaded = (): Promise<void> => {
    if (store.getState().tasksScopeListId === null) {
      return Promise.resolve();
    }
    if (inFlightAllTasks && inFlightAllTasks.rev === refreshRev.tasks) {
      return inFlightAllTasks.promise;
    }
    const targetRev = ++refreshRev.tasks;
    const promise = adapter
      .listTasks()
      .then((allTasks) => {
        const st = store.getState();
        if (targetRev === refreshRev.tasks && getDesiredTaskScopeListId(st) === null) {
          store.setState({ tasks: allTasks, tasksScopeListId: null });
        }
      })
      .catch((error) => {
        if (targetRev === refreshRev.tasks) {
          store.setState({ error: getErrorMessage(error) });
        }
      })
      .finally(() => {
        if (inFlightAllTasks?.rev === targetRev) {
          inFlightAllTasks = null;
        }
      });
    inFlightAllTasks = { rev: targetRev, promise };
    return promise;
  };

  const rescopeSecondaryWidgetToActiveList = () => {
    const st = store.getState();
    const desiredScope = getDesiredTaskScopeListId(st);
    if (desiredScope !== null) {
      // Clear in-flight full hydration handle without clobbering external refresh revisions.
      inFlightAllTasks = null;
      if (st.tasksScopeListId === null) {
        const scopedTasks = st.tasks.filter((t) => t.listId === desiredScope);
        store.setState({ tasks: scopedTasks, tasksScopeListId: desiredScope });
      }
    }
  };

  const store = createStore<AppState>((set, get) => ({
    lists: [],
    tasks: [],
    tasksScopeListId: null,
    subtasks: [],
    tags: [],
    taskTags: [],
    preferences: { ...DEFAULT_PREFERENCES },
    highlightedTaskId: null,
    draftBackgroundPreview: null,
    activeWidget: null,
    globalPreferences: { ...DEFAULT_PREFERENCES },
    shortcutStatus: null,
    quickCaptureShortcutStatus: null,
    clickThroughShortcutStatus: null,
    isLoading: true,
    error: null,
    widgetHydrationError: null,
    isSettingsOpen: false,
    isQuickSettingsOpen: false,
    settingsHighlightId: null,
    isFocusOpen: false,
    isShortcutsOpen: false,
    focusState: { ...DEFAULT_FOCUS_SNAPSHOT },
    focusStateReceivedAt: 0,
    pendingFocusReplacement: null,
    isFocusCommandInFlight: false,
    stopwatchState: { ...DEFAULT_STOPWATCH_SNAPSHOT },
    stopwatchReceivedAt: 0,
    taskTimeTotals: {},
    attachmentCounts: {},
    attachmentsTaskId: null,
    timeHistoryTaskId: null,
    timeHistory: null,
    pendingStopwatchSwitch: null,
    lastDeletedTimeEntry: null,
    settingsSection: "appearance",
    activeSmartView: null,
    isSearchOpen: false,
    searchQuery: "",
    searchFilter: "all",
    searchTagIds: [],
    searchTagMatchMode: "any",
    searchUntaggedOnly: false,
    searchHasSubtasksOnly: false,
    lastDeletedTask: null,
    lastDeletedTaskSubtasks: [],
    lastDeletedTaskTagIds: [],
    lastDeletedTaskAttachments: [],
    lastDeletedSubtask: null,
    addingSubtaskForTaskId: null,

    async initialize() {
      set({ isLoading: true, error: null, widgetHydrationError: null });
      const urlWidgetId = getUrlWidgetId();
      try {
        let activeWidget: DesktopWidget | null = null;
        if (isTauriRuntime()) {
          try {
            activeWidget = await invoke<DesktopWidget | null>("get_widget", {
              idOrLabel: urlWidgetId,
            });
          } catch (err) {
            if (urlWidgetId !== "main") {
              set({
                isLoading: false,
                widgetHydrationError: `Failed to load widget "${urlWidgetId}": ${getErrorMessage(err)}`,
              });
              return;
            }
            activeWidget = null;
          }
          if (urlWidgetId !== "main" && !activeWidget) {
            set({
              isLoading: false,
              widgetHydrationError: `Widget "${urlWidgetId}" could not be found or was removed.`,
            });
            return;
          }
        }
        const isSecondaryWidget =
          isTauriRuntime() && activeWidget !== null && activeWidget.windowLabel !== "main";
        const initialTaskScopeListId =
          isSecondaryWidget && activeWidget && !get().isSearchOpen && get().activeSmartView === null
            ? activeWidget.listId
            : null;
        const initTaskRev = ++refreshRev.tasks;
        const [
          lists,
          tasks,
          subtasks,
          tags,
          taskTags,
          globalPrefs,
          shortcutStatus,
          quickCaptureShortcutStatus,
          clickThroughShortcutStatus,
          focusState,
          stopwatchState,
          totalsList,
          attachmentRows,
        ] = await Promise.all([
          adapter.listLists(),
          adapter.listTasks(initialTaskScopeListId ?? undefined),
          adapter.listSubtasks(),
          adapter.listTags(),
          adapter.listTaskTags(),
          adapter.getPreferences(),
          isSecondaryWidget
            ? Promise.resolve(null)
            : adapter.getGlobalShortcutStatus().catch(() => null),
          isSecondaryWidget
            ? Promise.resolve(null)
            : adapter.getQuickCaptureShortcutStatus().catch(() => null),
          isTauriRuntime() && !isSecondaryWidget
            ? invoke<GlobalShortcutStatus>("get_click_through_shortcut_status").catch(() => null)
            : Promise.resolve(null),
          adapter.getFocusState().catch(() => ({ ...DEFAULT_FOCUS_SNAPSHOT })),
          adapter.getStopwatchState().catch(() => ({ ...DEFAULT_STOPWATCH_SNAPSHOT })),
          adapter.listTaskTimeTotals().catch(() => [] as TaskTimeTotal[]),
          isTauriRuntime()
            ? invoke<TaskAttachmentCount[]>("list_attachment_counts").catch(
                () => [] as TaskAttachmentCount[],
              )
            : Promise.resolve([] as TaskAttachmentCount[]),
        ]);
        const attachmentCounts: Record<string, number> = {};
        for (const row of attachmentRows) {
          attachmentCounts[row.taskId] = row.count;
        }
        const taskTimeTotals: Record<string, TaskTimeTotal> = {};
        for (const row of totalsList) {
          taskTimeTotals[row.taskId] = row;
        }
        const effectivePrefs = resolveEffectivePreferences(globalPrefs, activeWidget);
        const validSelected = lists.some((l) => l.id === effectivePrefs.selectedListId)
          ? effectivePrefs.selectedListId
          : (lists[0]?.id ?? "default");
        const normalizedPrefs =
          validSelected === effectivePrefs.selectedListId
            ? effectivePrefs
            : { ...effectivePrefs, selectedListId: validSelected };
        applyVisualPreferences(normalizedPrefs);
        set((state) => ({
          lists,
          tasks: initTaskRev === refreshRev.tasks ? tasks : state.tasks,
          tasksScopeListId:
            initTaskRev === refreshRev.tasks ? initialTaskScopeListId : state.tasksScopeListId,
          subtasks,
          tags,
          taskTags,
          globalPreferences: globalPrefs,
          activeWidget,
          preferences: normalizedPrefs,
          shortcutStatus,
          quickCaptureShortcutStatus,
          clickThroughShortcutStatus,
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          taskTimeTotals,
          attachmentCounts,
          isLoading: false,
        }));
      } catch (error) {
        set({ isLoading: false, error: getErrorMessage(error) });
      }
    },

    async selectList(listId: string) {
      if (!get().lists.some((l) => l.id === listId)) return;
      set({ activeSmartView: null });
      const activeWidget = get().activeWidget;
      if (isTauriRuntime() && activeWidget) {
        const selectSeq = ++listSelectSeq;
        try {
          const updatedWidget = await invoke<DesktopWidget>("update_widget", {
            input: { id: activeWidget.id, listId },
          });
          if (selectSeq !== listSelectSeq) return;
          const effective = resolveEffectivePreferences(get().globalPreferences, updatedWidget);
          applyVisualPreferences(effective);
          const isSecondary = updatedWidget.windowLabel !== "main";
          const currentScope = get().tasksScopeListId;
          if (isSecondary && !get().isSearchOpen && get().activeSmartView === null) {
            if (currentScope === null) {
              const scopedTasks = get().tasks.filter((t) => t.listId === listId);
              set({
                activeWidget: updatedWidget,
                preferences: effective,
                tasks: scopedTasks,
                tasksScopeListId: listId,
                error: null,
              });
              return;
            }
            if (currentScope !== listId) {
              const targetRev = ++refreshRev.tasks;
              const scopedTasks = await adapter.listTasks(listId);
              if (selectSeq !== listSelectSeq) return;
              set((state) => ({
                activeWidget: updatedWidget,
                preferences: effective,
                tasks: targetRev === refreshRev.tasks ? scopedTasks : state.tasks,
                tasksScopeListId: targetRev === refreshRev.tasks ? listId : state.tasksScopeListId,
                error: null,
              }));
              return;
            }
          }
          set({ activeWidget: updatedWidget, preferences: effective, error: null });
          return;
        } catch (error) {
          if (selectSeq === listSelectSeq) {
            set({ error: getErrorMessage(error) });
          }
          return;
        }
      }
      await get().updatePreferences({ selectedListId: listId });
    },

    selectSmartView(view: SmartViewId | null) {
      set({ activeSmartView: view, isSettingsOpen: false });
      if (view !== null) {
        void ensureAllTasksLoaded();
      } else {
        rescopeSecondaryWidgetToActiveList();
      }
    },

    clearHighlightedTask() {
      set({ highlightedTaskId: null });
    },

    async openListInNewWidget(listId: string) {
      const targetList = get().lists.find((l) => l.id === listId);
      if (!targetList) return null;
      if (openingWidgetListIds.has(listId)) return null;
      openingWidgetListIds.add(listId);
      try {
        if (!isTauriRuntime()) {
          await get().selectList(listId);
          return null;
        }
        const created = await invoke<DesktopWidget>("create_widget", {
          input: { listId: targetList.id, name: targetList.name },
        });
        set({ error: null });
        return created;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      } finally {
        openingWidgetListIds.delete(listId);
      }
    },

    async navigateToTask(taskId: string, listId: string) {
      set({
        activeSmartView: null,
        isSettingsOpen: false,
        isFocusOpen: false,
        isSearchOpen: false,
        searchQuery: "",
        searchFilter: "all",
        searchTagIds: [],
        searchUntaggedOnly: false,
        searchHasSubtasksOnly: false,
      });

      let targetTask = get().tasks.find((t) => t.id === taskId);
      if (!targetTask) {
        const targetRev = ++refreshRev.tasks;
        const refreshed = await adapter.listTasks();
        if (targetRev === refreshRev.tasks) {
          set({ tasks: refreshed, tasksScopeListId: null });
        }
        targetTask = refreshed.find((t) => t.id === taskId);
      }

      if (!targetTask) {
        rescopeSecondaryWidgetToActiveList();
        set({ highlightedTaskId: null, error: "That task was deleted." });
        return false;
      }

      const destListId = get().lists.some((l) => l.id === targetTask.listId)
        ? targetTask.listId
        : listId;
      await get().selectList(destListId);
      if (targetTask.completed && !get().preferences.showCompleted) {
        await get().updatePreferences({ showCompleted: true });
      }
      set({ highlightedTaskId: targetTask.id, error: null });
      return true;
    },

    openSearch() {
      set({ isSearchOpen: true, isSettingsOpen: false });
      void ensureAllTasksLoaded();
    },

    closeSearch() {
      set({
        isSearchOpen: false,
        searchQuery: "",
        searchFilter: "all",
        searchTagIds: [],
        searchUntaggedOnly: false,
        searchHasSubtasksOnly: false,
      });
      rescopeSecondaryWidgetToActiveList();
    },

    setSearchQuery(query: string) {
      set({ searchQuery: query });
    },

    setSearchFilter(filter: SearchFilter) {
      set({ searchFilter: filter });
    },

    async createList(name: string) {
      const trimmed = name.trim();
      if (!trimmed) return null;
      try {
        const created = await adapter.createList({ name: trimmed });
        set((state) => ({ lists: [...state.lists, created], error: null }));
        await get().selectList(created.id);
        return created;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    async renameList(id: string, name: string) {
      const trimmed = name.trim();
      if (!trimmed) return false;
      try {
        const updated = await adapter.renameList({ id, name: trimmed });
        set((state) => ({
          lists: state.lists.map((l) => (l.id === id ? updated : l)),
          error: null,
        }));
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async deleteList(id: string) {
      try {
        const remaining = await adapter.deleteList(id);
        const currentSelected = get().preferences.selectedListId;
        const nextSelected = remaining.some((l) => l.id === currentSelected)
          ? currentSelected
          : (remaining[0]?.id ?? "default");
        set((state) => ({
          lists: remaining,
          tasks: state.tasks.filter((t) => t.listId !== id),
          error: null,
        }));
        if (nextSelected !== currentSelected) {
          await get().selectList(nextSelected);
        }
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async addTask(title: string, options?: AddTaskOptions) {
      const trimmed = title.trim();
      if (!trimmed) return false;
      const defaults = resolveTaskCreationDefaults({
        lists: get().lists,
        selectedListId: get().preferences.selectedListId,
        activeSmartView: get().activeSmartView,
        explicitListId: options?.listId ?? null,
        explicitDueDate: options?.dueDate,
      });
      const listId = defaults.listId;
      try {
        const created = await adapter.createTask({
          listId,
          title: trimmed,
          priority: options?.priority,
          dueDate: defaults.dueDate,
          reminderAt: options?.reminderAt,
          recurrenceRule: options?.recurrenceRule,
          tagNames: options?.tagNames,
        });
        let nextTags = get().tags;
        let nextLinks = get().taskTags;
        if (options?.tagNames && options.tagNames.length > 0) {
          [nextTags, nextLinks] = await Promise.all([adapter.listTags(), adapter.listTaskTags()]);
        }
        set((state) => ({
          tasks: state.tasks.some((t) => t.id === created.id)
            ? state.tasks
            : [...state.tasks, created],
          tags: nextTags,
          taskTags: nextLinks,
          error: null,
        }));
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async toggleTask(id: string) {
      const target = get().tasks.find((task) => task.id === id);
      if (!target) return;
      await get().updateTaskDetails({ id, completed: !target.completed });
    },

    async updateTaskDetails(input: UpdateTaskInput) {
      try {
        const outcome = await adapter.updateTask(input);
        const refreshedSubtasks = outcome.nextOccurrence ? await adapter.listSubtasks() : null;
        const refreshedLinks = outcome.nextOccurrence ? await adapter.listTaskTags() : null;
        set((state) => {
          const updatedList = state.tasks.map((task) =>
            task.id === input.id ? outcome.task : task,
          );
          if (
            outcome.nextOccurrence &&
            !updatedList.some((t) => t.id === outcome.nextOccurrence?.id)
          ) {
            updatedList.push(outcome.nextOccurrence);
          }
          return {
            tasks: updatedList,
            subtasks: refreshedSubtasks ?? state.subtasks,
            taskTags: refreshedLinks ?? state.taskTags,
            error: null,
          };
        });
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async renameTask(id: string, title: string) {
      const trimmed = title.trim();
      if (!trimmed) return false;
      return get().updateTaskDetails({ id, title: trimmed });
    },

    async setTaskPriority(id: string, priority: TaskPriority) {
      await get().updateTaskDetails({ id, priority });
    },

    async setTaskDueDate(id: string, dueDate: string | null) {
      if (dueDate === null) {
        await get().updateTaskDetails({ id, clearDueDate: true });
      } else {
        await get().updateTaskDetails({ id, dueDate });
      }
    },

    async setTaskReminder(id: string, reminderAt: number | null) {
      if (reminderAt === null) {
        await get().updateTaskDetails({ id, clearReminderAt: true });
      } else {
        await get().updateTaskDetails({ id, reminderAt });
      }
    },

    async setTaskRecurrence(id: string, rule: RecurrenceRule | null) {
      if (rule === null) {
        await get().updateTaskDetails({ id, clearRecurrenceRule: true });
      } else {
        await get().updateTaskDetails({ id, recurrenceRule: rule });
      }
    },

    async duplicateTask(id: string) {
      const target = get().tasks.find((t) => t.id === id);
      if (!target) return;
      try {
        const created = await adapter.createTask({
          listId: target.listId,
          title: target.title,
          priority: target.priority,
          dueDate: target.dueDate,
          reminderAt: target.reminderAt,
          recurrenceRule: target.recurrenceRule,
        });
        const sourceSubtasks = get()
          .subtasks.filter((s) => s.taskId === target.id)
          .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
        const clonedSubtasks: Subtask[] = [];
        for (const sub of sourceSubtasks) {
          const cloned = await adapter.createSubtask({ taskId: created.id, title: sub.title });
          if (sub.completed) {
            const done = await adapter.updateSubtask({ id: cloned.id, completed: true });
            clonedSubtasks.push(done);
          } else {
            clonedSubtasks.push(cloned);
          }
        }
        set((state) => ({
          tasks: [...state.tasks, created],
          subtasks: [...state.subtasks, ...clonedSubtasks],
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async moveTaskToList(taskId: string, targetListId: string) {
      try {
        const updatedTasks = await adapter.moveTaskToList(taskId, targetListId);
        set({ tasks: updatedTasks, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async removeTask(id: string) {
      const deleted = get().tasks.find((task) => task.id === id) ?? null;
      const deletedSubs = get().subtasks.filter((s) => s.taskId === id);
      const deletedTagIds = get()
        .taskTags.filter((l) => l.taskId === id)
        .map((l) => l.tagId);
      const hasAttachments = (get().attachmentCounts[id] ?? 0) > 0;
      let deletedAttachments: TaskAttachment[] = [];
      if (hasAttachments && isTauriRuntime()) {
        try {
          deletedAttachments = await invoke<TaskAttachment[]>("list_attachments", { taskId: id });
        } catch {
          deletedAttachments = [];
        }
      }
      try {
        await adapter.deleteTask(id);
        const refreshedTags = deletedTagIds.length > 0 ? await adapter.listTags() : get().tags;
        set((state) => {
          const nextCounts = Object.fromEntries(
            Object.entries(state.attachmentCounts).filter(([key]) => key !== id),
          );
          return {
            tasks: state.tasks.filter((task) => task.id !== id),
            subtasks: state.subtasks.filter((s) => s.taskId !== id),
            taskTags: state.taskTags.filter((l) => l.taskId !== id),
            tags: refreshedTags,
            attachmentCounts: nextCounts,
            lastDeletedTask: deleted,
            lastDeletedTaskSubtasks: deletedSubs,
            lastDeletedTaskTagIds: deletedTagIds,
            lastDeletedTaskAttachments: deletedAttachments,
            addingSubtaskForTaskId:
              state.addingSubtaskForTaskId === id ? null : state.addingSubtaskForTaskId,
            attachmentsTaskId: state.attachmentsTaskId === id ? null : state.attachmentsTaskId,
            error: null,
          };
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async removeFutureOccurrences(id: string) {
      try {
        const remaining = await adapter.deleteFutureOccurrences(id);
        const remainingIds = new Set(remaining.map((t) => t.id));
        set((state) => ({
          tasks: remaining,
          subtasks: state.subtasks.filter((s) => remainingIds.has(s.taskId)),
          lastDeletedTask: null,
          lastDeletedTaskSubtasks: [],
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async undoDelete() {
      const target = get().lastDeletedTask;
      if (!target) return;
      const savedSubs = get().lastDeletedTaskSubtasks;
      const savedTagIds = get().lastDeletedTaskTagIds;
      const savedAttachments = get().lastDeletedTaskAttachments;
      try {
        const restored = await adapter.restoreTask(
          target,
          savedSubs,
          savedTagIds,
          savedAttachments,
        );
        const [subtasks, taskTags, tags] = await Promise.all([
          adapter.listSubtasks(),
          adapter.listTaskTags(),
          adapter.listTags(),
        ]);
        set({
          tasks: restored,
          subtasks,
          taskTags,
          tags,
          lastDeletedTask: null,
          lastDeletedTaskSubtasks: [],
          lastDeletedTaskTagIds: [],
          lastDeletedTaskAttachments: [],
          error: null,
        });
        await get().refreshAttachmentCounts();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    dismissUndo() {
      set({
        lastDeletedTask: null,
        lastDeletedTaskSubtasks: [],
        lastDeletedTaskTagIds: [],
        lastDeletedTaskAttachments: [],
      });
    },

    async startAddingSubtask(taskId: string) {
      const expanded = get().preferences.expandedTaskIds;
      set({ addingSubtaskForTaskId: taskId });
      if (!expanded.includes(taskId)) {
        await get().updatePreferences({ expandedTaskIds: [...expanded, taskId] });
      }
    },

    stopAddingSubtask() {
      set({ addingSubtaskForTaskId: null });
    },

    async toggleTaskExpanded(taskId: string) {
      const current = get().preferences.expandedTaskIds;
      const next = current.includes(taskId)
        ? current.filter((id) => id !== taskId)
        : [...current, taskId];
      await get().updatePreferences({ expandedTaskIds: next });
    },

    async addSubtask(taskId: string, title: string) {
      const normalized = title.trim().replace(/\s+/g, " ");
      if (!normalized) return false;
      try {
        const created = await adapter.createSubtask({ taskId, title: normalized });
        const expanded = get().preferences.expandedTaskIds;
        set((state) => ({ subtasks: [...state.subtasks, created], error: null }));
        if (!expanded.includes(taskId)) {
          await get().updatePreferences({ expandedTaskIds: [...expanded, taskId] });
        }
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async renameSubtask(id: string, title: string) {
      const normalized = title.trim().replace(/\s+/g, " ");
      if (!normalized) return false;
      try {
        const updated = await adapter.updateSubtask({ id, title: normalized });
        set((state) => ({
          subtasks: state.subtasks.map((s) => (s.id === id ? updated : s)),
          error: null,
        }));
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async toggleSubtask(id: string) {
      const target = get().subtasks.find((s) => s.id === id);
      if (!target) return;
      try {
        const outcome = await adapter.toggleSubtask(id, !target.completed);
        let nextTasks = get().tasks;
        if (outcome.parentTask) {
          nextTasks = nextTasks.map((t) =>
            t.id === outcome.parentTask?.id ? outcome.parentTask : t,
          );
        }
        if (outcome.nextOccurrence) {
          const exists = nextTasks.some((t) => t.id === outcome.nextOccurrence?.id);
          if (!exists) {
            nextTasks = [...nextTasks, outcome.nextOccurrence];
          }
          const refreshedSubtasks = await adapter.listSubtasks();
          set({ tasks: nextTasks, subtasks: refreshedSubtasks, error: null });
          return;
        }
        set((state) => ({
          tasks: nextTasks,
          subtasks: state.subtasks.map((s) => (s.id === id ? outcome.subtask : s)),
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async removeSubtask(id: string) {
      try {
        const deleted = await adapter.deleteSubtask(id);
        const remaining = await adapter.listSubtasks(deleted.taskId);
        set((state) => ({
          subtasks: [...state.subtasks.filter((s) => s.taskId !== deleted.taskId), ...remaining],
          lastDeletedSubtask: deleted,
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async undoDeleteSubtask() {
      const target = get().lastDeletedSubtask;
      if (!target) return;
      try {
        const restored = await adapter.restoreSubtask(target);
        set((state) => ({
          subtasks: [...state.subtasks.filter((s) => s.taskId !== target.taskId), ...restored],
          lastDeletedSubtask: null,
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    dismissUndoSubtask() {
      set({ lastDeletedSubtask: null });
    },

    async moveSubtask(taskId: string, subtaskId: string, direction: "up" | "down") {
      const siblings = get()
        .subtasks.filter((s) => s.taskId === taskId)
        .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
      const index = siblings.findIndex((s) => s.id === subtaskId);
      if (index === -1) return;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= siblings.length) return;
      const reordered = [...siblings];
      const [moved] = reordered.splice(index, 1);
      if (!moved) return;
      reordered.splice(targetIndex, 0, moved);
      await get().reorderSubtaskIds(
        taskId,
        reordered.map((s) => s.id),
      );
    },

    async reorderSubtaskIds(taskId: string, orderedIds: string[]) {
      try {
        const saved = await adapter.reorderSubtasks({ taskId, orderedIds });
        set((state) => ({
          subtasks: [...state.subtasks.filter((s) => s.taskId !== taskId), ...saved],
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async createTag(name: string, color?: TagColor) {
      try {
        const created = await adapter.createTag({ name, color });
        const tags = await adapter.listTags();
        set({ tags, error: null });
        return created;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    async updateTag(id: string, name?: string, color?: TagColor) {
      try {
        await adapter.updateTag({ id, name, color });
        const tags = await adapter.listTags();
        set({ tags, error: null });
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async deleteTag(id: string) {
      try {
        await adapter.deleteTag(id);
        const [tags, taskTags] = await Promise.all([adapter.listTags(), adapter.listTaskTags()]);
        set((state) => ({
          tags,
          taskTags,
          searchTagIds: state.searchTagIds.filter((tid) => tid !== id),
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async setTaskTags(taskId: string, tagIds: string[]) {
      try {
        const taskTags = await adapter.setTaskTags({ taskId, tagIds });
        const tags = await adapter.listTags();
        set({ taskTags, tags, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    clickTagFilter(tagId: string) {
      set({
        isSettingsOpen: false,
        isSearchOpen: true,
        searchTagIds: [tagId],
        searchUntaggedOnly: false,
      });
    },

    toggleSearchTag(tagId: string) {
      set((state) => {
        const exists = state.searchTagIds.includes(tagId);
        return {
          searchUntaggedOnly: false,
          searchTagIds: exists
            ? state.searchTagIds.filter((id) => id !== tagId)
            : [...state.searchTagIds, tagId],
        };
      });
    },

    setSearchTagMatchMode(mode: "any" | "all") {
      set({ searchTagMatchMode: mode });
    },

    setSearchUntaggedOnly(enabled: boolean) {
      set({ searchUntaggedOnly: enabled, searchTagIds: enabled ? [] : get().searchTagIds });
    },

    setSearchHasSubtasksOnly(enabled: boolean) {
      set({ searchHasSubtasksOnly: enabled });
    },

    clearSearchFilters() {
      set({
        searchQuery: "",
        searchFilter: "all",
        searchTagIds: [],
        searchUntaggedOnly: false,
        searchHasSubtasksOnly: false,
      });
    },

    async clearCompleted() {
      const listId = get().preferences.selectedListId;
      try {
        const remaining = await adapter.clearCompletedTasks(listId);
        set({ tasks: remaining, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async moveTask(id: string, direction: "up" | "down") {
      const listId = get().preferences.selectedListId;
      const listTasks = get().tasks.filter((task) => task.listId === listId);
      const index = listTasks.findIndex((task) => task.id === id);
      if (index === -1) return;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= listTasks.length) return;

      const reordered = [...listTasks];
      const moved = reordered[index];
      const swapped = reordered[targetIndex];
      if (!moved || !swapped) return;
      reordered[index] = swapped;
      reordered[targetIndex] = moved;

      await get().reorderTaskIds(reordered.map((task) => task.id));
    },

    async reorderTaskIds(orderedIds: string[]) {
      const listId = get().preferences.selectedListId;
      try {
        const saved = await adapter.reorderTasks(listId, orderedIds);
        set({ tasks: saved, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async updatePreferences(input: UpdatePreferencesInput) {
      const seq = ++prefWriteSeq;
      try {
        const updated = await adapter.updatePreferences(input);
        if (seq !== prefWriteSeq) {
          return;
        }
        const effective = resolveEffectivePreferences(updated, get().activeWidget);
        applyVisualPreferences(effective);
        const shortcutChanged =
          input.globalShortcut !== undefined || input.globalShortcutEnabled !== undefined;
        const qcShortcutChanged =
          input.quickCaptureShortcut !== undefined || input.quickCaptureEnabled !== undefined;
        const ctShortcutChanged =
          input.clickThroughRecoveryShortcut !== undefined ||
          input.clickThroughRecoveryShortcutEnabled !== undefined;
        const shortcutStatus = shortcutChanged
          ? await adapter.getGlobalShortcutStatus().catch(() => get().shortcutStatus)
          : get().shortcutStatus;
        const quickCaptureShortcutStatus = qcShortcutChanged
          ? await adapter
              .getQuickCaptureShortcutStatus()
              .catch(() => get().quickCaptureShortcutStatus)
          : get().quickCaptureShortcutStatus;
        const clickThroughShortcutStatus =
          ctShortcutChanged && isTauriRuntime()
            ? await invoke<GlobalShortcutStatus>("get_click_through_shortcut_status").catch(
                () => get().clickThroughShortcutStatus,
              )
            : get().clickThroughShortcutStatus;
        set({
          globalPreferences: updated,
          preferences: effective,
          shortcutStatus,
          quickCaptureShortcutStatus,
          clickThroughShortcutStatus,
          error: null,
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async togglePin() {
      const current = get().preferences.alwaysOnTop;
      await get().setWindowMode(current ? "normal" : "always_on_top");
    },

    setActiveWidgetContext(widget: DesktopWidget) {
      const globalPrefs = get().globalPreferences;
      const effective = resolveEffectivePreferences(globalPrefs, widget);
      applyVisualPreferences(effective);
      set({
        activeWidget: widget,
        preferences: effective,
      });
    },

    async updateWidget(input: UpdateWidgetInput) {
      const seq = ++widgetWriteSeq;
      try {
        let updated: DesktopWidget | null = null;
        if (isTauriRuntime()) {
          updated = await invoke<DesktopWidget>("update_widget", { input });
        } else {
          const currentActive = get().activeWidget;
          if (currentActive && currentActive.id === input.id) {
            updated = {
              ...currentActive,
              ...(input.name !== undefined ? { name: input.name } : {}),
              ...(input.alwaysOnTop !== undefined ? { alwaysOnTop: input.alwaysOnTop } : {}),
              ...(input.windowMode !== undefined ? { windowMode: input.windowMode } : {}),
              ...(input.showCompleted !== undefined ? { showCompleted: input.showCompleted } : {}),
              ...(input.clearThemeOverride
                ? { themeOverride: null }
                : input.themeOverride !== undefined
                  ? { themeOverride: input.themeOverride }
                  : {}),
              ...(input.clearAccentOverride
                ? { accentOverride: null }
                : input.accentOverride !== undefined
                  ? { accentOverride: input.accentOverride }
                  : {}),
              ...(input.clearOpacityOverride
                ? { opacityOverride: null }
                : input.opacityOverride !== undefined
                  ? { opacityOverride: input.opacityOverride }
                  : {}),
              ...(input.clearBackgroundConfig
                ? { backgroundConfig: null }
                : input.backgroundConfig !== undefined
                  ? { backgroundConfig: input.backgroundConfig }
                  : {}),
              updatedAt: Date.now(),
            };
          }
        }
        if (seq !== widgetWriteSeq) {
          return;
        }
        const currentActive = get().activeWidget;
        if (updated && currentActive && currentActive.id === updated.id) {
          const effective = resolveEffectivePreferences(get().globalPreferences, updated);
          applyVisualPreferences(effective);
          set({ activeWidget: updated, preferences: effective, error: null });
        } else {
          set({ error: null });
        }
      } catch (err) {
        set({ error: getErrorMessage(err) });
      }
    },

    async setWindowMode(mode: WindowMode) {
      const activeWidget = get().activeWidget;
      if (isTauriRuntime() && activeWidget) {
        try {
          const updatedWidget = await invoke<DesktopWidget>("update_widget", {
            input: {
              id: activeWidget.id,
              windowMode: mode,
              alwaysOnTop: mode === "always_on_top",
            },
          });
          const effective = resolveEffectivePreferences(get().globalPreferences, updatedWidget);
          applyVisualPreferences(effective);
          set({ activeWidget: updatedWidget, preferences: effective, error: null });
          return;
        } catch (error) {
          set({ error: getErrorMessage(error) });
          return;
        }
      }
      await get().updatePreferences({ alwaysOnTop: mode === "always_on_top" });
    },

    setDraftBackgroundPreview(config) {
      set({ draftBackgroundPreview: config });
      get().setDirtySource("background-draft", config !== null);
    },

    setDirtySource(key, active) {
      const prevMap =
        (get() as unknown as { dirtySources?: Record<string, boolean> }).dirtySources ?? {};
      const wasDirty = Object.keys(prevMap).length > 0;
      const hasKey = Boolean(prevMap[key]);
      if (hasKey === active) return;
      const nextMap = active
        ? { ...prevMap, [key]: true }
        : Object.fromEntries(Object.entries(prevMap).filter(([k]) => k !== key));
      const isDirty = Object.keys(nextMap).length > 0;
      set({ dirtySources: nextMap } as Partial<AppState>);
      if (wasDirty !== isDirty && isTauriRuntime()) {
        void invoke("set_widget_dirty_state", { dirty: isDirty }).catch(() => {});
      }
    },

    async setActiveWidgetBackground(config) {
      const activeWidget = get().activeWidget;
      if (!activeWidget) {
        return false;
      }
      if (!isTauriRuntime()) {
        const updatedWidget = { ...activeWidget, backgroundConfig: config };
        set({
          activeWidget: updatedWidget,
          draftBackgroundPreview: null,
          error: null,
        });
        return true;
      }
      try {
        const updatedWidget = await invoke<DesktopWidget>("update_widget", {
          input: config
            ? { id: activeWidget.id, backgroundConfig: config }
            : { id: activeWidget.id, clearBackgroundConfig: true },
        });
        set({
          activeWidget: updatedWidget,
          draftBackgroundPreview: null,
          error: null,
        });
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async applyBackgroundToAllWidgets(config) {
      if (!isTauriRuntime()) {
        const nextPrefs = await adapter.updatePreferences(
          config ? { backgroundConfig: config } : { clearBackgroundConfig: true },
        );
        const currentActive = get().activeWidget;
        const nextActive = currentActive ? { ...currentActive, backgroundConfig: null } : null;
        set({
          globalPreferences: nextPrefs,
          preferences: resolveEffectivePreferences(nextPrefs, nextActive),
          activeWidget: nextActive,
          draftBackgroundPreview: null,
          error: null,
        });
        return true;
      }
      try {
        const result = await invoke<{
          preferences: AppPreferences;
          widgets: DesktopWidget[];
        }>("apply_background_to_all_widgets", {
          config,
        });
        const nextActive =
          result.widgets.find((w) => w.id === get().activeWidget?.id) ?? get().activeWidget;
        set({
          globalPreferences: result.preferences,
          preferences: resolveEffectivePreferences(result.preferences, nextActive),
          activeWidget: nextActive ?? null,
          draftBackgroundPreview: null,
          error: null,
        });
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async setClickThrough(enabled: boolean) {
      const activeWidget = get().activeWidget;
      if (enabled && get().isSettingsOpen) {
        set({ error: "Close Settings before enabling click-through." });
        return;
      }
      if (!isTauriRuntime() || !activeWidget) return;
      try {
        const updatedWidget = await invoke<DesktopWidget>("update_widget", {
          input: { id: activeWidget.id, clickThrough: enabled },
        });
        const effective = resolveEffectivePreferences(get().globalPreferences, updatedWidget);
        applyVisualPreferences(effective);
        set({ activeWidget: updatedWidget, preferences: effective, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async retryGlobalShortcut() {
      try {
        const shortcutStatus = await adapter.retryGlobalShortcut();
        set({ shortcutStatus, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async retryQuickCaptureShortcut() {
      try {
        const quickCaptureShortcutStatus = await adapter.retryQuickCaptureShortcut();
        set({ quickCaptureShortcutStatus, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async retryClickThroughShortcut() {
      if (!isTauriRuntime()) return;
      try {
        const clickThroughShortcutStatus = await invoke<GlobalShortcutStatus>(
          "retry_click_through_shortcut",
        );
        set({ clickThroughShortcutStatus, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async openQuickCapture() {
      try {
        await adapter.openQuickCapture();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async refreshFromExternalEvent(scope: string) {
      try {
        const tokens = new Set(
          scope
            .split(/[+,\s]+/)
            .map((t) => t.trim())
            .filter(Boolean),
        );
        const hasTasks = tokens.has("tasks");
        const hasSubtasks = tokens.has("subtasks");
        const hasBackup = tokens.has("backup");
        const needTasks = hasTasks || hasBackup;
        const needSubtasks = hasTasks || hasSubtasks || hasBackup;
        const needLists = tokens.has("lists") || hasBackup;
        const needTags = tokens.has("tags") || hasBackup;
        const needTotals = hasTasks || tokens.has("time") || tokens.has("focus") || hasBackup;
        const needAttachments = tokens.has("attachments") || hasTasks || hasBackup;
        const needPrefs = tokens.has("preferences") || hasBackup;

        const myRev = {
          tasks: needTasks ? ++refreshRev.tasks : 0,
          subtasks: needSubtasks ? ++refreshRev.subtasks : 0,
          lists: needLists ? ++refreshRev.lists : 0,
          tags: needTags ? ++refreshRev.tags : 0,
          totals: needTotals ? ++refreshRev.totals : 0,
          attachments: needAttachments ? ++refreshRev.attachments : 0,
          preferences: needPrefs ? ++refreshRev.preferences : 0,
        };

        const jobs: Promise<void>[] = [];

        if (needTasks) {
          const requestedScopeListId = getDesiredTaskScopeListId(get());
          jobs.push(
            adapter.listTasks(requestedScopeListId ?? undefined).then((tasks) => {
              if (myRev.tasks !== refreshRev.tasks) return;
              const desiredScopeListId = getDesiredTaskScopeListId(get());
              if (
                requestedScopeListId !== desiredScopeListId &&
                !(requestedScopeListId === null && desiredScopeListId !== null)
              ) {
                return;
              }
              const nextTasks =
                requestedScopeListId === null && desiredScopeListId !== null
                  ? tasks.filter((t) => t.listId === desiredScopeListId)
                  : tasks;
              const openTaskId = get().attachmentsTaskId;
              const taskStillExists =
                openTaskId === null || nextTasks.some((task) => task.id === openTaskId);
              set({
                tasks: nextTasks,
                tasksScopeListId: desiredScopeListId,
                attachmentsTaskId: taskStillExists ? openTaskId : null,
              });
            }),
          );
        }
        if (needSubtasks) {
          jobs.push(
            adapter.listSubtasks().then((subtasks) => {
              if (myRev.subtasks === refreshRev.subtasks) {
                set({ subtasks });
              }
            }),
          );
        }
        if (needLists) {
          jobs.push(
            adapter.listLists().then((lists) => {
              if (myRev.lists === refreshRev.lists) {
                set({ lists });
              }
            }),
          );
        }
        if (needTags) {
          jobs.push(
            Promise.all([adapter.listTags(), adapter.listTaskTags()]).then(([tags, taskTags]) => {
              if (myRev.tags === refreshRev.tags) {
                set({ tags, taskTags });
              }
            }),
          );
        }
        if (needTotals) {
          jobs.push(
            adapter
              .listTaskTimeTotals()
              .then((totalsList) => {
                if (myRev.totals !== refreshRev.totals) return;
                const nextTotals: Record<string, TaskTimeTotal> = {};
                for (const row of totalsList) {
                  nextTotals[row.taskId] = row;
                }
                set({ taskTimeTotals: nextTotals });
              })
              .catch(() => {
                // Keep previous totals on transient read error.
              }),
          );
          const openHistoryId = get().timeHistoryTaskId;
          if (openHistoryId) {
            jobs.push(
              adapter
                .getTaskTimeHistory(openHistoryId)
                .then((timeHistory) => {
                  if (
                    myRev.totals === refreshRev.totals &&
                    get().timeHistoryTaskId === openHistoryId
                  ) {
                    set({ timeHistory });
                  }
                })
                .catch(() => {}),
            );
          }
        }
        if (needAttachments && isTauriRuntime()) {
          jobs.push(
            invoke<TaskAttachmentCount[]>("list_attachment_counts")
              .then((rows) => {
                if (myRev.attachments !== refreshRev.attachments) return;
                const nextCounts: Record<string, number> = {};
                for (const row of rows) {
                  nextCounts[row.taskId] = row.count;
                }
                set({ attachmentCounts: nextCounts });
              })
              .catch(() => {
                // Keep previous counts on transient read error.
              }),
          );
        }
        if (needPrefs) {
          jobs.push(
            adapter.getPreferences().then((globalPrefs) => {
              if (myRev.preferences !== refreshRev.preferences) return;
              const effective = resolveEffectivePreferences(globalPrefs, get().activeWidget);
              applyVisualPreferences(effective);
              set({ globalPreferences: globalPrefs, preferences: effective });
            }),
          );
        }

        await Promise.all(jobs);
      } catch {
        // Ignore transient background refresh failures; next interaction will retry.
      }
    },

    async refreshActiveWidget() {
      if (!isTauriRuntime()) return;
      const urlWidgetId = getUrlWidgetId();
      try {
        const widget = await invoke<DesktopWidget | null>("get_widget", {
          idOrLabel: urlWidgetId,
        });
        if (!widget) {
          if (urlWidgetId !== "main") {
            set({
              widgetHydrationError: `Widget "${urlWidgetId}" was removed or is no longer available.`,
            });
          }
          return;
        }
        const effective = resolveEffectivePreferences(get().globalPreferences, widget);
        const validList = get().lists.some((l) => l.id === effective.selectedListId)
          ? effective.selectedListId
          : (get().lists[0]?.id ?? "default");
        const normalized = { ...effective, selectedListId: validList };
        applyVisualPreferences(normalized);
        set({ activeWidget: widget, preferences: normalized, widgetHydrationError: null });
      } catch {
        // Ignore transient refresh failures.
      }
    },

    async resetAppearance() {
      await get().updatePreferences({
        theme: DEFAULT_PREFERENCES.theme,
        themePreset: DEFAULT_PREFERENCES.themePreset,
        accentColor: DEFAULT_PREFERENCES.accentColor,
        clearCustomAccentColor: true,
        opacity: DEFAULT_PREFERENCES.opacity,
        backgroundMaterial: DEFAULT_PREFERENCES.backgroundMaterial,
        cornerRadius: DEFAULT_PREFERENCES.cornerRadius,
        fontFamily: DEFAULT_PREFERENCES.fontFamily,
        fontSize: DEFAULT_PREFERENCES.fontSize,
        taskDensity: DEFAULT_PREFERENCES.taskDensity,
        reduceMotion: DEFAULT_PREFERENCES.reduceMotion,
      });
    },

    setSettingsSection(section: SettingsSection) {
      set({ settingsSection: section, draftBackgroundPreview: null });
    },

    async getNotificationPermissionState() {
      try {
        return await adapter.getNotificationPermissionState();
      } catch {
        return "unsupported";
      }
    },

    async getNotificationDiagnostics() {
      try {
        return await adapter.getNotificationDiagnostics();
      } catch {
        return {
          status: "unknown",
          permissionState: "unsupported",
          windowsGlobalEnabled: null,
          windowsAppEnabled: null,
          restrictionReason: null,
          canOpenSystemSettings: false,
        };
      }
    },

    async openSystemNotificationSettings() {
      await adapter.openSystemNotificationSettings();
    },

    async sendTestNotification() {
      await adapter.sendTestNotification();
    },

    toggleSettings() {
      set((state) => ({
        isSettingsOpen: !state.isSettingsOpen,
        isQuickSettingsOpen: false,
        isFocusOpen: false,
        isShortcutsOpen: false,
        draftBackgroundPreview: state.isSettingsOpen ? null : state.draftBackgroundPreview,
      }));
    },

    openQuickSettings() {
      set({
        isQuickSettingsOpen: true,
        isShortcutsOpen: false,
      });
    },

    closeQuickSettings() {
      set({ isQuickSettingsOpen: false });
    },

    toggleQuickSettings() {
      set((state) => ({
        isQuickSettingsOpen: !state.isQuickSettingsOpen,
        isShortcutsOpen: false,
      }));
    },

    setSettingsHighlightId(id: string | null) {
      set({ settingsHighlightId: id });
    },

    async openFullSettings(section?: SettingsSection, highlightId?: string | null) {
      const targetSection = section ?? get().settingsSection;
      set({
        isQuickSettingsOpen: false,
        isFocusOpen: false,
        isShortcutsOpen: false,
        settingsSection: targetSection,
        settingsHighlightId: highlightId ?? null,
      });
      if (isTauriRuntime()) {
        const widgetId = get().activeWidget?.id ?? getUrlWidgetId();
        await adapter.openSettingsWindow(widgetId, targetSection);
      } else {
        set({ isSettingsOpen: true });
      }
    },

    openSettingsSection(section: SettingsSection) {
      set({
        isQuickSettingsOpen: false,
        isFocusOpen: false,
        isShortcutsOpen: false,
        settingsSection: section,
      });
      if (isTauriRuntime()) {
        const widgetId = get().activeWidget?.id ?? getUrlWidgetId();
        void adapter.openSettingsWindow(widgetId, section);
      } else {
        set({ isSettingsOpen: true });
      }
    },

    openShortcuts() {
      set({
        isShortcutsOpen: true,
        isSettingsOpen: false,
        isFocusOpen: false,
      });
    },

    closeShortcuts() {
      set({ isShortcutsOpen: false });
    },

    openFocus() {
      set({ isFocusOpen: true, isSettingsOpen: false, isShortcutsOpen: false });
      void get().refreshFocusState();
    },

    closeFocus() {
      set({ isFocusOpen: false, pendingFocusReplacement: null });
    },

    receiveFocusEvent(snapshot: FocusTimerSnapshot) {
      const current = get().focusState;
      // Ignore strictly out-of-order push events for the same active session.
      if (
        snapshot.serverTimeMs > 0 &&
        current.serverTimeMs > 0 &&
        snapshot.activeSessionId === current.activeSessionId &&
        snapshot.serverTimeMs < current.serverTimeMs
      ) {
        return;
      }
      const sessionChanged =
        snapshot.activeSessionId !== current.activeSessionId ||
        snapshot.status !== current.status ||
        snapshot.completedFocusCount !== current.completedFocusCount;
      set({
        focusState: snapshot,
        focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
      });
      if (sessionChanged) {
        void get().refreshTimeTotals();
      }
    },

    async refreshFocusState() {
      try {
        const focusState = await adapter.getFocusState();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
        });
      } catch {
        // Keep last known snapshot on transient IPC failure.
      }
    },

    async startFocus(input?: StartFocusInput) {
      if (get().isFocusCommandInFlight) return;
      const current = get().focusState;
      const isActive = current.status === "running" || current.status === "paused";

      if (isActive && input?.taskId) {
        if (input.taskId === current.taskId) {
          // Clicking Start Focus on the already active task simply reopens its timer.
          set({ isFocusOpen: true, isSettingsOpen: false, pendingFocusReplacement: null });
          return;
        }
        // Switching to a different task asks for confirmation before replacing the session.
        set({
          isFocusOpen: true,
          isSettingsOpen: false,
          pendingFocusReplacement: input,
        });
        return;
      }

      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.startFocus(input);
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          isFocusOpen: true,
          isSettingsOpen: false,
          pendingFocusReplacement: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async confirmFocusReplacement() {
      const pending = get().pendingFocusReplacement;
      if (!pending || get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.startFocus(pending);
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          isFocusOpen: true,
          isSettingsOpen: false,
          pendingFocusReplacement: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    cancelFocusReplacement() {
      set({ pendingFocusReplacement: null });
    },

    async pauseFocus() {
      if (get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.pauseFocus();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          error: null,
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async resumeFocus() {
      if (get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.resumeFocus();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          error: null,
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async restartFocus() {
      if (get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.restartFocus();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          pendingFocusReplacement: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async skipFocus() {
      if (get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.skipFocus();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          pendingFocusReplacement: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async endFocus() {
      if (get().isFocusCommandInFlight) return;
      set({ isFocusCommandInFlight: true });
      try {
        const focusState = await adapter.endFocus();
        set({
          focusState,
          focusStateReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          pendingFocusReplacement: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      } finally {
        set({ isFocusCommandInFlight: false });
      }
    },

    async resetFocusPreferences() {
      await get().updatePreferences({
        focusDurationMinutes: DEFAULT_PREFERENCES.focusDurationMinutes,
        shortBreakMinutes: DEFAULT_PREFERENCES.shortBreakMinutes,
        longBreakMinutes: DEFAULT_PREFERENCES.longBreakMinutes,
        sessionsBeforeLongBreak: DEFAULT_PREFERENCES.sessionsBeforeLongBreak,
        focusAutoStartBreaks: DEFAULT_PREFERENCES.focusAutoStartBreaks,
        focusAutoStartNext: DEFAULT_PREFERENCES.focusAutoStartNext,
        focusNotificationsEnabled: DEFAULT_PREFERENCES.focusNotificationsEnabled,
        focusSoundEnabled: DEFAULT_PREFERENCES.focusSoundEnabled,
      });
    },

    receiveStopwatchEvent(snapshot: ActiveStopwatchSnapshot) {
      const current = get().stopwatchState;
      if (
        snapshot.serverTimeMs > 0 &&
        current.serverTimeMs > 0 &&
        snapshot.activeEntryId === current.activeEntryId &&
        snapshot.serverTimeMs < current.serverTimeMs
      ) {
        return;
      }
      const entryChanged =
        snapshot.activeEntryId !== current.activeEntryId || snapshot.status !== current.status;
      set({
        stopwatchState: snapshot,
        stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
      });
      if (entryChanged) {
        void get().refreshTimeTotals();
      }
    },

    async refreshTimeTotals() {
      try {
        const list = await adapter.listTaskTimeTotals();
        const taskTimeTotals: Record<string, TaskTimeTotal> = {};
        for (const row of list) {
          taskTimeTotals[row.taskId] = row;
        }
        set({ taskTimeTotals });
        const historyTaskId = get().timeHistoryTaskId;
        if (historyTaskId) {
          const timeHistory = await adapter.getTaskTimeHistory(historyTaskId).catch(() => null);
          if (timeHistory && get().timeHistoryTaskId === historyTaskId) {
            set({ timeHistory });
          }
        }
      } catch {
        // Keep last known totals on transient IPC failure.
      }
    },

    async startStopwatch(taskId: string, taskTitle?: string | null) {
      const sw = get().stopwatchState;
      const focus = get().focusState;
      const confirm = get().preferences.confirmTimerSwitch;
      const hasOtherSw =
        (sw.status === "running" || sw.status === "paused") && sw.taskId !== taskId;
      const hasActiveFocus = focus.status === "running" || focus.status === "paused";
      if ((sw.status === "running" || sw.status === "paused") && sw.taskId === taskId) {
        return;
      }
      if (confirm && (hasOtherSw || hasActiveFocus)) {
        set({ pendingStopwatchSwitch: { taskId, taskTitle: taskTitle ?? null } });
        return;
      }
      try {
        const stopwatchState = await adapter.startStopwatch({ taskId });
        const focusState = hasActiveFocus
          ? await adapter.getFocusState().catch(() => get().focusState)
          : get().focusState;
        set({
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          focusState,
          pendingStopwatchSwitch: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async confirmStopwatchSwitch() {
      const pending = get().pendingStopwatchSwitch;
      if (!pending) return;
      try {
        const stopwatchState = await adapter.startStopwatch({ taskId: pending.taskId });
        const focusState = await adapter.getFocusState().catch(() => get().focusState);
        set({
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          focusState,
          pendingStopwatchSwitch: null,
          error: null,
        });
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    cancelStopwatchSwitch() {
      set({ pendingStopwatchSwitch: null });
    },

    async pauseStopwatch() {
      try {
        const stopwatchState = await adapter.pauseStopwatch();
        set({
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          error: null,
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async resumeStopwatch() {
      try {
        const stopwatchState = await adapter.resumeStopwatch();
        set({
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          error: null,
        });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async stopStopwatch() {
      try {
        const stopwatchState = await adapter.stopStopwatch();
        set({
          stopwatchState,
          stopwatchReceivedAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
          error: null,
        });
        await get().refreshTimeTotals();
        const historyTaskId = get().timeHistoryTaskId;
        if (historyTaskId) {
          const timeHistory = await adapter.getTaskTimeHistory(historyTaskId).catch(() => null);
          if (timeHistory) set({ timeHistory });
        }
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async openTimeHistory(taskId: string) {
      set({ timeHistoryTaskId: taskId, isSettingsOpen: false, isFocusOpen: false });
      try {
        const timeHistory = await adapter.getTaskTimeHistory(taskId);
        set({ timeHistory, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    closeTimeHistory() {
      set({ timeHistoryTaskId: null, timeHistory: null });
    },

    openAttachments(taskId: string) {
      set({
        attachmentsTaskId: taskId,
        isSettingsOpen: false,
        isFocusOpen: false,
        timeHistoryTaskId: null,
        timeHistory: null,
      });
    },

    closeAttachments() {
      set({ attachmentsTaskId: null });
    },

    async refreshAttachmentCounts() {
      if (!isTauriRuntime()) return;
      try {
        const rows = await invoke<TaskAttachmentCount[]>("list_attachment_counts");
        const nextCounts: Record<string, number> = {};
        for (const row of rows) {
          nextCounts[row.taskId] = row.count;
        }
        set({ attachmentCounts: nextCounts });
      } catch {
        // Keep previous counts on transient read error.
      }
    },

    async addManualTimeEntry(input: AddManualTimeInput) {
      try {
        await adapter.addManualTimeEntry(input);
        const timeHistory = await adapter.getTaskTimeHistory(input.taskId);
        set({ timeHistory, error: null });
        await get().refreshTimeTotals();
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async updateTimeEntry(input: UpdateTimeEntryInput) {
      try {
        await adapter.updateTimeEntry(input);
        const tid = get().timeHistoryTaskId;
        if (tid) {
          const timeHistory = await adapter.getTaskTimeHistory(tid);
          set({ timeHistory });
        }
        await get().refreshTimeTotals();
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async deleteTimeEntry(id: string) {
      try {
        const deleted = await adapter.deleteTimeEntry(id);
        const tid = get().timeHistoryTaskId;
        if (tid) {
          const timeHistory = await adapter.getTaskTimeHistory(tid);
          set({ timeHistory, lastDeletedTimeEntry: deleted, error: null });
        } else {
          set({ lastDeletedTimeEntry: deleted, error: null });
        }
        await get().refreshTimeTotals();
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async undoDeleteTimeEntry() {
      const target = get().lastDeletedTimeEntry;
      if (!target) return;
      try {
        await adapter.restoreTimeEntry(target);
        const tid = get().timeHistoryTaskId ?? target.taskId;
        if (tid) {
          const timeHistory = await adapter.getTaskTimeHistory(tid);
          set({ timeHistory, lastDeletedTimeEntry: null, error: null });
        } else {
          set({ lastDeletedTimeEntry: null, error: null });
        }
        await get().refreshTimeTotals();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    dismissUndoTimeEntry() {
      set({ lastDeletedTimeEntry: null });
    },

    async setTaskEstimate(taskId: string, estimateMs: number | null) {
      try {
        await adapter.setTaskEstimate(taskId, estimateMs);
        const tid = get().timeHistoryTaskId;
        if (tid === taskId) {
          const timeHistory = await adapter.getTaskTimeHistory(taskId);
          set({ timeHistory });
        }
        await get().refreshTimeTotals();
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async resetTimeTrackingPreferences() {
      await get().updatePreferences({
        showTrackedTimeOnTasks: DEFAULT_PREFERENCES.showTrackedTimeOnTasks,
        showTaskEstimates: DEFAULT_PREFERENCES.showTaskEstimates,
        showEstimateProgress: DEFAULT_PREFERENCES.showEstimateProgress,
        includeFocusInTimeTotals: DEFAULT_PREFERENCES.includeFocusInTimeTotals,
        confirmTimerSwitch: DEFAULT_PREFERENCES.confirmTimerSwitch,
      });
      await get().refreshTimeTotals();
    },

    async hideWindow() {
      try {
        await adapter.hideWindow();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async startWindowDrag() {
      try {
        await adapter.startWindowDrag();
      } catch {
        // Ignore drag errors outside desktop window context.
      }
    },

    async exportBackupJson(includeBackgroundImages?: boolean) {
      try {
        return await adapter.exportBackupJson(includeBackgroundImages);
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    async exportBackupMarkdown() {
      try {
        return await adapter.exportBackupMarkdown();
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    async pickAndPreviewBackup() {
      try {
        return await adapter.pickAndPreviewBackup();
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    async clearPendingBackupSelection() {
      try {
        await adapter.clearPendingBackupSelection();
      } catch {
        // Ignore cleanup errors when cancelling or closing preview.
      }
    },

    async importBackup(importToken: string, mode: ImportMode, activateReminders = false) {
      try {
        const summary = await adapter.importBackupFile(importToken, mode, activateReminders);
        await get().initialize();
        return `Imported ${summary.listsImported} list(s) and ${summary.tasksImported} task(s) (${summary.mode}).`;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return null;
      }
    },

    clearError() {
      set({ error: null });
    },
  }));
  return store;
}

export const appStore = createAppStore();

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
