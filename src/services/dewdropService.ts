import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { BackupPreview, ImportMode, ImportSummary } from "@/types/backup";
import type { CreateListInput, RenameListInput, TaskListModel } from "@/types/list";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type { CreateTaskInput, Task, UpdateTaskInput } from "@/types/task";

export interface DewdropAdapter {
  listLists(): Promise<TaskListModel[]>;
  createList(input: CreateListInput): Promise<TaskListModel>;
  renameList(input: RenameListInput): Promise<TaskListModel>;
  deleteList(id: string): Promise<TaskListModel[]>;
  listTasks(): Promise<Task[]>;
  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(input: UpdateTaskInput): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  restoreTask(task: Task): Promise<Task[]>;
  clearCompletedTasks(listId?: string): Promise<Task[]>;
  reorderTasks(listId: string, orderedIds: string[]): Promise<Task[]>;
  moveTaskToList(taskId: string, targetListId: string): Promise<Task[]>;
  getPreferences(): Promise<AppPreferences>;
  updatePreferences(input: UpdatePreferencesInput): Promise<AppPreferences>;
  hideWindow(): Promise<void>;
  startWindowDrag(): Promise<void>;
  exportBackupJson(): Promise<string | null>;
  exportBackupMarkdown(): Promise<string | null>;
  pickAndPreviewBackup(): Promise<BackupPreview | null>;
  importBackupFile(filePath: string, mode: ImportMode): Promise<ImportSummary>;
}

const STORAGE_LISTS_KEY = "dewdrop.preview.lists";
const STORAGE_TASKS_KEY = "dewdrop.preview.tasks";
const STORAGE_PREFS_KEY = "dewdrop.preview.preferences";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createLocalPreviewAdapter(): DewdropAdapter {
  const readLists = (): TaskListModel[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_LISTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TaskListModel[];
        if (parsed.length > 0) return parsed;
      }
    } catch {
      // Fall through to default list.
    }
    const now = Date.now();
    const initial: TaskListModel[] = [
      { id: "default", name: "Today", position: 0, createdAt: now, updatedAt: now },
    ];
    window.localStorage.setItem(STORAGE_LISTS_KEY, JSON.stringify(initial));
    return initial;
  };

  const writeLists = (lists: TaskListModel[]): void => {
    window.localStorage.setItem(STORAGE_LISTS_KEY, JSON.stringify(lists));
  };

  const readTasks = (): Task[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_TASKS_KEY);
      if (!raw) return [];
      return (JSON.parse(raw) as Partial<Task>[]).map((t) => ({
        id: t.id ?? crypto.randomUUID(),
        listId: t.listId ?? "default",
        title: t.title ?? "",
        completed: t.completed ?? false,
        priority: t.priority ?? "none",
        dueDate: t.dueDate ?? null,
        position: t.position ?? 0,
        createdAt: t.createdAt ?? Date.now(),
        updatedAt: t.updatedAt ?? Date.now(),
      }));
    } catch {
      return [];
    }
  };

  const writeTasks = (tasks: Task[]): void => {
    window.localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
  };

  const readPrefs = (): AppPreferences => {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFS_KEY);
      return raw
        ? { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) }
        : { ...DEFAULT_PREFERENCES };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  };

  return {
    async listLists() {
      return readLists().sort((a, b) => a.position - b.position);
    },
    async createList(input) {
      const name = input.name.trim();
      if (!name) throw new Error("List name cannot be empty");
      const lists = readLists();
      const now = Date.now();
      const nextPos = lists.reduce((m, l) => Math.max(m, l.position), -1) + 1;
      const list: TaskListModel = {
        id: crypto.randomUUID(),
        name,
        position: nextPos,
        createdAt: now,
        updatedAt: now,
      };
      writeLists([...lists, list]);
      return list;
    },
    async renameList(input) {
      const name = input.name.trim();
      if (!name) throw new Error("List name cannot be empty");
      const lists = readLists();
      const idx = lists.findIndex((l) => l.id === input.id);
      if (idx === -1) throw new Error(`List ${input.id} not found`);
      const current = lists[idx];
      if (!current) throw new Error(`List ${input.id} not found`);
      const updated = { ...current, name, updatedAt: Date.now() };
      const next = [...lists];
      next[idx] = updated;
      writeLists(next);
      return updated;
    },
    async deleteList(id) {
      const lists = readLists();
      if (lists.length <= 1) throw new Error("Cannot delete the final remaining list");
      const remaining = lists.filter((l) => l.id !== id).map((l, idx) => ({ ...l, position: idx }));
      writeLists(remaining);
      writeTasks(readTasks().filter((t) => t.listId !== id));
      return remaining;
    },
    async listTasks() {
      return readTasks().sort((a, b) => a.position - b.position);
    },
    async createTask(input) {
      const title = input.title.trim();
      if (!title) throw new Error("Task title cannot be empty");
      const listId = input.listId ?? "default";
      const tasks = readTasks();
      const now = Date.now();
      const nextPosition =
        tasks
          .filter((t) => t.listId === listId)
          .reduce((max, item) => Math.max(max, item.position), -1) + 1;
      const task: Task = {
        id: crypto.randomUUID(),
        listId,
        title,
        completed: false,
        priority: input.priority ?? "none",
        dueDate: input.dueDate ?? null,
        position: nextPosition,
        createdAt: now,
        updatedAt: now,
      };
      writeTasks([...tasks, task]);
      return task;
    },
    async updateTask(input) {
      const tasks = readTasks();
      const index = tasks.findIndex((item) => item.id === input.id);
      if (index === -1) throw new Error(`Task ${input.id} not found`);
      const existing = tasks[index];
      if (!existing) throw new Error(`Task ${input.id} not found`);
      const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
      if (!nextTitle) throw new Error("Task title cannot be empty");
      const updated: Task = {
        ...existing,
        title: nextTitle,
        completed: input.completed ?? existing.completed,
        priority: input.priority ?? existing.priority,
        dueDate: input.clearDueDate
          ? null
          : input.dueDate !== undefined
            ? input.dueDate
            : existing.dueDate,
        updatedAt: Date.now(),
      };
      const nextTasks = [...tasks];
      nextTasks[index] = updated;
      writeTasks(nextTasks);
      return updated;
    },
    async deleteTask(id) {
      writeTasks(readTasks().filter((item) => item.id !== id));
    },
    async restoreTask(task) {
      const tasks = readTasks();
      const inList = tasks.filter((t) => t.listId === task.listId);
      const other = tasks.filter((t) => t.listId !== task.listId);
      const insertAt = Math.max(0, Math.min(task.position, inList.length));
      const nextInList = [...inList];
      nextInList.splice(insertAt, 0, { ...task, updatedAt: Date.now() });
      const reindexed = nextInList.map((item, idx) => ({ ...item, position: idx }));
      const all = [...other, ...reindexed];
      writeTasks(all);
      return all;
    },
    async clearCompletedTasks(listId = "default") {
      const tasks = readTasks();
      const remainingInList = tasks
        .filter((item) => item.listId === listId && !item.completed)
        .map((item, idx) => ({ ...item, position: idx }));
      const other = tasks.filter((item) => item.listId !== listId);
      const all = [...other, ...remainingInList];
      writeTasks(all);
      return all;
    },
    async reorderTasks(listId, orderedIds) {
      const tasks = readTasks();
      const byId = new Map(tasks.map((item) => [item.id, item]));
      const now = Date.now();
      const reordered = orderedIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) throw new Error(`Task ${id} not found`);
        return { ...item, position, updatedAt: now };
      });
      const other = tasks.filter((item) => item.listId !== listId);
      const all = [...other, ...reordered];
      writeTasks(all);
      return all;
    },
    async moveTaskToList(taskId, targetListId) {
      const tasks = readTasks();
      const target = tasks.find((t) => t.id === taskId);
      if (!target) throw new Error(`Task ${taskId} not found`);
      const nextPos =
        tasks
          .filter((t) => t.listId === targetListId)
          .reduce((m, t) => Math.max(m, t.position), -1) + 1;
      const updated = tasks.map((t) =>
        t.id === taskId
          ? { ...t, listId: targetListId, position: nextPos, updatedAt: Date.now() }
          : t,
      );
      writeTasks(updated);
      return updated;
    },
    async getPreferences() {
      return readPrefs();
    },
    async updatePreferences(input) {
      const current = readPrefs();
      const nextTitle = input.listTitle !== undefined ? input.listTitle.trim() : current.listTitle;
      if (!nextTitle) throw new Error("List title cannot be empty");
      const next: AppPreferences = {
        ...current,
        ...input,
        listTitle: nextTitle,
        opacity: Math.min(1, Math.max(0.45, input.opacity ?? current.opacity)),
      };
      window.localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
      return next;
    },
    async hideWindow() {},
    async startWindowDrag() {},
    async exportBackupJson() {
      return "dewdrop-backup.json";
    },
    async exportBackupMarkdown() {
      return "dewdrop-tasks.md";
    },
    async pickAndPreviewBackup() {
      return null;
    },
    async importBackupFile(_filePath, mode) {
      return {
        mode,
        listsImported: 0,
        tasksImported: 0,
        recoveryBackupPath: null,
      };
    },
  };
}

