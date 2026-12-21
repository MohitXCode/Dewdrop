export type TimeEntrySource = "stopwatch" | "manual";
export type TimeEntryStatus = "running" | "paused" | "completed";

export interface TimeEntry {
  id: string;
  taskId: string | null;
  taskTitleSnapshot: string | null;
  source: TimeEntrySource;
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  pausedDurationMs: number;
  status: TimeEntryStatus;
  notes: string | null;
  lastStateChangeAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface ActiveStopwatchSnapshot {
  activeEntryId: string | null;
  taskId: string | null;
  taskTitle: string | null;
  status: "idle" | "running" | "paused";
  elapsedMs: number;
  pausedDurationMs: number;
  startedAt: number | null;
  uncertainGapMs: number | null;
  serverTimeMs: number;
}

export interface TaskTimeTotal {
  taskId: string;
  stopwatchMs: number;
  manualMs: number;
  focusMs: number;
  totalMs: number;
}

export interface HistoryItem {
  id: string;
  source: "stopwatch" | "manual" | "focus";
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  pausedDurationMs: number;
  status: string;
  notes: string | null;
  editable: boolean;
}

export interface TaskTimeHistory {
  taskId: string;
  estimatedDurationMs: number | null;
  stopwatchMs: number;
  manualMs: number;
  focusMs: number;
  totalMs: number;
  entries: HistoryItem[];
}

export interface StartStopwatchInput {
  taskId: string;
}

export interface AddManualTimeInput {
  taskId: string;
  durationMs: number;
  startedAt?: number;
  notes?: string;
}

export interface UpdateTimeEntryInput {
  id: string;
  durationMs?: number;
  startedAt?: number;
  notes?: string;
  clearNotes?: boolean;
}

export const DEFAULT_STOPWATCH_SNAPSHOT: ActiveStopwatchSnapshot = {
  activeEntryId: null,
  taskId: null,
  taskTitle: null,
  status: "idle",
  elapsedMs: 0,
  pausedDurationMs: 0,
  startedAt: null,
  uncertainGapMs: null,
  serverTimeMs: 0,
};
