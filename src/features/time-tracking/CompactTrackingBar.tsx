import { useEffect, useState } from "react";
import { Clock, Pause, Play, Square } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { formatElapsedClock } from "@/utils/duration";

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function CompactTrackingBar() {
  const sw = useAppStore((s) => s.stopwatchState);
  const receivedAt = useAppStore((s) => s.stopwatchReceivedAt);
  const pendingSwitch = useAppStore((s) => s.pendingStopwatchSwitch);
  const pauseStopwatch = useAppStore((s) => s.pauseStopwatch);
  const resumeStopwatch = useAppStore((s) => s.resumeStopwatch);
  const stopStopwatch = useAppStore((s) => s.stopStopwatch);
  const openTimeHistory = useAppStore((s) => s.openTimeHistory);
  const confirmStopwatchSwitch = useAppStore((s) => s.confirmStopwatchSwitch);
  const cancelStopwatchSwitch = useAppStore((s) => s.cancelStopwatchSwitch);

  const [nowMs, setNowMs] = useState<number>(() => monotonicNow());
  useEffect(() => {
    if (sw.status !== "running") return;
    const id = window.setInterval(() => setNowMs(monotonicNow()), 500);
    return () => window.clearInterval(id);
  }, [sw.status]);

  const elapsedMs =
    sw.status === "running" && receivedAt > 0
      ? sw.elapsedMs + Math.max(0, nowMs - receivedAt)
      : sw.elapsedMs;

  if (pendingSwitch) {
    return (
      <div
        role="alertdialog"
        aria-label="Switch active timer"
        className="mx-4 mt-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]"
      >
        <span className="min-w-0 flex-1 leading-snug">
          Save current timer and track{" "}
          <strong className="font-semibold">{pendingSwitch.taskTitle || "this task"}</strong>?
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void confirmStopwatchSwitch()}
            className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            Switch
          </button>
          <button
            type="button"
            onClick={cancelStopwatchSwitch}
            className="dewdrop-focus rounded px-1.5 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-row)]"
          >
            Keep
          </button>
        </div>
      </div>
    );
  }

  if (sw.status !== "running" && sw.status !== "paused") {
    return null;
  }

  const isRunning = sw.status === "running";

  return (
    <div className="mx-4 mt-1.5 flex flex-col gap-1">
      {sw.uncertainGapMs !== null && sw.uncertainGapMs > 0 && (
        <div
          role="status"
          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-1 text-[10.5px] text-[var(--text-secondary)]"
        >
          Recovered paused after unexpected gap (
          {Math.max(1, Math.round(sw.uncertainGapMs / 60_000))}m unverified — not added).
        </div>
      )}
      <div
        role="status"
        aria-label={`Time tracking ${isRunning ? "running" : "paused"} for ${sw.taskTitle || "task"}`}
        className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)]"
      >
        <button
          type="button"
          onClick={() => sw.taskId && void openTimeHistory(sw.taskId)}
          className="dewdrop-focus flex min-w-0 flex-1 items-center gap-1.5 rounded text-left"
        >
          <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <span className="truncate">
            {sw.taskTitle || "Task"}
            {!isRunning ? " (Paused)" : ""}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <span className="pr-1 font-semibold tabular-nums">{formatElapsedClock(elapsedMs)}</span>
          <button
            type="button"
            onClick={() => void (isRunning ? pauseStopwatch() : resumeStopwatch())}
            aria-label={isRunning ? "Pause stopwatch" : "Resume stopwatch"}
            className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)]"
          >
            {isRunning ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void stopStopwatch()}
            aria-label="Stop and save stopwatch"
            className="dewdrop-focus inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
          >
            <Square className="h-2.5 w-2.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
