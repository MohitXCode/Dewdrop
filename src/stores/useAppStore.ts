import { createStore, useStore } from "zustand";
import { getDewdropAdapter, type DewdropAdapter } from "@/services/dewdropService";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type { Task } from "@/types/task";
import { applyVisualPreferences } from "@/utils/theme";

export interface AppState {
  tasks: Task[];
  preferences: AppPreferences;
  isLoading: boolean;
  error: string | null;
  isSettingsOpen: boolean;
  lastDeletedTask: Task | null;
  initialize: () => Promise<void>;
  addTask: (title: string) => Promise<boolean>;
  toggleTask: (id: string) => Promise<void>;
  renameTask: (id: string, title: string) => Promise<boolean>;
  removeTask: (id: string) => Promise<void>;
  undoDelete: () => Promise<void>;
  dismissUndo: () => void;
  clearCompleted: () => Promise<void>;
  moveTask: (id: string, direction: "up" | "down") => Promise<void>;
  reorderTaskIds: (orderedIds: string[]) => Promise<void>;
  updatePreferences: (input: UpdatePreferencesInput) => Promise<void>;
  toggleSettings: () => void;
  hideWindow: () => Promise<void>;
  startWindowDrag: () => Promise<void>;
  clearError: () => void;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return "An unexpected error occurred.";
}

export function createAppStore(adapter: DewdropAdapter = getDewdropAdapter()) {
  return createStore<AppState>((set, get) => ({
    tasks: [],
    preferences: { ...DEFAULT_PREFERENCES },
    isLoading: true,
    error: null,
    isSettingsOpen: false,
    lastDeletedTask: null,

    async initialize() {
      set({ isLoading: true, error: null });
      try {
        const [tasks, preferences] = await Promise.all([
          adapter.listTasks(),
          adapter.getPreferences(),
        ]);
        applyVisualPreferences(preferences.theme, preferences.opacity, preferences.accentColor);
        set({ tasks, preferences, isLoading: false });
      } catch (error) {
        set({ isLoading: false, error: getErrorMessage(error) });
      }
    },

    async addTask(title: string) {
      const trimmed = title.trim();
      if (!trimmed) {
        return false;
      }
      try {
        const created = await adapter.createTask({ title: trimmed });
        set((state) => ({ tasks: [...state.tasks, created], error: null }));
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
      }
    },

    async toggleTask(id: string) {
      const target = get().tasks.find((task) => task.id === id);
      if (!target) {
        return;
      }
      try {
        const updated = await adapter.updateTask({ id, completed: !target.completed });
        set((state) => ({
          tasks: state.tasks.map((task) => (task.id === id ? updated : task)),
          error: null,
        }));
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async renameTask(id: string, title: string) {
      const trimmed = title.trim();
      if (!trimmed) {
        return false;
      }
      try {
        const updated = await adapter.updateTask({ id, title: trimmed });
        set((state) => ({
          tasks: state.tasks.map((task) => (task.id === id ? updated : task)),
          error: null,
        }));
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error) });
        return false;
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

    async undoDelete() {
      const target = get().lastDeletedTask;
      if (!target) {
        return;
      }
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
      try {
        const remaining = await adapter.clearCompletedTasks();
        set({ tasks: remaining, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async moveTask(id: string, direction: "up" | "down") {
      const currentTasks = get().tasks;
      const index = currentTasks.findIndex((task) => task.id === id);
      if (index === -1) {
        return;
      }
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= currentTasks.length) {
        return;
      }

      const reordered = [...currentTasks];
      const moved = reordered[index];
      const swapped = reordered[targetIndex];
      if (!moved || !swapped) {
        return;
      }
      reordered[index] = swapped;
      reordered[targetIndex] = moved;

      await get().reorderTaskIds(reordered.map((task) => task.id));
    },

    async reorderTaskIds(orderedIds: string[]) {
      try {
        const saved = await adapter.reorderTasks(orderedIds);
        set({ tasks: saved, error: null });
      } catch (error) {
        set({ error: getErrorMessage(error) });
      }
    },

    async updatePreferences(input: UpdatePreferencesInput) {
      try {
        const updated = await adapter.updatePreferences(input);
        applyVisualPreferences(updated.theme, updated.opacity, updated.accentColor);
        set({ preferences: updated, error: null });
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

    clearError() {
      set({ error: null });
    },
  }));
}

export const appStore = createAppStore();

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