const tauriAdapter: DewdropAdapter = {
  listLists: () => invoke<TaskListModel[]>("list_lists"),
  createList: (input) => invoke<TaskListModel>("create_list", { input }),
  renameList: (input) => invoke<TaskListModel>("rename_list", { input }),
  deleteList: (id) => invoke<TaskListModel[]>("delete_list", { id }),
  listTasks: () => invoke<Task[]>("list_tasks"),
  createTask: (input) => invoke<Task>("create_task", { input }),
  updateTask: (input) => invoke<Task>("update_task", { input }),
  deleteTask: async (id) => {
    await invoke("delete_task", { id });
  },
  restoreTask: (task) => invoke<Task[]>("restore_task", { task }),
  clearCompletedTasks: (listId) => invoke<Task[]>("clear_completed_tasks", { listId }),
  reorderTasks: (listId, orderedIds) => invoke<Task[]>("reorder_tasks", { listId, orderedIds }),
  moveTaskToList: (taskId, targetListId) =>
    invoke<Task[]>("move_task_to_list", { taskId, targetListId }),
  getPreferences: () => invoke<AppPreferences>("get_preferences"),
  updatePreferences: (input) => invoke<AppPreferences>("update_preferences", { input }),
  hideWindow: async () => {
    await invoke("hide_window");
  },
  startWindowDrag: () => getCurrentWindow().startDragging(),
  exportBackupJson: () => invoke<string | null>("export_backup_json"),
  exportBackupMarkdown: () => invoke<string | null>("export_backup_markdown"),
  pickAndPreviewBackup: () => invoke<BackupPreview | null>("pick_and_preview_backup"),
  importBackupFile: (filePath, mode) =>
    invoke<ImportSummary>("import_backup_file", { filePath, mode }),
};

export function getDewdropAdapter(): DewdropAdapter {
  return isTauriRuntime() ? tauriAdapter : createLocalPreviewAdapter();
}
