import { createStore, useStore } from "zustand";
import {
  getDewdropAdapter,
  type DewdropAdapter,
  type NotificationPermissionState,
} from "@/services/dewdropService";
import type { BackupPreview, ImportMode } from "@/types/backup";
import type { TaskListModel } from "@/types/list";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type GlobalShortcutStatus,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type { RecurrenceRule, Task, TaskPriority, UpdateTaskInput } from "@/types/task";
import { applyVisualPreferences } from "@/utils/theme";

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
}

export type SettingsSection = "appearance" | "general" | "tasks" | "reminders" | "data" | "about";

export interface AppState {
  lists: TaskListModel[];
  tasks: Task[];
  preferences: AppPreferences;
  shortcutStatus: GlobalShortcutStatus | null;
  isLoading: boolean;
  error: string | null;
  isSettingsOpen: boolean;
  settingsSection: SettingsSection;
  activeSmartView: SmartViewId | null;
  isSearchOpen: boolean;
  searchQuery: string;
  searchFilter: SearchFilter;
  lastDeletedTask: Task | null;
  initialize: () => Promise<void>;
  selectList: (listId: string) => Promise<void>;
  selectSmartView: (view: SmartViewId | null) => void;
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
  clearCompleted: () => Promise<void>;
  moveTask: (id: string, direction: "up" | "down") => Promise<void>;
  reorderTaskIds: (orderedIds: string[]) => Promise<void>;
  updatePreferences: (input: UpdatePreferencesInput) => Promise<void>;
  retryGlobalShortcut: () => Promise<void>;
  resetAppearance: () => Promise<void>;
  setSettingsSection: (section: SettingsSection) => void;
  getNotificationPermissionState: () => Promise<NotificationPermissionState>;
  sendTestNotification: () => Promise<void>;
  toggleSettings: () => void;
  hideWindow: () => Promise<void>;
  startWindowDrag: () => Promise<void>;
  exportBackupJson: () => Promise<string | null>;
  exportBackupMarkdown: () => Promise<string | null>;
  pickAndPreviewBackup: () => Promise<BackupPreview | null>;
  importBackup: (
    filePath: string,
    mode: ImportMode,
    activateReminders?: boolean,
  ) => Promise<string | null>;
  clearError: () => void;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "An unexpected error occurred.";
}

export function createAppStore(adapter: DewdropAdapter = getDewdropAdapter()) {
  return createStore<AppState>((set, get) => ({
    lists: [],
    tasks: [],
    preferences: { ...DEFAULT_PREFERENCES },
    shortcutStatus: null,
    isLoading: true,
    error: null,
    isSettingsOpen: false,
    settingsSection: "appearance",
    activeSmartView: null,
    isSearchOpen: false,
    searchQuery: "",
    searchFilter: "all",
    lastDeletedTask: null,

    async initialize() {
      set({ isLoading: true, error: null });
      try {
        const [lists, tasks, preferences, shortcutStatus] = await Promise.all([
          adapter.listLists(),
          adapter.listTasks(),
          adapter.getPreferences(),
          adapter.getGlobalShortcutStatus().catch(() => null),
        ]);
        const validSelected = lists.some((l) => l.id === preferences.selectedListId)
          ? preferences.selectedListId
          : (lists[0]?.id ?? "default");
        const normalizedPrefs =
          validSelected === preferences.selectedListId
            ? preferences
            : { ...preferences, selectedListId: validSelected };
        applyVisualPreferences(normalizedPrefs);
        set({ lists, tasks, preferences: normalizedPrefs, shortcutStatus, isLoading: false });
      } catch (error) {
        set({ isLoading: false, error: getErrorMessage(error) });
      }
    },

    async selectList(listId: string) {
      if (!get().lists.some((l) => l.id === listId)) return;
      set({ activeSmartView: null });
      await get().updatePreferences({ selectedListId: listId });
    },

    selectSmartView(view: SmartViewId | null) {
      set({ activeSmartView: view, isSettingsOpen: false });
    },

    openSearch() {
      set({ isSearchOpen: true, isSettingsOpen: false });
    },

    closeSearch() {
      set({ isSearchOpen: false, searchQuery: "", searchFilter: "all" });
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
        await get().updatePreferences({ selectedListId: created.id });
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
          await get().updatePreferences({ selectedListId: nextSelected });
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
      const listId = options?.listId ?? get().preferences.selectedListId;
      try {
        const created = await adapter.createTask({
          listId,
          title: trimmed,
          priority: options?.priority,
          dueDate: options?.dueDate,
          reminderAt: options?.reminderAt,
          recurrenceRule: options?.recurrenceRule,
        });
        set((state) => ({ tasks: [...state.tasks, created], error: null }));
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
          return { tasks: updatedList, error: null };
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
        set((state) => ({ tasks: [...state.tasks, created], error: null }));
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
      try {
        await adapter.deleteTask(id);
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== id),
          lastDeletedTask: deleted,
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async removeFutureOccurrences(id: string) {
      try {
        const remaining = await adapter.deleteFutureOccurrences(id);
        set({ tasks: remaining, lastDeletedTask: null, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async undoDelete() {
      const target = get().lastDeletedTask;
      if (!target) return;
      try {
        const restored = await adapter.restoreTask(target);
        set({ tasks: restored, lastDeletedTask: null, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    dismissUndo() {
      set({ lastDeletedTask: null });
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
      try {
        const updated = await adapter.updatePreferences(input);
        applyVisualPreferences(updated);
        const shortcutChanged =
          input.globalShortcut !== undefined || input.globalShortcutEnabled !== undefined;
        const shortcutStatus = shortcutChanged
          ? await adapter.getGlobalShortcutStatus().catch(() => get().shortcutStatus)
          : get().shortcutStatus;
        set({ preferences: updated, shortcutStatus, error: null });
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
      set({ settingsSection: section });
    },

    async getNotificationPermissionState() {
      try {
        return await adapter.getNotificationPermissionState();
      } catch {
        return "unsupported";
      }
    },

    async sendTestNotification() {
      try {
        await adapter.sendTestNotification();
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    toggleSettings() {
      set((state) => ({ isSettingsOpen: !state.isSettingsOpen }));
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

    async exportBackupJson() {
      try {
        return await adapter.exportBackupJson();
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

    async importBackup(filePath: string, mode: ImportMode, activateReminders = false) {
      try {
        const summary = await adapter.importBackupFile(filePath, mode, activateReminders);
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
}

export const appStore = createAppStore();

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
