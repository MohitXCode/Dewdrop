import { describe, expect, it } from "vitest";
import { createAppStore } from "@/stores/useAppStore";
import type { DewdropAdapter } from "@/services/dewdropService";
import { DEFAULT_PREFERENCES, type AppPreferences } from "@/types/preferences";
import type { Task } from "@/types/task";

function createMemoryAdapter(): DewdropAdapter {
  let tasks: Task[] = [];
  let prefs: AppPreferences = { ...DEFAULT_PREFERENCES };

  return {
    async listTasks() {
      return [...tasks];
    },
    async createTask({ title }) {
      const now = Date.now();
      const task: Task = {
        id: `task-${tasks.length + 1}`,
        title,
        completed: false,
        position: tasks.length,
        createdAt: now,
        updatedAt: now,
      };
      tasks = [...tasks, task];
      return task;
    },
    async updateTask({ id, title, completed }) {
      const target = tasks.find((item) => item.id === id);
      if (!target) {
        throw new Error("Missing task");
      }
      const updated: Task = {
        ...target,
        title: title ?? target.title,
        completed: completed ?? target.completed,
        updatedAt: Date.now(),
      };
      tasks = tasks.map((item) => (item.id === id ? updated : item));
      return updated;
    },
    async deleteTask(id) {
      tasks = tasks.filter((item) => item.id !== id);
    },
    async restoreTask(task) {
      const next = [...tasks];
      next.splice(Math.min(task.position, next.length), 0, task);
      tasks = next.map((item, position) => ({ ...item, position }));
      return [...tasks];
    },
    async clearCompletedTasks() {
      tasks = tasks
        .filter((item) => !item.completed)
        .map((item, position) => ({ ...item, position }));
      return [...tasks];
    },
    async reorderTasks(orderedIds) {
      const byId = new Map(tasks.map((item) => [item.id, item]));
      tasks = orderedIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) {
          throw new Error("Missing task");
        }
        return { ...item, position };
      });
      return [...tasks];
    },
    async getPreferences() {
      return { ...prefs };
    },
    async updatePreferences(input) {
      prefs = { ...prefs, ...input };
      return { ...prefs };
    },
    async hideWindow() {},
    async startWindowDrag() {},
  };
}

describe("useAppStore", () => {
  it("loads, creates, toggles, reorders, restores, and clears completed tasks", async () => {
    const store = createAppStore(createMemoryAdapter());
    await store.getState().initialize();

    expect(store.getState().isLoading).toBe(false);
    expect(store.getState().tasks).toHaveLength(0);

    await store.getState().addTask("First");
    await store.getState().addTask("Second");
    expect(store.getState().tasks.map((t) => t.title)).toEqual(["First", "Second"]);

    const firstId = store.getState().tasks[0]?.id ?? "";
    await store.getState().toggleTask(firstId);
    expect(store.getState().tasks[0]?.completed).toBe(true);

    await store.getState().moveTask(firstId, "down");
    expect(store.getState().tasks.map((t) => t.title)).toEqual(["Second", "First"]);

    const secondId = store.getState().tasks[0]?.id ?? "";
    await store.getState().removeTask(secondId);
    expect(store.getState().lastDeletedTask?.title).toBe("Second");
    expect(store.getState().tasks.map((t) => t.title)).toEqual(["First"]);

    await store.getState().undoDelete();
    expect(store.getState().lastDeletedTask).toBeNull();
    expect(store.getState().tasks.map((t) => t.title)).toEqual(["Second", "First"]);

    await store.getState().clearCompleted();
    expect(store.getState().tasks.map((t) => t.title)).toEqual(["Second"]);
  });

  it("ignores blank task titles", async () => {
    const store = createAppStore(createMemoryAdapter());
    await store.getState().initialize();

    const result = await store.getState().addTask("   ");
    expect(result).toBe(false);
    expect(store.getState().tasks).toHaveLength(0);
  });

  it("updates appearance and behavior preferences", async () => {
    const store = createAppStore(createMemoryAdapter());
    await store.getState().initialize();

    await store.getState().updatePreferences({
      theme: "dark",
      accentColor: "sky",
      listTitle: "Focus",
      launchAtStartup: true,
      showCompleted: false,
    });

    const { preferences } = store.getState();
    expect(preferences.theme).toBe("dark");
    expect(preferences.accentColor).toBe("sky");
    expect(preferences.listTitle).toBe("Focus");
    expect(preferences.launchAtStartup).toBe(true);
    expect(preferences.showCompleted).toBe(false);
    expect(document.documentElement.dataset.accent).toBe("sky");
  });

  it("surfaces global shortcut conflict errors without corrupting state", async () => {
    const adapter = createMemoryAdapter();
    adapter.updatePreferences = async () => {
      throw new Error("Could not register shortcut (it may be in use by another app)");
    };
    const store = createAppStore(adapter);
    await store.getState().initialize();

    await store.getState().updatePreferences({ globalShortcut: "Ctrl+Alt+K" });
    expect(store.getState().error).toContain("Could not register shortcut");
    expect(store.getState().preferences.globalShortcut).toBe("Ctrl+Shift+Space");
  });
});
