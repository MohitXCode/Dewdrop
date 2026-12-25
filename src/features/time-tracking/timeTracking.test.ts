import { describe, expect, it, vi } from "vitest";
import { createAppStore } from "@/stores/useAppStore";
import type { DewdropAdapter } from "@/services/dewdropService";
import { DEFAULT_STOPWATCH_SNAPSHOT } from "@/types/timeTracking";
import { DEFAULT_FOCUS_SNAPSHOT } from "@/types/focus";

describe("time tracking store", () => {
  it("requests confirmation before switching from an active stopwatch or focus session", async () => {
    const startStopwatchMock = vi.fn().mockResolvedValue({
      ...DEFAULT_STOPWATCH_SNAPSHOT,
      activeEntryId: "sw-2",
      taskId: "t2",
      taskTitle: "Beta",
      status: "running",
      serverTimeMs: 2000,
    });
    const listTotalsMock = vi.fn().mockResolvedValue([]);
    const getFocusMock = vi.fn().mockResolvedValue(DEFAULT_FOCUS_SNAPSHOT);

    const store = createAppStore({
      startStopwatch: startStopwatchMock,
      listTaskTimeTotals: listTotalsMock,
      getFocusState: getFocusMock,
    } as unknown as DewdropAdapter);

    // Active stopwatch on t1 -> switching to t2 asks confirmation.
    store.setState({
      stopwatchState: {
        ...DEFAULT_STOPWATCH_SNAPSHOT,
        activeEntryId: "sw-1",
        taskId: "t1",
        taskTitle: "Alpha",
        status: "running",
        serverTimeMs: 1000,
      },
    });

    await store.getState().startStopwatch("t2", "Beta");
    expect(store.getState().pendingStopwatchSwitch).toEqual({ taskId: "t2", taskTitle: "Beta" });
    expect(startStopwatchMock).not.toHaveBeenCalled();

    // Cancel keeps current timer.
    store.getState().cancelStopwatchSwitch();
    expect(store.getState().pendingStopwatchSwitch).toBeNull();

    // Confirm switches atomically.
    await store.getState().startStopwatch("t2", "Beta");
    await store.getState().confirmStopwatchSwitch();
    expect(startStopwatchMock).toHaveBeenCalledTimes(1);
    expect(store.getState().stopwatchState.taskId).toBe("t2");
    expect(store.getState().pendingStopwatchSwitch).toBeNull();
  });

  it("ignores out-of-order stopwatch push events for the same active entry", () => {
    const store = createAppStore({} as unknown as DewdropAdapter);
    const active = {
      ...DEFAULT_STOPWATCH_SNAPSHOT,
      activeEntryId: "sw-1",
      taskId: "t1",
      status: "running" as const,
      elapsedMs: 10_000,
      serverTimeMs: 5_000,
    };
    store.setState({ stopwatchState: active, stopwatchReceivedAt: 100 });

    store.getState().receiveStopwatchEvent({
      ...active,
      elapsedMs: 8_000,
      serverTimeMs: 4_000,
    });
    expect(store.getState().stopwatchState.elapsedMs).toBe(10_000);

    store.getState().receiveStopwatchEvent({
      ...active,
      elapsedMs: 15_000,
      serverTimeMs: 10_000,
    });
    expect(store.getState().stopwatchState.elapsedMs).toBe(15_000);
  });

  it("refreshes taskTimeTotals and open timeHistory immediately across consecutive Focus completions without user interaction", async () => {
    let totalsCall = 0;
    const listTotalsMock = vi.fn().mockImplementation(async () => {
      totalsCall += 1;
      return [
        {
          taskId: "t1",
          stopwatchMs: 0,
          manualMs: 0,
          focusMs: totalsCall === 1 ? 60_000 : 120_000,
          totalMs: totalsCall === 1 ? 60_000 : 120_000,
        },
      ];
    });
    const getHistoryMock = vi.fn().mockResolvedValue({
      taskId: "t1",
      estimatedDurationMs: 180_000,
      stopwatchMs: 0,
      manualMs: 0,
      focusMs: 120_000,
      totalMs: 120_000,
      entries: [],
    });

    const store = createAppStore({
      listTaskTimeTotals: listTotalsMock,
      getTaskTimeHistory: getHistoryMock,
    } as unknown as DewdropAdapter);

    store.setState({
      timeHistoryTaskId: "t1",
      focusState: {
        ...DEFAULT_FOCUS_SNAPSHOT,
        activeSessionId: "f-1",
        taskId: "t1",
        sessionType: "focus",
        status: "running",
        completedFocusCount: 0,
        serverTimeMs: 1000,
      },
    });

    // Session 1 completes naturally -> transitions to short_break
    store.getState().receiveFocusEvent({
      ...DEFAULT_FOCUS_SNAPSHOT,
      activeSessionId: null,
      taskId: "t1",
      sessionType: "shortBreak",
      status: "idle",
      completedFocusCount: 1,
      serverTimeMs: 61_000,
    });

    await vi.waitFor(() => {
      expect(store.getState().taskTimeTotals.t1?.totalMs).toBe(60_000);
    });

    // Session 2 starts and completes naturally -> totals update immediately to 120_000 (2m)
    store.getState().receiveFocusEvent({
      ...DEFAULT_FOCUS_SNAPSHOT,
      activeSessionId: "f-2",
      taskId: "t1",
      sessionType: "focus",
      status: "running",
      completedFocusCount: 1,
      serverTimeMs: 62_000,
    });
    store.getState().receiveFocusEvent({
      ...DEFAULT_FOCUS_SNAPSHOT,
      activeSessionId: null,
      taskId: "t1",
      sessionType: "shortBreak",
      status: "idle",
      completedFocusCount: 2,
      serverTimeMs: 122_000,
    });

    await vi.waitFor(() => {
      expect(store.getState().taskTimeTotals.t1?.totalMs).toBe(120_000);
      expect(store.getState().timeHistory?.totalMs).toBe(120_000);
    });
  });

  it("ignores out-of-order Focus events and updates task estimates immediately", async () => {
    const setEstimateMock = vi.fn().mockResolvedValue(1_800_000);
    const listTotalsMock = vi.fn().mockResolvedValue([]);
    const getHistoryMock = vi.fn().mockResolvedValue({
      taskId: "t1",
      estimatedDurationMs: 1_800_000,
      stopwatchMs: 0,
      manualMs: 0,
      focusMs: 0,
      totalMs: 0,
      entries: [],
    });
    const store = createAppStore({
      setTaskEstimate: setEstimateMock,
      listTaskTimeTotals: listTotalsMock,
      getTaskTimeHistory: getHistoryMock,
    } as unknown as DewdropAdapter);

    store.setState({
      tasks: [
        {
          id: "t1",
          listId: "default",
          title: "Estimate task",
          completed: false,
          priority: "none",
          dueDate: null,
          reminderAt: null,
          reminderFiredAt: null,
          recurrenceRule: null,
          recurrenceSeriesId: null,
          position: 0,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      timeHistoryTaskId: "t1",
      focusState: {
        ...DEFAULT_FOCUS_SNAPSHOT,
        activeSessionId: "f-1",
        status: "running",
        remainingMs: 50_000,
        serverTimeMs: 10_000,
      },
    });

    store.getState().receiveFocusEvent({
      ...DEFAULT_FOCUS_SNAPSHOT,
      activeSessionId: "f-1",
      status: "running",
      remainingMs: 55_000,
      serverTimeMs: 5_000,
    });
    expect(store.getState().focusState.remainingMs).toBe(50_000);

    const ok = await store.getState().setTaskEstimate("t1", 1_800_000);
    expect(ok).toBe(true);
    expect(store.getState().timeHistory?.estimatedDurationMs).toBe(1_800_000);
    expect(listTotalsMock).toHaveBeenCalled();
  });
});
