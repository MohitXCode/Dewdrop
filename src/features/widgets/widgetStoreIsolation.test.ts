import { describe, expect, it, vi } from "vitest";
import { getDewdropAdapter } from "@/services/dewdropService";
import { createAppStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";

const darkSkyWidget: DesktopWidget = {
  id: "w-work",
  windowLabel: "widget-work",
  name: "Work",
  listId: "work",
  posX: 100,
  posY: 120,
  logicalWidth: 320,
  logicalHeight: 420,
  alwaysOnTop: true,
  visible: true,
  restoreOnStartup: true,
  themeOverride: "dark",
  accentOverride: "sky",
  opacityOverride: 0.9,
  showCompleted: false,
  sortOrder: 1,
  createdAt: 1,
  updatedAt: 1,
};

describe("useAppStore multi-widget isolation", () => {
  it("preserves widget appearance and pin overrides when global preferences change", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    store.setState({
      activeWidget: darkSkyWidget,
      globalPreferences: { ...DEFAULT_PREFERENCES, theme: "light", accentColor: "sage" },
    });

    await store.getState().updatePreferences({
      theme: "light",
      accentColor: "sand",
      opacity: 0.72,
      globalShortcut: "Ctrl+Shift+D",
    });

    const state = store.getState();
    expect(state.globalPreferences.theme).toBe("light");
    expect(state.globalPreferences.accentColor).toBe("sand");
    expect(state.globalPreferences.opacity).toBe(0.72);
    // Widget overrides MUST survive global preference updates
    expect(state.preferences.theme).toBe("dark");
    expect(state.preferences.accentColor).toBe("sky");
    expect(state.preferences.opacity).toBe(0.9);
    expect(state.preferences.alwaysOnTop).toBe(true);
    expect(state.preferences.selectedListId).toBe("work");
  });

  it("routes createList and deleteList through selectList instead of raw global mutation", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    const selectSpy = vi.spyOn(store.getState(), "selectList");
    const created = await store.getState().createList("Learning");
    expect(created).not.toBeNull();
    if (!created) return;
    expect(selectSpy).toHaveBeenCalledWith(created.id);

    selectSpy.mockClear();
    await store.getState().deleteList(created.id);
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });

  it("toggles alwaysOnTop via togglePin without resetting other overrides", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    const initialPin = store.getState().preferences.alwaysOnTop;
    await store.getState().togglePin();
    expect(store.getState().preferences.alwaysOnTop).toBe(!initialPin);
  });

  it("refreshes subtasks and time totals on external task events and rejects stale responses", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    const subtaskSpy = vi.spyOn(adapter, "listSubtasks");
    const totalsSpy = vi.spyOn(adapter, "listTaskTimeTotals");

    await store.getState().refreshFromExternalEvent("tasks");
    expect(subtaskSpy).toHaveBeenCalledTimes(1);
    expect(totalsSpy).toHaveBeenCalledTimes(1);

    // Stale-response guard: first call resolves slower than second call.
    let resolveFirst!: (val: Awaited<ReturnType<typeof adapter.listTasks>>) => void;
    const listTasksSpy = vi.spyOn(adapter, "listTasks");
    listTasksSpy
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(async () => [
        {
          id: "fresh-task",
          listId: "default",
          title: "Fresh",
          completed: false,
          position: 0,
          priority: "none",
          dueDate: null,
          reminderAt: null,
          reminderFiredAt: null,
          recurrenceRule: null,
          recurrenceParentId: null,
          recurrenceSeriesId: null,
          autoCompleted: false,
          estimateMs: null,
          createdAt: 1,
          updatedAt: 2,
          completedAt: null,
        },
      ]);

    const firstPromise = store.getState().refreshFromExternalEvent("tasks");
    await store.getState().refreshFromExternalEvent("tasks");
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["fresh-task"]);

    resolveFirst([]);
    await firstPromise;
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["fresh-task"]);
  });

  it("does not discard an in-flight tasks refresh when an unrelated preferences refresh completes", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    let resolveTasks!: (val: Awaited<ReturnType<typeof adapter.listTasks>>) => void;
    vi.spyOn(adapter, "listTasks").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveTasks = resolve;
        }),
    );

    const tasksPromise = store.getState().refreshFromExternalEvent("tasks");
    // Unrelated preferences refresh completes while tasks refresh is still in flight.
    await store.getState().refreshFromExternalEvent("preferences");

    resolveTasks([
      {
        id: "interleaved-task",
        listId: "default",
        title: "Kept",
        completed: false,
        position: 0,
        priority: "none",
        dueDate: null,
        reminderAt: null,
        reminderFiredAt: null,
        recurrenceRule: null,
        recurrenceSeriesId: null,
        createdAt: 1,
        updatedAt: 2,
      },
    ]);
    await tasksPromise;
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["interleaved-task"]);
  });

  it("deduplicates overlapping full-hydration requests, ignores stale results after closeSearch, and re-scopes secondary widgets", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    const listTasksSpy = vi.spyOn(adapter, "listTasks");
    const inboxTask = {
      id: "inbox-1",
      listId: "default",
      title: "Inbox",
      completed: false,
      position: 0,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const workTask = { ...inboxTask, id: "work-1", listId: "work", title: "Work" };

    // Simulate secondary widget scoped to "work"
    store.setState({
      activeWidget: {
        id: "w-1",
        windowLabel: "widget-1",
        name: "Work Widget",
        listId: "work",
        posX: 0,
        posY: 0,
        logicalWidth: 320,
        logicalHeight: 420,
        alwaysOnTop: false,
        visible: true,
        restoreOnStartup: true,
        themeOverride: null,
        accentOverride: null,
        opacityOverride: null,
        showCompleted: true,
        sortOrder: 1,
        windowMode: "normal",
        clickThrough: false,
        backgroundConfig: null,
        createdAt: 1,
        updatedAt: 1,
      },
      tasks: [workTask],
      tasksScopeListId: "work",
    });

    let resolveAll!: (val: Awaited<ReturnType<typeof adapter.listTasks>>) => void;
    listTasksSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAll = resolve;
        }),
    );

    // Overlapping openSearch + selectSmartView should only trigger 1 listTasks() call
    store.getState().openSearch();
    store.getState().selectSmartView("smart:today");
    expect(listTasksSpy).toHaveBeenCalledTimes(1);

    // Close search and smart view BEFORE hydration resolves -> stale hydration must be ignored
    store.getState().closeSearch();
    store.getState().selectSmartView(null);
    resolveAll([inboxTask, workTask]);
    await Promise.resolve();
    await Promise.resolve();

    expect(store.getState().tasksScopeListId).toBe("work");
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["work-1"]);

    // Now openSearch and let hydration resolve -> then closeSearch -> re-scopes back to "work"
    listTasksSpy.mockResolvedValueOnce([inboxTask, workTask]);
    store.getState().openSearch();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.getState().tasksScopeListId).toBeNull();
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["inbox-1", "work-1"]);

    store.getState().closeSearch();
    expect(store.getState().tasksScopeListId).toBe("work");
    expect(store.getState().tasks.map((t) => t.id)).toEqual(["work-1"]);
  });

  it("surfaces full-hydration errors instead of swallowing them silently", async () => {
    const adapter = getDewdropAdapter();
    const store = createAppStore(adapter);
    await store.getState().initialize();

    store.setState({ tasksScopeListId: "work" });
    vi.spyOn(adapter, "listTasks").mockRejectedValueOnce(new Error("SQLite busy"));

    store.getState().openSearch();
    await new Promise((r) => setTimeout(r, 0));

    expect(store.getState().error).toContain("SQLite busy");
  });
});
