import { describe, expect, it, vi } from "vitest";
import { computeDisplayRemainingMs } from "@/features/focus/useDisplayRemainingMs";
import { createAppStore } from "@/stores/useAppStore";
import { formatCountdown, getFocusTypeLabel, type FocusTimerSnapshot } from "@/types/focus";
import type { DewdropAdapter } from "@/services/dewdropService";

const activeSnapshot: FocusTimerSnapshot = {
  activeSessionId: "sess-1",
  taskId: "task-a",
  taskTitle: "Alpha task",
  sessionType: "focus",
  status: "running",
  plannedDurationMs: 25 * 60_000,
  remainingMs: 20 * 60_000,
  elapsedMs: 5 * 60_000,
  pausedDurationMs: 0,
  cyclePosition: 1,
  completedFocusCount: 0,
  sessionsBeforeLongBreak: 4,
  serverTimeMs: 1_000_000,
  lastCompletedType: null,
};

describe("focus helpers", () => {
  it("formats countdown values with tabular leading zeroes and clamps negatives", () => {
    expect(formatCountdown(25 * 60_000)).toBe("25:00");
    expect(formatCountdown(59_001)).toBe("01:00");
    expect(formatCountdown(59_000)).toBe("00:59");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-5_000)).toBe("00:00");
  });

  it("maps session types to readable labels", () => {
    expect(getFocusTypeLabel("focus")).toBe("Focus");
    expect(getFocusTypeLabel("shortBreak")).toBe("Short Break");
    expect(getFocusTypeLabel("longBreak")).toBe("Long Break");
  });

  it("computes remaining ms from shared monotonic anchor without resetting on remount", () => {
    expect(computeDisplayRemainingMs("running", 60_000, 10_000, 15_000)).toBe(55_000);
    expect(computeDisplayRemainingMs("running", 60_000, 10_000, 80_000)).toBe(0);
    expect(computeDisplayRemainingMs("paused", 60_000, 10_000, 25_000)).toBe(60_000);
    expect(computeDisplayRemainingMs("idle", 1_500_000, 0, 25_000)).toBe(1_500_000);
  });

  it("reopens same active task and asks confirmation before replacing with a different task", async () => {
    const startFocusMock = vi.fn().mockResolvedValue({
      ...activeSnapshot,
      activeSessionId: "sess-2",
      taskId: "task-b",
      taskTitle: "Beta task",
    });
    const store = createAppStore({
      startFocus: startFocusMock,
    } as unknown as DewdropAdapter);

    store.setState({ focusState: activeSnapshot, focusStateReceivedAt: 100 });

    // Same task -> simply reopens Focus Mode, no backend call.
    await store.getState().startFocus({ taskId: "task-a", taskTitle: "Alpha task" });
    expect(store.getState().isFocusOpen).toBe(true);
    expect(store.getState().pendingFocusReplacement).toBeNull();
    expect(startFocusMock).not.toHaveBeenCalled();

    // Different task -> opens confirmation instead of silently replacing.
    await store.getState().startFocus({ taskId: "task-b", taskTitle: "Beta task" });
    expect(store.getState().pendingFocusReplacement).toEqual({
      taskId: "task-b",
      taskTitle: "Beta task",
    });
    expect(startFocusMock).not.toHaveBeenCalled();

    // Cancel keeps current session untouched.
    store.getState().cancelFocusReplacement();
    expect(store.getState().pendingFocusReplacement).toBeNull();

    // Confirm replaces the session once.
    await store.getState().startFocus({ taskId: "task-b", taskTitle: "Beta task" });
    await store.getState().confirmFocusReplacement();
    expect(startFocusMock).toHaveBeenCalledTimes(1);
    expect(store.getState().focusState.taskId).toBe("task-b");
    expect(store.getState().pendingFocusReplacement).toBeNull();
  });

  it("ignores out-of-order focus-state push events for the same session", () => {
    const store = createAppStore({} as unknown as DewdropAdapter);
    store.setState({ focusState: activeSnapshot, focusStateReceivedAt: 500 });

    store.getState().receiveFocusEvent({
      ...activeSnapshot,
      serverTimeMs: 999_000,
      remainingMs: 21 * 60_000,
    });
    expect(store.getState().focusState.remainingMs).toBe(20 * 60_000);

    store.getState().receiveFocusEvent({
      ...activeSnapshot,
      serverTimeMs: 1_005_000,
      remainingMs: 19 * 60_000,
    });
    expect(store.getState().focusState.remainingMs).toBe(19 * 60_000);
  });
});
