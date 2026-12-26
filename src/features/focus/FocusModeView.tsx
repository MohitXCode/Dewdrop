import { useMemo, useState } from "react";
import { ArrowLeft, Pause, Play, RotateCcw, SkipForward, Square } from "lucide-react";
import { useDisplayRemainingMs } from "@/features/focus/useDisplayRemainingMs";
import { useAppStore } from "@/stores/useAppStore";
import { formatCountdown, getFocusTypeLabel } from "@/types/focus";

const RING_RADIUS = 64;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function FocusModeView() {
  const focusState = useAppStore((s) => s.focusState);
  const pendingFocusReplacement = useAppStore((s) => s.pendingFocusReplacement);
  const confirmFocusReplacement = useAppStore((s) => s.confirmFocusReplacement);
  const cancelFocusReplacement = useAppStore((s) => s.cancelFocusReplacement);
  const closeFocus = useAppStore((s) => s.closeFocus);
  const startFocus = useAppStore((s) => s.startFocus);
  const pauseFocus = useAppStore((s) => s.pauseFocus);
  const resumeFocus = useAppStore((s) => s.resumeFocus);
  const restartFocus = useAppStore((s) => s.restartFocus);
  const skipFocus = useAppStore((s) => s.skipFocus);
  const endFocus = useAppStore((s) => s.endFocus);
  const tasks = useAppStore((s) => s.tasks);
  const openTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [confirmEnd, setConfirmEnd] = useState(false);

  const remainingMs = useDisplayRemainingMs();
  const progress =
    focusState.plannedDurationMs > 0
      ? Math.min(1, Math.max(0, 1 - remainingMs / focusState.plannedDurationMs))
      : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const effectiveSelectedTaskId = openTasks.some((t) => t.id === selectedTaskId)
    ? selectedTaskId
    : "";

  const isRunning = focusState.status === "running";
  const isPaused = focusState.status === "paused";
  const isActive = isRunning || isPaused;
  const label = getFocusTypeLabel(focusState.sessionType);
  const totalDots = Math.max(1, focusState.sessionsBeforeLongBreak);

  const handleEndClick = () => {
    if (isActive && focusState.elapsedMs >= 60_000 && !confirmEnd) {
      setConfirmEnd(true);
      return;
    }
    setConfirmEnd(false);
    void endFocus();
  };

  return (
    <section
      aria-label="Focus Mode"
      className="dewdrop-panel-enter flex min-h-0 flex-1 flex-col items-center justify-between px-4 py-2"
    >
      {/* Top row: Return to tasks + session label */}
      <div className="flex w-full items-center justify-between">
        <button
          type="button"
          onClick={closeFocus}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Tasks
        </button>
        <span
          role="status"
          aria-live="polite"
          className="text-[11.5px] font-semibold tracking-wide text-[var(--accent-primary)] uppercase"
        >
          {label}
          {isPaused ? " · Paused" : ""}
        </span>
      </div>

      {/* Center: Circular SVG progress ring + countdown */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-1">
        <div
          className="relative flex shrink-0 items-center justify-center"
          style={{ width: "clamp(108px, 34vh, 156px)", height: "clamp(108px, 34vh, 156px)" }}
        >
          <svg viewBox="0 0 156 156" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle
              cx="78"
              cy="78"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="6"
            />
            <circle
              cx="78"
              cy="78"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeOpacity={progress > 0 ? 1 : 0}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 320ms var(--motion-ease)" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className="font-semibold tracking-tight text-[var(--text-primary)] tabular-nums"
              style={{ fontSize: "clamp(26px, 9vh, 36px)" }}
              aria-label={`${label} timer ${formatCountdown(remainingMs)}`}
            >
              {formatCountdown(remainingMs)}
            </span>
          </div>
        </div>

        {/* Active task title or idle task selector */}
        {focusState.taskTitle ? (
          <p className="line-clamp-2 max-w-[240px] shrink-0 text-center text-[12px] font-medium leading-snug text-[var(--text-secondary)]">
            {focusState.taskTitle}
          </p>
        ) : !isActive && focusState.sessionType === "focus" && openTasks.length > 0 ? (
          <div className="flex w-full max-w-[220px] shrink-0 items-center justify-center">
            <select
              aria-label="Link focus session to task"
              value={effectiveSelectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="dewdrop-focus w-full truncate rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
            >
              <option value="">Standalone session (optional task)</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="shrink-0 text-[11.5px] text-[var(--text-muted)]">
            {focusState.sessionType !== "focus"
              ? `${getFocusTypeLabel(focusState.sessionType)} · not tracked to tasks`
              : focusState.lastCompletedType
                ? `${getFocusTypeLabel(focusState.lastCompletedType)} complete`
                : "Standalone session"}
          </p>
        )}

        {/* Session cycle dots */}
        <div
          className="flex items-center gap-1.5 pt-1"
          aria-label={`Session ${focusState.cyclePosition} of ${totalDots}`}
        >
          {Array.from({ length: totalDots }).map((_, idx) => {
            const done = idx < focusState.completedFocusCount;
            const current = idx === focusState.cyclePosition - 1 && !done;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className={`h-2 w-2 rounded-full transition-colors ${
                  done
                    ? "bg-[var(--accent-primary)]"
                    : current
                      ? "bg-[var(--accent-primary)]/45 ring-1 ring-[var(--accent-primary)]"
                      : "bg-[var(--border-subtle)]"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Bottom controls */}
      <div className="flex w-full shrink-0 flex-col items-center gap-2 pt-2 pb-1">
        {pendingFocusReplacement ? (
          <div
            role="alertdialog"
            aria-label="Replace active focus session"
            className="flex w-full max-w-[270px] flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3 py-2 text-center text-[11.5px]"
          >
            <span className="text-[var(--text-primary)]">
              Switch focus to{" "}
              <strong className="font-semibold">
                {pendingFocusReplacement.taskTitle || "another task"}
              </strong>
              ? Elapsed time will be saved.
            </span>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void confirmFocusReplacement()}
                className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2.5 py-0.5 font-medium text-[var(--accent-contrast)] hover:opacity-90"
              >
                Switch
              </button>
              <button
                type="button"
                onClick={cancelFocusReplacement}
                className="dewdrop-focus rounded px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-row)]"
              >
                Keep current
              </button>
            </div>
          </div>
        ) : confirmEnd ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3 py-1.5 text-[11.5px]">
            <span className="text-[var(--text-primary)]">End session?</span>
            <button
              type="button"
              onClick={handleEndClick}
              className="dewdrop-focus rounded px-2 py-0.5 font-medium text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
            >
              End
            </button>
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              className="dewdrop-focus rounded px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-row)]"
            >
              Keep
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void restartFocus()}
              aria-label="Restart session"
              title="Restart"
              className="dewdrop-focus inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (isRunning) void pauseFocus();
                else if (isPaused) void resumeFocus();
                else {
                  const chosen = openTasks.find((t) => t.id === effectiveSelectedTaskId);
                  void startFocus(
                    chosen ? { taskId: chosen.id, taskTitle: chosen.title } : undefined,
                  );
                }
              }}
              aria-label={
                isRunning
                  ? "Pause focus timer"
                  : isPaused
                    ? "Resume focus timer"
                    : "Start focus timer"
              }
              className="dewdrop-focus inline-flex h-11 min-w-[104px] items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-[13px] font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {isPaused ? "Resume" : "Start"}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void skipFocus()}
              aria-label="Skip to next phase"
              title="Skip"
              className="dewdrop-focus inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>

            {isActive && (
              <button
                type="button"
                onClick={handleEndClick}
                aria-label="End focus session"
                title="End session"
                className="dewdrop-focus inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
