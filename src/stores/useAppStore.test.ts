import { describe, expect, it } from "vitest";
import { createAppStore } from "@/stores/useAppStore";
import type { DewdropAdapter } from "@/services/dewdropService";
import { DEFAULT_FOCUS_SNAPSHOT } from "@/types/focus";
import { DEFAULT_STOPWATCH_SNAPSHOT } from "@/types/timeTracking";
import type { TaskListModel } from "@/types/list";
import { DEFAULT_PREFERENCES, type AppPreferences } from "@/types/preferences";
import type { Task } from "@/types/task";

function createMemoryAdapter(): DewdropAdapter {
  let lists: TaskListModel[] = [
    { id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 },
  ];
  let tasks: Task[] = [];
  let prefs: AppPreferences = { ...DEFAULT_PREFERENCES };

  return {
    async listLists() {
      return [...lists];
    },
    async createList({ name }) {
      const list: TaskListModel = {
        id: `list-${lists.length + 1}`,
        name,
        position: lists.length,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      lists = [...lists, list];
      return list;
    },
    async renameList({ id, name }) {
      const updated = lists.find((l) => l.id === id);
      if (!updated) throw new Error("Missing list");
      const next = { ...updated, name, updatedAt: Date.now() };
      lists = lists.map((l) => (l.id === id ? next : l));
      return next;
    },
    async deleteList(id) {
      if (lists.length <= 1) throw new Error("Cannot delete the final remaining list");
      lists = lists.filter((l) => l.id !== id);
      tasks = tasks.filter((t) => t.listId !== id);
      return [...lists];
    },
    async listTasks() {
      return [...tasks];
    },
    async createTask({ listId = "default", title, priority = "none", dueDate = null }) {
      const now = Date.now();
      const inList = tasks.filter((t) => t.listId === listId);
      const task: Task = {
        id: `task-${tasks.length + 1}`,
        listId,
        title,
        completed: false,
        priority,
        dueDate,
        reminderAt: null,
        reminderFiredAt: null,
        recurrenceRule: null,
        recurrenceSeriesId: null,
        position: inList.length,
        createdAt: now,
        updatedAt: now,
      };
      tasks = [...tasks, task];
      return task;
    },
    async updateTask({ id, title, completed, priority, dueDate, clearDueDate }) {
      const target = tasks.find((item) => item.id === id);
      if (!target) throw new Error("Missing task");
      const updated: Task = {
        ...target,
        title: title ?? target.title,
        completed: completed ?? target.completed,
        priority: priority ?? target.priority,
        dueDate: clearDueDate ? null : dueDate !== undefined ? dueDate : target.dueDate,
        updatedAt: Date.now(),
      };
      tasks = tasks.map((item) => (item.id === id ? updated : item));
      return { task: updated, nextOccurrence: null };
    },
    async deleteTask(id) {
      tasks = tasks.filter((item) => item.id !== id);
    },
    async deleteFutureOccurrences(id) {
      tasks = tasks.filter((item) => item.id !== id);
      return [...tasks];
    },
    async restoreTask(task) {
      const next = [...tasks];
      next.splice(Math.min(task.position, next.length), 0, task);
      tasks = next.map((item, position) => ({ ...item, position }));
      return [...tasks];
    },
    async clearCompletedTasks(listId = "default") {
      tasks = tasks
        .filter((item) => item.listId !== listId || !item.completed)
        .map((item, position) => ({ ...item, position }));
      return [...tasks];
    },
    async reorderTasks(listId, orderedIds) {
      const byId = new Map(tasks.map((item) => [item.id, item]));
      const reordered = orderedIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) throw new Error("Missing task");
        return { ...item, position };
      });
      tasks = [...tasks.filter((t) => t.listId !== listId), ...reordered];
      return [...tasks];
    },
    async moveTaskToList(taskId, targetListId) {
      tasks = tasks.map((t) => (t.id === taskId ? { ...t, listId: targetListId, position: 0 } : t));
      return [...tasks];
    },
    async getPreferences() {
      return { ...prefs };
    },
    async openSettingsWindow() {},
    async getOnboardingState() {
      return { status: "completed", version: 1, completedAt: 1, updatedAt: 1 };
    },
    async completeOnboarding() {
      return { status: "completed", version: 1, completedAt: 1, updatedAt: 1 };
    },
    async skipOnboarding() {
      return { status: "skipped", version: 1, completedAt: null, updatedAt: 1 };
    },
    async openOnboardingWindow() {},
    async updatePreferences(input) {
      prefs = { ...prefs, ...input };
      return { ...prefs };
    },
    async getNotificationPermissionState() {
      return "granted";
    },
    async getNotificationDiagnostics() {
      return {
        status: "available",
        permissionState: "granted",
        windowsGlobalEnabled: true,
        windowsAppEnabled: null,
        restrictionReason: null,
        canOpenSystemSettings: true,
      };
    },
    async openSystemNotificationSettings() {},
    async listSubtasks() {
      return [];
    },
    async createSubtask(input) {
      return {
        id: "sub-1",
        taskId: input.taskId,
        title: input.title,
        completed: false,
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        completedAt: null,
      };
    },
    async updateSubtask(input) {
      return {
        id: input.id,
        taskId: "t1",
        title: input.title ?? "Sub",
        completed: input.completed ?? false,
        position: 0,
        createdAt: 1,
        updatedAt: 2,
        completedAt: input.completed ? 2 : null,
      };
    },
    async toggleSubtask(id, completed) {
      return {
        subtask: {
          id,
          taskId: "t1",
          title: "Sub",
          completed,
          position: 0,
          createdAt: 1,
          updatedAt: 2,
          completedAt: completed ? 2 : null,
        },
        parentTask: null,
        parentAutoChanged: false,
        nextOccurrence: null,
      };
    },
    async deleteSubtask(id) {
      return {
        id,
        taskId: "t1",
        title: "Sub",
        completed: false,
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        completedAt: null,
      };
    },
    async restoreSubtask() {
      return [];
    },
    async reorderSubtasks() {
      return [];
    },
    async listTags() {
      return [];
    },
    async listTaskTags() {
      return [];
    },
    async createTag(input) {
      return {
        id: "tag-1",
        name: input.name,
        color: input.color ?? "sage",
        usageCount: 0,
        createdAt: 1,
        updatedAt: 1,
      };
    },
    async updateTag(input) {
      return {
        id: input.id,
        name: input.name ?? "Tag",
        color: input.color ?? "sage",
        usageCount: 0,
        createdAt: 1,
        updatedAt: 2,
      };
    },
    async deleteTag() {},
    async setTaskTags() {
      return [];
    },
    async getGlobalShortcutStatus() {
      return {
        enabled: prefs.globalShortcutEnabled,
        shortcut: prefs.globalShortcut,
        registered: prefs.globalShortcutEnabled,
        conflict: false,
        error: null,
      };
    },
    async retryGlobalShortcut() {
      return {
        enabled: prefs.globalShortcutEnabled,
        shortcut: prefs.globalShortcut,
        registered: prefs.globalShortcutEnabled,
        conflict: false,
        error: null,
      };
    },
    async getQuickCaptureShortcutStatus() {
      return {
        enabled: prefs.quickCaptureEnabled,
        shortcut: prefs.quickCaptureShortcut,
        registered: prefs.quickCaptureEnabled,
        conflict: false,
        error: null,
      };
    },
    async retryQuickCaptureShortcut() {
      return {
        enabled: prefs.quickCaptureEnabled,
        shortcut: prefs.quickCaptureShortcut,
        registered: prefs.quickCaptureEnabled,
        conflict: false,
        error: null,
      };
    },
    async openQuickCapture() {},
    async hideQuickCapture() {},
    async setQuickCaptureHeight() {},
    async sendTestNotification() {},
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
    async clearPendingBackupSelection() {},
    async importBackupFile(_importToken, mode) {
      return { mode, listsImported: 1, tasksImported: 1, recoveryBackupPath: null };
    },
    async getFocusState() {
      return { ...DEFAULT_FOCUS_SNAPSHOT };
    },
    async startFocus(input) {
      return {
        ...DEFAULT_FOCUS_SNAPSHOT,
        activeSessionId: "focus-1",
        taskId: input?.taskId ?? null,
        taskTitle: input?.taskTitle ?? null,
        sessionType: input?.sessionType ?? "focus",
        status: "running",
      };
    },
    async pauseFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, activeSessionId: "focus-1", status: "paused" };
    },
    async resumeFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, activeSessionId: "focus-1", status: "running" };
    },
    async restartFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, activeSessionId: "focus-2", status: "running" };
    },
    async skipFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, sessionType: "shortBreak", status: "idle" };
    },
    async endFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, status: "idle" };
    },
    async getStopwatchState() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT };
    },
    async startStopwatch(input) {
      return {
        ...DEFAULT_STOPWATCH_SNAPSHOT,
        activeEntryId: "sw-1",
        taskId: input.taskId,
        status: "running",
      };
    },
    async pauseStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, activeEntryId: "sw-1", status: "paused" };
    },
    async resumeStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, activeEntryId: "sw-1", status: "running" };
    },
    async stopStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, status: "idle" };
    },
    async listTaskTimeTotals() {
      return [];
    },
    async getTaskTimeHistory(taskId) {
      return {
        taskId,
        estimatedDurationMs: null,
        stopwatchMs: 0,
        manualMs: 0,
        focusMs: 0,
        totalMs: 0,
        entries: [],
      };
    },
    async addManualTimeEntry(input) {
      return {
        id: "te-1",
        taskId: input.taskId,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: Date.now(),
        endedAt: Date.now(),
        durationMs: input.durationMs,
        pausedDurationMs: 0,
        status: "completed",
        notes: input.notes ?? null,
        lastStateChangeAt: Date.now(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    async updateTimeEntry(input) {
      return {
        id: input.id,
        taskId: null,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: Date.now(),
        endedAt: Date.now(),
        durationMs: input.durationMs ?? 0,
        pausedDurationMs: 0,
        status: "completed",
        notes: input.notes ?? null,
        lastStateChangeAt: Date.now(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    async deleteTimeEntry(id) {
      return {
        id,
        taskId: null,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: Date.now(),
        endedAt: Date.now(),
        durationMs: 0,
        pausedDurationMs: 0,
        status: "completed",
        notes: null,
        lastStateChangeAt: Date.now(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    async restoreTimeEntry(entry) {
      return entry;
    },
    async setTaskEstimate(_taskId, estimateMs) {
      return estimateMs;
    },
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

  it("creates, switches, renames, moves tasks between, and deletes lists", async () => {
    const store = createAppStore(createMemoryAdapter());
    await store.getState().initialize();

    expect(await store.getState().deleteList("default")).toBe(false);

    const work = await store.getState().createList("Work");
    expect(work?.name).toBe("Work");
    expect(store.getState().preferences.selectedListId).toBe(work?.id);

    await store.getState().addTask("Work item");
    expect(store.getState().tasks[0]?.listId).toBe(work?.id);

    const taskId = store.getState().tasks[0]?.id ?? "";
    await store.getState().moveTaskToList(taskId, "default");
    expect(store.getState().tasks[0]?.listId).toBe("default");

    await store.getState().selectList("default");
    expect(store.getState().preferences.selectedListId).toBe("default");

    if (work) {
      expect(await store.getState().deleteList(work.id)).toBe(true);
    }
    expect(store.getState().lists).toHaveLength(1);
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

  it("retains startup shortcut conflict warning and clears on retry or disable", async () => {
    const adapter = createMemoryAdapter();
    let conflicted = true;
    adapter.getGlobalShortcutStatus = async () => ({
      enabled: true,
      shortcut: "Ctrl+Shift+Space",
      registered: !conflicted,
      conflict: conflicted,
      error: conflicted
        ? "This shortcut is already in use. Choose another shortcut in Settings."
        : null,
    });
    adapter.retryGlobalShortcut = async () => {
      conflicted = false;
      return {
        enabled: true,
        shortcut: "Ctrl+Shift+Space",
        registered: true,
        conflict: false,
        error: null,
      };
    };

    const store = createAppStore(adapter);
    await store.getState().initialize();
    expect(store.getState().shortcutStatus?.conflict).toBe(true);
    expect(store.getState().shortcutStatus?.registered).toBe(false);
    expect(store.getState().preferences.globalShortcut).toBe("Ctrl+Shift+Space");

    await store.getState().retryGlobalShortcut();
    expect(store.getState().shortcutStatus?.registered).toBe(true);
    expect(store.getState().shortcutStatus?.error).toBeNull();
  });

  it("scopes external refresh queries so lists events skip unrelated tasks/subtasks/time reloads", async () => {
    const adapter = createMemoryAdapter();
    let tasksCalls = 0;
    let subtasksCalls = 0;
    let totalsCalls = 0;
    let listsCalls = 0;

    const origListTasks = adapter.listTasks;
    const origListSubtasks = adapter.listSubtasks;
    const origListTotals = adapter.listTaskTimeTotals;
    const origListLists = adapter.listLists;

    adapter.listTasks = async () => {
      tasksCalls++;
      return origListTasks();
    };
    adapter.listSubtasks = async () => {
      subtasksCalls++;
      return origListSubtasks();
    };
    adapter.listTaskTimeTotals = async () => {
      totalsCalls++;
      return origListTotals();
    };
    adapter.listLists = async () => {
      listsCalls++;
      return origListLists();
    };

    const store = createAppStore(adapter);
    await store.getState().initialize();
    tasksCalls = 0;
    subtasksCalls = 0;
    totalsCalls = 0;
    listsCalls = 0;

    await store.getState().refreshFromExternalEvent("lists");
    expect(listsCalls).toBe(1);
    expect(tasksCalls).toBe(0);
    expect(subtasksCalls).toBe(0);
    expect(totalsCalls).toBe(0);

    // Exact token check: "subtasks" must NOT match "tasks"
    await store.getState().refreshFromExternalEvent("subtasks");
    expect(subtasksCalls).toBe(1);
    expect(tasksCalls).toBe(0);
    expect(totalsCalls).toBe(0);
    expect(listsCalls).toBe(1);

    await store.getState().refreshFromExternalEvent("tasks");
    expect(tasksCalls).toBe(1);
    expect(subtasksCalls).toBe(2);
    expect(totalsCalls).toBe(1);
    expect(listsCalls).toBe(1);

    await store.getState().refreshFromExternalEvent("tasks+lists+time");
    expect(tasksCalls).toBe(2);
    expect(subtasksCalls).toBe(3);
    expect(totalsCalls).toBe(2);
    expect(listsCalls).toBe(2);
  });

  it("tracks dirty editor sources with reference counting before allowing widget destruction", () => {
    const store = createAppStore(createMemoryAdapter());
    const getSources = () =>
      (store.getState() as unknown as { dirtySources?: Record<string, boolean> }).dirtySources ??
      {};

    store.getState().setDirtySource("composer", true);
    store.getState().setDirtySource("background-draft", true);
    expect(Object.keys(getSources())).toEqual(["composer", "background-draft"]);

    store.getState().setDirtySource("composer", false);
    expect(Object.keys(getSources())).toEqual(["background-draft"]);

    store.getState().setDirtySource("background-draft", false);
    expect(Object.keys(getSources())).toEqual([]);
  });
});
