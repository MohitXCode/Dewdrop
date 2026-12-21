export type FocusSessionType = "focus" | "shortBreak" | "longBreak";

export type FocusSessionStatus = "idle" | "running" | "paused" | "completed" | "cancelled";

export interface FocusSession {
  id: string;
  taskId: string | null;
  taskTitleSnapshot: string | null;
  sessionType: FocusSessionType;
  plannedDurationMs: number;
  actualFocusedMs: number;
  pausedDurationMs: number;
  cyclePosition: number;
  status: FocusSessionStatus;
  startedAt: number;
  endedAt: number | null;
  lastStateChangeAt: number;
  updatedAt: number;
}

export interface FocusTimerSnapshot {
  activeSessionId: string | null;
  taskId: string | null;
  taskTitle: string | null;
  sessionType: FocusSessionType;
  status: FocusSessionStatus;
  plannedDurationMs: number;
  remainingMs: number;
  elapsedMs: number;
  pausedDurationMs: number;
  cyclePosition: number;
  completedFocusCount: number;
  sessionsBeforeLongBreak: number;
  serverTimeMs: number;
  lastCompletedType: FocusSessionType | null;
}

export interface StartFocusInput {
  taskId?: string | null;
  taskTitle?: string | null;
  sessionType?: FocusSessionType;
}

export const DEFAULT_FOCUS_SNAPSHOT: FocusTimerSnapshot = {
  activeSessionId: null,
  taskId: null,
  taskTitle: null,
  sessionType: "focus",
  status: "idle",
  plannedDurationMs: 25 * 60_000,
  remainingMs: 25 * 60_000,
  elapsedMs: 0,
  pausedDurationMs: 0,
  cyclePosition: 1,
  completedFocusCount: 0,
  sessionsBeforeLongBreak: 4,
  serverTimeMs: 0,
  lastCompletedType: null,
};

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getFocusTypeLabel(type: FocusSessionType): string {
  switch (type) {
    case "shortBreak":
      return "Short Break";
    case "longBreak":
      return "Long Break";
    default:
      return "Focus";
  }
}
