import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type { CreateTaskInput, Task, UpdateTaskInput } from "@/types/task";

export interface DewdropAdapter {
  listTasks(): Promise<Task[]>;
  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(input: UpdateTaskInput): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  restoreTask(task: Task): Promise<Task[]>;
  clearCompletedTasks(): Promise<Task[]>;
  reorderTasks(orderedIds: string[]): Promise<Task[]>;
  getPreferences(): Promise<AppPreferences>;
  updatePreferences(input: UpdatePreferencesInput): Promise<AppPreferences>;
  hideWindow(): Promise<void>;
  startWindowDrag(): Promise<void>;
}

const STORAGE_TASKS_KEY = "dewdrop.preview.tasks";
const STORAGE_PREFS_KEY = "dewdrop.preview.preferences";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createLocalPreviewAdapter(): DewdropAdapter {
  const readTasks = (): Task[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_TASKS_KEY);
      return raw ? (JSON.parse(raw) as Task[]) : [];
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
    async listTasks() {
      return readTasks().sort((a, b) => a.position - b.position);
    },
    async createTask(input) {
      const title = input.title.trim();
      if (!title) {
        throw new Error("Task title cannot be empty");
      }
      const tasks = readTasks();
      const now = Date.now();
      const nextPosition = tasks.reduce((max, item) => Math.max(max, item.position), -1) + 1;
      const task: Task = {
        id: crypto.randomUUID(),
        title,
        completed: false,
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
      if (index === -1) {
        throw new Error(`Task ${input.id} not found`);
      }
      const existing = tasks[index];
      if (!existing) {
        throw new Error(`Task ${input.id} not found`);
      }
      const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
      if (!nextTitle) {
        throw new Error("Task title cannot be empty");
      }
      const updated: Task = {
        ...existing,
        title: nextTitle,
        completed: input.completed ?? existing.completed,
        updatedAt: Date.now(),
      };
      const nextTasks = [...tasks];
      nextTasks[index] = updated;
      writeTasks(nextTasks);
      return updated;
    },
    async deleteTask(id) {
      const tasks = readTasks().filter((item) => item.id !== id);
      writeTasks(tasks);
    },
    async restoreTask(task) {
      const tasks = readTasks();
      const insertAt = Math.max(0, Math.min(task.position, tasks.length));
      const nextTasks = [...tasks];
      nextTasks.splice(insertAt, 0, { ...task, updatedAt: Date.now() });
      const reindexed = nextTasks.map((item, idx) => ({ ...item, position: idx }));
      writeTasks(reindexed);
      return reindexed;
    },
    async clearCompletedTasks() {
      const remaining = readTasks()
        .filter((item) => !item.completed)
        .map((item, idx) => ({ ...item, position: idx }));
      writeTasks(remaining);
      return remaining;
    },
    async reorderTasks(orderedIds) {
      const tasks = readTasks();
      const byId = new Map(tasks.map((item) => [item.id, item]));
      const now = Date.now();
      const reordered = orderedIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) {
          throw new Error(`Task ${id} not found`);
        }
        return { ...item, position, updatedAt: now };
      });
      writeTasks(reordered);
      return reordered;
    },
    async getPreferences() {
      return readPrefs();
    },
    async updatePreferences(input) {
      const current = readPrefs();
      const nextTitle = input.listTitle !== undefined ? input.listTitle.trim() : current.listTitle;
      if (!nextTitle) {
        throw new Error("List title cannot be empty");
      }
      const next: AppPreferences = {
        ...current,
        ...input,
        listTitle: nextTitle,
        opacity: Math.min(1, Math.max(0.45, input.opacity ?? current.opacity)),
      };
      window.localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
      return next;
    },
    async hideWindow() {
      // No-op in browser preview mode.
    },
    async startWindowDrag() {
      // No-op in browser preview mode.
    },
  };
}

const tauriAdapter: DewdropAdapter = {
  listTasks: () => invoke<Task[]>("list_tasks"),
  createTask: (input) => invoke<Task>("create_task", { input }),
  updateTask: (input) => invoke<Task>("update_task", { input }),
  deleteTask: async (id) => {
    await invoke("delete_task", { id });
  },
  restoreTask: (task) => invoke<Task[]>("restore_task", { task }),
  clearCompletedTasks: () => invoke<Task[]>("clear_completed_tasks"),
  reorderTasks: (orderedIds) => invoke<Task[]>("reorder_tasks", { orderedIds }),
  getPreferences: () => invoke<AppPreferences>("get_preferences"),
  updatePreferences: (input) => invoke<AppPreferences>("update_preferences", { input }),
  hideWindow: async () => {
    await invoke("hide_window");
  },
  startWindowDrag: () => getCurrentWindow().startDragging(),
};

export function getDewdropAdapter(): DewdropAdapter {
  return isTauriRuntime() ? tauriAdapter : createLocalPreviewAdapter();
}
