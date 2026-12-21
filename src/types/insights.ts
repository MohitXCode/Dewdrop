export interface InsightsQuery {
  startMs: number;
  endMs: number;
  prevStartMs?: number;
  prevEndMs?: number;
  /** Optional fixed offset override (tests only). Omit to use host OS timezone with DST. */
  tzOffsetMinutes?: number;
  groupBy: "day" | "week" | "month";
}

export interface InsightsOverview {
  tasksCompleted: number;
  prevTasksCompleted: number | null;
  totalProductiveMs: number;
  prevTotalProductiveMs: number | null;
  stopwatchMs: number;
  manualMs: number;
  taskFocusMs: number;
  standaloneFocusMs: number;
  completedFocusSessions: number;
  prevCompletedFocusSessions: number | null;
  interruptedFocusSessions: number;
  partialFocusMs: number;
  avgCompletedFocusMs: number;
  shortBreakCount: number;
  longBreakCount: number;
  dailyAvgMs: number;
  mostProductiveDay: string | null;
  mostProductiveDayMs: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  mostActiveWeekday: string | null;
  legacyCompletedWithoutEvent: number;
  includeFocusInTotals: boolean;
}

export interface TimeBucket {
  key: string;
  label: string;
  stopwatchMs: number;
  manualMs: number;
  taskFocusMs: number;
  standaloneFocusMs: number;
  totalMs: number;
  tasksCompleted: number;
  focusSessionsCompleted: number;
}

export interface BreakdownItem {
  id: string;
  label: string;
  durationMs: number;
  secondaryLabel: string | null;
}

export interface EstimateTaskItem {
  taskId: string;
  title: string;
  estimatedMs: number;
  actualMs: number;
  differenceMs: number;
}

export interface EstimateAccuracySummary {
  evaluatedCount: number;
  withinEstimateCount: number;
  exceededEstimateCount: number;
  totalEstimatedMs: number;
  totalActualMs: number;
  avgVarianceMs: number;
  insightMessage: string;
  tasks: EstimateTaskItem[];
}

export interface HeatmapDay {
  date: string;
  tasksCompleted: number;
  productiveMs: number;
  focusSessions: number;
}

export interface FocusHourBucket {
  hour: number;
  durationMs: number;
  sessions: number;
}

export interface InsightsReport {
  overview: InsightsOverview;
  buckets: TimeBucket[];
  focusHours: FocusHourBucket[];
  byTask: BreakdownItem[];
  byList: BreakdownItem[];
  byTag: BreakdownItem[];
  bySource: BreakdownItem[];
  focusByTask: BreakdownItem[];
  estimates: EstimateAccuracySummary;
  heatmap: HeatmapDay[];
}

export type InsightsTab = "overview" | "focus" | "time" | "activity";
export type DateRangePreset =
  "today" | "yesterday" | "thisWeek" | "lastWeek" | "thisMonth" | "lastMonth" | "last30" | "custom";
export type CsvExportKind =
  "daily_summary" | "task_completions" | "time_entries" | "focus_sessions";

export function formatDelta(current: number, prev: number | null): string | null {
  if (prev === null || prev <= 0) return null;
  const pct = Math.round(((current - prev) / prev) * 100);
  if (pct === 0) return "0%";
  return pct > 0 ? `+${pct}%` : `${pct}%`;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Formats an ISO calendar key `YYYY-MM-DD` as a human-readable date like `Dec 5`. */
export function formatShortDate(isoDate: string | null): string {
  if (!isoDate) return "—";
  const parts = isoDate.split("-");
  if (parts.length < 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = SHORT_MONTHS[monthIdx];
  if (!month || !Number.isFinite(day)) return isoDate;
  return `${month} ${day}`;
}

/** Formats an ISO calendar key `YYYY-MM-DD` with year like `Dec 5, 2026`. */
export function formatFullDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length < 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = SHORT_MONTHS[monthIdx];
  if (!month || !Number.isFinite(day)) return isoDate;
  return `${month} ${day}, ${year}`;
}
