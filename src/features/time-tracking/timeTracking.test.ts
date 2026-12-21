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
});
