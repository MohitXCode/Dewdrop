import { Timer } from "lucide-react";
import { useDisplayRemainingMs } from "@/features/focus/useDisplayRemainingMs";
import { useAppStore } from "@/stores/useAppStore";
import { formatCountdown, getFocusTypeLabel } from "@/types/focus";

export function CompactFocusBar() {
  const focusState = useAppStore((s) => s.focusState);
  const openFocus = useAppStore((s) => s.openFocus);
  const remainingMs = useDisplayRemainingMs();

  if (focusState.status !== "running" && focusState.status !== "paused") {
    return null;
  }

  return (
    <button
      type="button"
      onClick={openFocus}
      aria-label={`Open Focus Mode (${getFocusTypeLabel(focusState.sessionType)}, ${formatCountdown(remainingMs)} remaining)`}
      className="dewdrop-focus mx-4 mt-1.5 flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] transition-opacity hover:opacity-90"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <Timer className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span className="truncate">
          {focusState.taskTitle || getFocusTypeLabel(focusState.sessionType)}
          {focusState.status === "paused" ? " (Paused)" : ""}
        </span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{formatCountdown(remainingMs)}</span>
    </button>
  );
}
