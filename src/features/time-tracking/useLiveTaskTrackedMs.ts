import { useEffect, useState } from "react";
import { useAppStore } from "@/stores/useAppStore";

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Returns persisted tracked milliseconds plus live monotonic elapsed time for any active
 * stopwatch or Focus session linked to `taskId`. Only subscribes to ticks for the active task
 * so unrelated task rows never re-render.
 */
export function useLiveTaskTrackedMs(taskId: string, persistedMs: number): number {
  const swActiveForTask = useAppStore(
    (s) =>
      s.stopwatchState.taskId === taskId &&
      (s.stopwatchState.status === "running" || s.stopwatchState.status === "paused"),
  );
  const swStatus = useAppStore((s) =>
    s.stopwatchState.taskId === taskId ? s.stopwatchState.status : "idle",
  );
  const swElapsedMs = useAppStore((s) =>
    s.stopwatchState.taskId === taskId ? s.stopwatchState.elapsedMs : 0,
  );
  const swReceivedAt = useAppStore((s) =>
    s.stopwatchState.taskId === taskId ? s.stopwatchReceivedAt : 0,
  );

  const includeFocus = useAppStore((s) => s.preferences.includeFocusInTimeTotals);
  const focusActiveForTask = useAppStore(
    (s) =>
      includeFocus &&
      s.focusState.taskId === taskId &&
      s.focusState.sessionType === "focus" &&
      (s.focusState.status === "running" || s.focusState.status === "paused"),
  );
  const focusStatus = useAppStore((s) =>
    s.focusState.taskId === taskId ? s.focusState.status : "idle",
  );
  const focusPlannedMs = useAppStore((s) =>
    s.focusState.taskId === taskId ? s.focusState.plannedDurationMs : 0,
  );
  const focusRemainingMs = useAppStore((s) =>
    s.focusState.taskId === taskId ? s.focusState.remainingMs : 0,
  );
  const focusReceivedAt = useAppStore((s) =>
    s.focusState.taskId === taskId ? s.focusStateReceivedAt : 0,
  );

  const isRunning =
    (swActiveForTask && swStatus === "running") ||
    (focusActiveForTask && focusStatus === "running");

  const [nowMs, setNowMs] = useState<number>(() => monotonicNow());
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setNowMs(monotonicNow()), 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  let activeDeltaMs = 0;
  if (swActiveForTask) {
    const runningExtra =
      swStatus === "running" && swReceivedAt > 0 ? Math.max(0, nowMs - swReceivedAt) : 0;
    activeDeltaMs += Math.max(0, swElapsedMs + runningExtra);
  }
  if (focusActiveForTask) {
    const runningExtra =
      focusStatus === "running" && focusReceivedAt > 0 ? Math.max(0, nowMs - focusReceivedAt) : 0;
    const currentRemaining = Math.max(0, focusRemainingMs - runningExtra);
    activeDeltaMs += Math.max(0, focusPlannedMs - currentRemaining);
  }

  return Math.max(0, persistedMs) + activeDeltaMs;
}
