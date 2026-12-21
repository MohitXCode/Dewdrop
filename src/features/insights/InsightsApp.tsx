import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  Award,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flame,
  Target,
  TrendingDown,
  TrendingUp,
  Timer,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { isTauriRuntime } from "@/services/dewdropService";
import {
  formatDelta,
  formatFullDate,
  formatShortDate,
  type BreakdownItem,
  type CsvExportKind,
  type DateRangePreset,
  type FocusHourBucket,
  type HeatmapDay,
  type InsightsQuery,
  type InsightsReport,
  type InsightsTab,
  type TimeBucket,
} from "@/types/insights";
import type { AppPreferences } from "@/types/preferences";
import { formatDurationCompact } from "@/utils/duration";
import { applyVisualPreferences } from "@/utils/theme";

const MS_DAY = 86_400_000;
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

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function toIsoDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function computeRange(
  preset: DateRangePreset,
  shiftPeriods: number,
  customStart: string,
  customEnd: string,
): { startMs: number; endMs: number; defaultGroupBy: "day" | "week" | "month"; label: string } {
  const now = new Date();
  const todayStart = startOfLocalDay(now);

  if (preset === "custom" && customStart && customEnd) {
    const s = new Date(`${customStart}T00:00:00`).getTime();
    const e = new Date(`${customEnd}T00:00:00`).getTime() + MS_DAY;
    const spanDays = Math.max(1, Math.round((e - s) / MS_DAY));
    return {
      startMs: s,
      endMs: e > s ? e : s + MS_DAY,
      defaultGroupBy: spanDays > 120 ? "month" : spanDays > 35 ? "week" : "day",
      label: `${formatShortDate(customStart)} – ${formatShortDate(customEnd)}`,
    };
  }

  let start: number;
  let end: number;
  const defaultGroupBy: "day" | "week" | "month" = "day";
  let label: string;

  switch (preset) {
    case "today":
      start = todayStart + shiftPeriods * MS_DAY;
      end = start + MS_DAY;
      label = shiftPeriods === 0 ? "Today" : formatFullDate(toIsoDate(start));
      break;
    case "yesterday":
      start = todayStart + (shiftPeriods - 1) * MS_DAY;
      end = start + MS_DAY;
      label = shiftPeriods === 0 ? "Yesterday" : formatFullDate(toIsoDate(start));
      break;
    case "thisWeek": {
      const dow = (now.getDay() + 6) % 7;
      start = todayStart - dow * MS_DAY + shiftPeriods * 7 * MS_DAY;
      end = start + 7 * MS_DAY;
      label = shiftPeriods === 0 ? "This week" : `${formatShortDate(toIsoDate(start))} (week)`;
      break;
    }
    case "lastWeek": {
      const dow = (now.getDay() + 6) % 7;
      start = todayStart - (dow + 7) * MS_DAY + shiftPeriods * 7 * MS_DAY;
      end = start + 7 * MS_DAY;
      label = shiftPeriods === 0 ? "Last week" : `${formatShortDate(toIsoDate(start))} (week)`;
      break;
    }
    case "thisMonth": {
      const m = new Date(now.getFullYear(), now.getMonth() + shiftPeriods, 1);
      const next = new Date(now.getFullYear(), now.getMonth() + shiftPeriods + 1, 1);
      start = m.getTime();
      end = next.getTime();
      label = m.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    }
    case "lastMonth": {
      const m = new Date(now.getFullYear(), now.getMonth() + shiftPeriods - 1, 1);
      const next = new Date(now.getFullYear(), now.getMonth() + shiftPeriods, 1);
      start = m.getTime();
      end = next.getTime();
      label = m.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    }
    case "last30":
    default:
      end = todayStart + MS_DAY + shiftPeriods * 30 * MS_DAY;
      start = end - 30 * MS_DAY;
      label =
        shiftPeriods === 0
          ? "Last 30 days"
          : `${formatShortDate(toIsoDate(start))} – ${formatShortDate(toIsoDate(end - 1))}`;
      break;
  }

  return { startMs: start, endMs: end, defaultGroupBy, label };
}

function niceAxisMax(rawMax: number): number {
  if (rawMax <= 0) return 3_600_000;
  const minUnits = rawMax / 60_000;
  if (minUnits <= 30) return 30 * 60_000;
  if (minUnits <= 60) return 60 * 60_000;
  if (minUnits <= 120) return 120 * 60_000;
  const hours = Math.ceil(minUnits / 60);
  const step = hours <= 6 ? 1 : hours <= 12 ? 2 : hours <= 24 ? 4 : Math.ceil(hours / 6);
  return Math.ceil(hours / step) * step * 3_600_000;
}

const SELECT_CLS =
  "dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)] outline-none [&>option]:bg-[rgb(var(--surface-canvas-rgb))] [&>option]:text-[var(--text-primary)]";

export function InsightsApp() {
  const [tab, setTab] = useState<InsightsTab>("overview");
  const [preset, setPreset] = useState<DateRangePreset>("last30");
  const [groupByOverride, setGroupByOverride] = useState<"auto" | "day" | "week" | "month">("auto");
  const [stackedMode, setStackedMode] = useState(false);
  const [shift, setShift] = useState(0);
  const [customStart, setCustomStart] = useState(() => toIsoDate(Date.now() - 14 * MS_DAY));
  const [customEnd, setCustomEnd] = useState(() => toIsoDate(Date.now()));
  const [heatmapMetric, setHeatmapMetric] = useState<"time" | "tasks" | "focus">("time");
  const [heatmapWeeks, setHeatmapWeeks] = useState<12 | 26 | 52>(12);
  const [csvKind, setCsvKind] = useState<CsvExportKind>("daily_summary");
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [report, setReport] = useState<InsightsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(
    () => computeRange(preset, shift, customStart, customEnd),
    [preset, shift, customStart, customEnd],
  );
  const effectiveGroupBy = groupByOverride === "auto" ? range.defaultGroupBy : groupByOverride;

  const buildQuery = useCallback((): InsightsQuery => {
    const span = range.endMs - range.startMs;
    return {
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.startMs - span,
      prevEndMs: range.startMs,
      groupBy: effectiveGroupBy,
    };
  }, [range, effectiveGroupBy]);

  const loadData = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [prefs, data] = await Promise.all([
        invoke<AppPreferences>("get_preferences"),
        invoke<InsightsReport>("get_insights_report", { query: buildQuery() }),
      ]);
      applyVisualPreferences(prefs);
      setReport(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [buildQuery]);

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  // Stable live-update subscription for task/time/focus/backup changes.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    let debounceTimer: number | undefined;
    void listen("dewdrop://data-changed", () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void loadDataRef.current();
      }, 200);
    }).then((fn) => {
      if (!active) {
        fn();
      } else {
        unlisten = fn;
      }
    });
    return () => {
      active = false;
      window.clearTimeout(debounceTimer);
      unlisten?.();
    };
  }, []);

  const handleExportCsv = async () => {
    if (!isTauriRuntime() || exporting) return;
    setExporting(true);
    setExportStatus(null);
    setError(null);
    try {
      const saved = await invoke<string | null>("export_insights_csv", {
        kind: csvKind,
        query: buildQuery(),
      });
      if (saved) setExportStatus(`Exported CSV to ${saved}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const overview = report?.overview;
  const isPeriodEmpty =
    overview !== undefined &&
    overview.tasksCompleted === 0 &&
    overview.totalProductiveMs === 0 &&
    overview.completedFocusSessions === 0 &&
    overview.interruptedFocusSessions === 0;

  return (
    <div className="flex h-full min-h-screen w-full flex-col bg-[rgb(var(--surface-canvas-rgb))] text-[var(--text-primary)]">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <BrandMark size={26} />
          <div>
            <h1 className="text-[16px] font-semibold tracking-tight leading-tight">
              Productivity Insights
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              Local-only analytics from your tasks, stopwatch, and focus sessions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-0.5">
            <button
              type="button"
              aria-label="Previous period"
              onClick={() => setShift((s) => s - 1)}
              className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <select
              aria-label="Date range preset"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value as DateRangePreset);
                setShift(0);
                setGroupByOverride("auto");
              }}
              className="dewdrop-focus bg-transparent px-1.5 py-0.5 text-[12px] font-medium text-[var(--text-primary)] outline-none [&>option]:bg-[rgb(var(--surface-canvas-rgb))] [&>option]:text-[var(--text-primary)]"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="thisWeek">This week</option>
              <option value="lastWeek">Last week</option>
              <option value="thisMonth">This month</option>
              <option value="lastMonth">Last month</option>
              <option value="last30">Last 30 days</option>
              <option value="custom">Custom range</option>
            </select>
            <button
              type="button"
              aria-label="Next period"
              disabled={shift >= 0 && preset !== "custom"}
              onClick={() => setShift((s) => s + 1)}
              className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {preset === "custom" && (
            <div className="flex items-center gap-1.5 text-[11.5px]">
              <input
                type="date"
                aria-label="Custom start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className={SELECT_CLS}
              />
              <span className="text-[var(--text-muted)]">–</span>
              <input
                type="date"
                aria-label="Custom end date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className={SELECT_CLS}
              />
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <select
              aria-label="CSV export dataset"
              value={csvKind}
              onChange={(e) => setCsvKind(e.target.value as CsvExportKind)}
              className={SELECT_CLS}
            >
              <option value="daily_summary">Daily Summary</option>
              <option value="task_completions">Task Completions</option>
              <option value="time_entries">Time Entries</option>
              <option value="focus_sessions">Focus Sessions</option>
            </select>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
              className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav
        role="tablist"
        aria-label="Insights sections"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] px-5 py-2 sm:px-6"
      >
        {(
          [
            ["overview", "Overview", BarChart3],
            ["focus", "Focus", Timer],
            ["time", "Time", Clock],
            ["activity", "Activity", Activity],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`dewdrop-focus inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
        <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)]">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          {range.label}
        </span>
      </nav>

      {/* Body */}
      <main className="dewdrop-scroll flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-3 py-2 text-[12px] text-[var(--danger-text)]"
          >
            {error}
          </div>
        )}
        {exportStatus && (
          <div
            role="status"
            className="mb-4 truncate rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] text-[var(--text-primary)]"
          >
            {exportStatus}
          </div>
        )}

        {!overview ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <BarChart3 className="mb-2 h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[13px] text-[var(--text-muted)]">Loading insights…</p>
          </div>
        ) : tab === "overview" ? (
          <div className="space-y-4">
            {overview.legacyCompletedWithoutEvent > 0 && (
              <p className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-3 py-2 text-[11.5px] text-[var(--text-secondary)]">
                {overview.legacyCompletedWithoutEvent} task(s) completed before completion history
                tracking began are excluded from date-based completion charts to keep statistics
                accurate.
              </p>
            )}

            {/* KPI Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <KpiCard
                icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Tasks completed"
                value={String(overview.tasksCompleted)}
                delta={formatDelta(overview.tasksCompleted, overview.prevTasksCompleted)}
              />
              <KpiCard
                icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Productive time"
                value={formatDurationCompact(overview.totalProductiveMs)}
                delta={formatDelta(overview.totalProductiveMs, overview.prevTotalProductiveMs)}
              />
              <KpiCard
                icon={<Timer className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Focus sessions"
                value={String(overview.completedFocusSessions)}
                delta={formatDelta(
                  overview.completedFocusSessions,
                  overview.prevCompletedFocusSessions,
                )}
              />
              <KpiCard
                icon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Current streak"
                value={`${overview.currentStreak}d`}
                sub={`Best ${overview.longestStreak}d`}
                delta={null}
              />
              <KpiCard
                icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Daily average"
                value={formatDurationCompact(overview.dailyAvgMs)}
                delta={null}
              />
              <KpiCard
                icon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Best day"
                value={formatShortDate(overview.mostProductiveDay)}
                sub={
                  overview.mostProductiveDayMs > 0
                    ? formatDurationCompact(overview.mostProductiveDayMs)
                    : undefined
                }
                delta={null}
              />
            </div>

            {isPeriodEmpty ? (
              <EmptyState
                title="No activity recorded in this period"
                description="Start a stopwatch on any task, begin a Focus session, or complete tasks to see calm, private trends here."
              />
            ) : (
              <ProductiveTimeChart
                buckets={report?.buckets ?? []}
                overview={overview}
                groupBy={effectiveGroupBy}
                onGroupByChange={(g) => setGroupByOverride(g)}
                stacked={stackedMode}
                onStackedChange={setStackedMode}
              />
            )}
          </div>
        ) : tab === "focus" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard
                icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Completed focus"
                value={String(overview.completedFocusSessions)}
                delta={formatDelta(
                  overview.completedFocusSessions,
                  overview.prevCompletedFocusSessions,
                )}
              />
              <KpiCard
                icon={<Timer className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Average session"
                value={formatDurationCompact(overview.avgCompletedFocusMs)}
                delta={null}
              />
              <KpiCard
                icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Interrupted"
                value={String(overview.interruptedFocusSessions)}
                sub={formatDurationCompact(overview.partialFocusMs)}
                delta={null}
              />
              <KpiCard
                icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Breaks completed"
                value={String(overview.shortBreakCount + overview.longBreakCount)}
                sub={`${overview.shortBreakCount} short · ${overview.longBreakCount} long`}
                delta={null}
              />
            </div>

            <FocusHoursChart hours={report?.focusHours ?? []} />
            <BreakdownCard title="Focus by task" items={report?.focusByTask ?? []} />
          </div>
        ) : tab === "time" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <BreakdownCard title="By task" items={report?.byTask ?? []} />
              <BreakdownCard title="By list" items={report?.byList ?? []} />
              <BreakdownCard
                title="By tag (equal allocation — additive)"
                items={report?.byTag ?? []}
              />
              <BreakdownCard title="By source" items={report?.bySource ?? []} />
            </div>

            <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <h2 className="text-[13.5px] font-semibold">Estimate accuracy</h2>
                </div>
                {(report?.estimates.evaluatedCount ?? 0) > 0 && (
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {report?.estimates.withinEstimateCount} within ·{" "}
                    {report?.estimates.exceededEstimateCount} exceeded
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                {report?.estimates.insightMessage}
              </p>
              {(report?.estimates.tasks ?? []).length > 0 && (
                <div className="mt-3 space-y-2">
                  {report?.estimates.tasks.map((t) => {
                    const over = t.differenceMs > 0;
                    return (
                      <div
                        key={t.taskId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-row)] px-3 py-2 text-[12px]"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                        <span className="shrink-0 text-[var(--text-muted)] tabular-nums">
                          Est {formatDurationCompact(t.estimatedMs)} · Actual{" "}
                          {formatDurationCompact(t.actualMs)}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums ${
                            over
                              ? "bg-[var(--danger-soft)] text-[var(--danger-text)]"
                              : "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                          }`}
                        >
                          {over ? "+" : "-"}
                          {formatDurationCompact(Math.abs(t.differenceMs))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard
                icon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Current streak"
                value={`${overview.currentStreak}d`}
                delta={null}
              />
              <KpiCard
                icon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Longest streak"
                value={`${overview.longestStreak}d`}
                delta={null}
              />
              <KpiCard
                icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Active days"
                value={String(overview.activeDays)}
                delta={null}
              />
              <KpiCard
                icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Most active day"
                value={overview.mostActiveWeekday ?? "—"}
                delta={null}
              />
            </div>

            <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13.5px] font-semibold">Activity heatmap</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Heatmap metric"
                    value={heatmapMetric}
                    onChange={(e) => setHeatmapMetric(e.target.value as "time" | "tasks" | "focus")}
                    className={SELECT_CLS}
                  >
                    <option value="time">Productive time</option>
                    <option value="tasks">Completed tasks</option>
                    <option value="focus">Completed focus</option>
                  </select>
                  <select
                    aria-label="Heatmap duration"
                    value={heatmapWeeks}
                    onChange={(e) => setHeatmapWeeks(Number(e.target.value) as 12 | 26 | 52)}
                    className={SELECT_CLS}
                  >
                    <option value={12}>Last 12 weeks</option>
                    <option value={26}>Last 6 months</option>
                    <option value={52}>Last 12 months</option>
                  </select>
                </div>
              </div>

              <HeatmapGrid
                days={report?.heatmap ?? []}
                weeks={heatmapWeeks}
                metric={heatmapMetric}
              />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <section className="dewdrop-surface flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
        <BarChart3 className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="text-[14px] font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-[12px] text-[var(--text-muted)]">{description}</p>
    </section>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  delta,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  delta: string | null;
}) {
  const isPositive = delta?.startsWith("+");
  const isNegative = delta?.startsWith("-");
  return (
    <div className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 transition-colors">
      <div className="flex items-center justify-between gap-1 text-[var(--text-muted)]">
        <span className="truncate text-[11px] font-medium">{label}</span>
        <span className="shrink-0 opacity-75">{icon}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
        <span className="text-[22px] font-semibold leading-none tracking-tight tabular-nums">
          {value}
        </span>
        {delta && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
              isNegative
                ? "bg-[var(--danger-soft)] text-[var(--danger-text)]"
                : "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
            }`}
          >
            {isPositive && <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />}
            {isNegative && <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />}
            {delta}
          </span>
        )}
      </div>
      {sub && <p className="mt-1 text-[10.5px] text-[var(--text-muted)] tabular-nums">{sub}</p>}
    </div>
  );
}

function ProductiveTimeChart({
  buckets,
  overview,
  groupBy,
  onGroupByChange,
  stacked,
  onStackedChange,
}: {
  buckets: TimeBucket[];
  overview: InsightsReport["overview"];
  groupBy: "day" | "week" | "month";
  onGroupByChange: (g: "day" | "week" | "month") => void;
  stacked: boolean;
  onStackedChange: (v: boolean) => void;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const rawMax = Math.max(0, ...buckets.map((b) => b.totalMs));
  const yMax = niceAxisMax(rawMax);
  const yTicks = [yMax, Math.round(yMax * 0.5), 0];
  const labelEvery = buckets.length > 24 ? 5 : buckets.length > 14 ? 3 : 1;
  const activeBucket = activeIdx !== null ? buckets[activeIdx] : null;

  return (
    <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[13.5px] font-semibold">Productive time</h2>
          <div className="mt-0.5 flex flex-wrap gap-3 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--accent-primary)]"
                aria-hidden="true"
              />
              Stopwatch {formatDurationCompact(overview.stopwatchMs)}
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--priority-low)]"
                aria-hidden="true"
              />
              Manual {formatDurationCompact(overview.manualMs)}
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--priority-medium)]"
                aria-hidden="true"
              />
              Task Focus {formatDurationCompact(overview.taskFocusMs)}
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--text-muted)]"
                aria-hidden="true"
              />
              Standalone {formatDurationCompact(overview.standaloneFocusMs)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chart grouping"
            className="flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-0.5 text-[11px]"
          >
            {(["day", "week", "month"] as const).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={groupBy === g}
                onClick={() => onGroupByChange(g)}
                className={`dewdrop-focus rounded px-2 py-0.5 font-medium capitalize ${
                  groupBy === g
                    ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={stacked}
            onClick={() => onStackedChange(!stacked)}
            className={`dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium ${
              stacked
                ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                : "bg-[var(--surface-row)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {stacked ? "Stacked" : "Total"}
          </button>
        </div>
      </div>

      {/* Interactive Tooltip Banner (stable height — zero layout shift) */}
      <div
        role="status"
        aria-live="polite"
        className="mb-2 flex min-h-[26px] flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[var(--radius-sm)] bg-[var(--surface-row)] px-2.5 py-1 text-[11px] tabular-nums"
      >
        {activeBucket ? (
          <>
            <span className="font-semibold text-[var(--text-primary)]">
              {groupBy === "day" ? formatFullDate(activeBucket.key) : activeBucket.label}
            </span>
            <span className="font-medium text-[var(--accent-primary)]">
              Total {formatDurationCompact(activeBucket.totalMs)}
            </span>
            <span className="text-[var(--text-muted)]">
              Stopwatch {formatDurationCompact(activeBucket.stopwatchMs)}
            </span>
            <span className="text-[var(--text-muted)]">
              Manual {formatDurationCompact(activeBucket.manualMs)}
            </span>
            <span className="text-[var(--text-muted)]">
              Task Focus {formatDurationCompact(activeBucket.taskFocusMs)}
            </span>
            {activeBucket.standaloneFocusMs > 0 && (
              <span className="text-[var(--text-muted)]">
                Standalone {formatDurationCompact(activeBucket.standaloneFocusMs)}
              </span>
            )}
          </>
        ) : (
          <span className="text-[var(--text-muted)]">
            Hover or use arrow keys on a bar to inspect its source breakdown
          </span>
        )}
      </div>

      {/* Chart Area with Y-axis + Horizontal Gridlines */}
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex h-[200px] w-10 shrink-0 flex-col justify-between pb-5 text-right text-[10px] text-[var(--text-muted)] tabular-nums"
        >
          {yTicks.map((t, i) => (
            <span key={i}>{t === 0 ? "0m" : formatDurationCompact(t)}</span>
          ))}
        </div>

        <div className="relative flex-1 overflow-x-auto px-1">
          {/* Gridlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1 top-0 bottom-5 flex flex-col justify-between"
          >
            {yTicks.map((_, i) => (
              <div key={i} className="w-full border-t border-[var(--border-subtle)]/70" />
            ))}
          </div>

          <div
            className="relative flex h-[200px] items-end gap-[3px]"
            onKeyDown={(e) => {
              if (buckets.length === 0) return;
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(buckets.length - 1, (i ?? -1) + 1));
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, (i ?? buckets.length) - 1));
              }
            }}
          >
            {buckets.map((b, idx) => {
              const totalPct = b.totalMs > 0 ? Math.max(2, (b.totalMs / yMax) * 100) : 0;
              const isSelected = activeIdx === idx;
              const isLast = idx === buckets.length - 1;
              const tooCloseToLast =
                !isLast && buckets.length - 1 - idx < Math.max(2, labelEvery - 1);
              const showLabel = isLast || (idx % labelEvery === 0 && !tooCloseToLast);
              return (
                <button
                  key={b.key}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                  onFocus={() => setActiveIdx(idx)}
                  onBlur={() => setActiveIdx(null)}
                  aria-label={`${groupBy === "day" ? formatFullDate(b.key) : b.label}: ${formatDurationCompact(b.totalMs)}`}
                  className={`dewdrop-focus flex h-full min-w-[6px] flex-1 flex-col items-center justify-end rounded-sm transition-opacity ${
                    activeIdx !== null && !isSelected ? "opacity-55" : "opacity-100"
                  }`}
                >
                  <div className="flex h-[calc(100%-20px)] w-full items-end justify-center">
                    {b.totalMs === 0 ? (
                      <div className="h-[2px] w-full max-w-[30px] rounded-full bg-[var(--border-subtle)]" />
                    ) : stacked ? (
                      <div
                        className="flex w-full max-w-[30px] flex-col-reverse overflow-hidden rounded-t-[5px]"
                        style={{ height: `${totalPct}%` }}
                      >
                        {b.stopwatchMs > 0 && (
                          <div
                            className="w-full bg-[var(--accent-primary)]"
                            style={{ flexGrow: b.stopwatchMs }}
                          />
                        )}
                        {b.manualMs > 0 && (
                          <div
                            className="w-full bg-[var(--priority-low)]"
                            style={{ flexGrow: b.manualMs }}
                          />
                        )}
                        {b.taskFocusMs > 0 && (
                          <div
                            className="w-full bg-[var(--priority-medium)]"
                            style={{ flexGrow: b.taskFocusMs }}
                          />
                        )}
                        {b.standaloneFocusMs > 0 && (
                          <div
                            className="w-full bg-[var(--text-muted)]"
                            style={{ flexGrow: b.standaloneFocusMs }}
                          />
                        )}
                      </div>
                    ) : (
                      <div
                        className="w-full max-w-[30px] rounded-t-[5px] bg-[var(--accent-primary)] transition-all"
                        style={{ height: `${totalPct}%` }}
                      />
                    )}
                  </div>
                  <span className="h-5 pt-1 text-[9.5px] leading-none text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                    {showLabel ? b.label : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <details className="mt-3 text-[11px] text-[var(--text-secondary)]">
        <summary className="cursor-pointer select-none hover:text-[var(--text-primary)]">
          View accessible data table ({buckets.length} rows)
        </summary>
        <div className="mt-2 max-h-56 overflow-y-auto">
          <table className="w-full border-collapse text-left tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-1 pr-2">Period</th>
                <th className="py-1 pr-2">Stopwatch</th>
                <th className="py-1 pr-2">Manual</th>
                <th className="py-1 pr-2">Task Focus</th>
                <th className="py-1 pr-2">Standalone</th>
                <th className="py-1">Total</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.key} className="border-b border-[var(--border-subtle)]/50">
                  <td className="py-1 pr-2">
                    {groupBy === "day" ? formatFullDate(b.key) : b.label}
                  </td>
                  <td className="py-1 pr-2">{formatDurationCompact(b.stopwatchMs)}</td>
                  <td className="py-1 pr-2">{formatDurationCompact(b.manualMs)}</td>
                  <td className="py-1 pr-2">{formatDurationCompact(b.taskFocusMs)}</td>
                  <td className="py-1 pr-2">{formatDurationCompact(b.standaloneFocusMs)}</td>
                  <td className="py-1 font-medium">{formatDurationCompact(b.totalMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function FocusHoursChart({ hours }: { hours: FocusHourBucket[] }) {
  const [hoverHour, setHoverHour] = useState<number | null>(null);
  const maxH = Math.max(1, ...hours.map((h) => h.durationMs));
  const peak = hours.reduce<FocusHourBucket | null>(
    (best, h) => (h.durationMs > (best?.durationMs ?? 0) ? h : best),
    null,
  );
  const active = hoverHour !== null ? hours[hoverHour] : null;

  return (
    <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13.5px] font-semibold">Most active focus hours</h2>
        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
          {active
            ? `${String(active.hour).padStart(2, "0")}:00 — ${formatDurationCompact(active.durationMs)} (${active.sessions} sessions)`
            : peak && peak.durationMs > 0
              ? `Peak hour: ${String(peak.hour).padStart(2, "0")}:00 (${formatDurationCompact(peak.durationMs)})`
              : "No focus sessions yet"}
        </span>
      </div>
      <div className="flex h-[156px] items-end gap-1">
        {hours.map((h) => {
          const pct = h.durationMs > 0 ? Math.max(4, (h.durationMs / maxH) * 100) : 2;
          return (
            <button
              key={h.hour}
              type="button"
              onMouseEnter={() => setHoverHour(h.hour)}
              onMouseLeave={() => setHoverHour(null)}
              onFocus={() => setHoverHour(h.hour)}
              onBlur={() => setHoverHour(null)}
              aria-label={`${String(h.hour).padStart(2, "0")}:00 — ${formatDurationCompact(h.durationMs)}, ${h.sessions} session(s)`}
              className="dewdrop-focus flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-sm"
            >
              <div
                className="w-full rounded-t-[3px] transition-opacity hover:opacity-85"
                style={{
                  height: `${pct}%`,
                  backgroundColor:
                    h.durationMs > 0 ? "var(--accent-primary)" : "var(--border-subtle)",
                }}
              />
              <span className="h-4 text-[9px] text-[var(--text-muted)] tabular-nums">
                {h.hour % 3 === 0 ? `${h.hour}h` : ""}
              </span>
            </button>
          );
        })}
      </div>
      <details className="mt-2 text-[11px] text-[var(--text-secondary)]">
        <summary className="cursor-pointer select-none hover:text-[var(--text-primary)]">
          View hourly data table
        </summary>
        <div className="mt-2 max-h-48 overflow-y-auto">
          <table className="w-full border-collapse text-left tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-1">Hour</th>
                <th className="py-1">Duration</th>
                <th className="py-1">Sessions</th>
              </tr>
            </thead>
            <tbody>
              {hours
                .filter((h) => h.durationMs > 0 || h.sessions > 0)
                .map((h) => (
                  <tr key={h.hour} className="border-b border-[var(--border-subtle)]/50">
                    <td className="py-1">{String(h.hour).padStart(2, "0")}:00</td>
                    <td className="py-1">{formatDurationCompact(h.durationMs)}</td>
                    <td className="py-1">{h.sessions}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function BreakdownCard({ title, items }: { title: string; items: BreakdownItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const maxMs = Math.max(1, ...items.map((i) => i.durationMs));
  const totalMs = items.reduce((acc, i) => acc + i.durationMs, 0);
  const visible = expanded ? items : items.slice(0, 12);

  return (
    <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {totalMs > 0 && (
          <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            {formatDurationCompact(totalMs)}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <p className="py-4 text-[12px] text-[var(--text-muted)]">No entries in this period.</p>
      ) : (
        <div className="space-y-2.5">
          {visible.map((item) => {
            const pct = Math.max(2, Math.round((item.durationMs / maxMs) * 100));
            return (
              <div key={item.id} className="space-y-1 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {formatDurationCompact(item.durationMs)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {item.secondaryLabel && (
                  <p className="text-[10.5px] text-[var(--text-muted)]">{item.secondaryLabel}</p>
                )}
              </div>
            );
          })}
          {items.length > 12 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="dewdrop-focus mt-1 rounded px-2 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
            >
              {expanded ? "Show fewer" : `Show ${items.length - 12} more`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function HeatmapGrid({
  days,
  weeks,
  metric,
}: {
  days: HeatmapDay[];
  weeks: number;
  metric: "time" | "tasks" | "focus";
}) {
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const [todayIso] = useState(() => toIsoDate(Date.now()));

  const { columns, monthHeaders } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Align end to the end of the current week (Saturday) for crisp weekday rows (Sun–Sat).
    const start = new Date(today.getTime() - (weeks * 7 - 1) * MS_DAY);
    start.setDate(start.getDate() - start.getDay());

    const cols: {
      date: string;
      value: number;
      label: string;
      isToday: boolean;
      future: boolean;
    }[][] = [];
    const headers: { colIdx: number; label: string }[] = [];
    let lastMonth = -1;
    let lastHeaderCol = -99;

    const totalCols = Math.ceil((Math.floor((today.getTime() - start.getTime()) / MS_DAY) + 1) / 7);
    for (let c = 0; c < totalCols; c++) {
      const col = [];
      let monthShown = false;
      for (let r = 0; r < 7; r++) {
        const d = new Date(start.getTime() + (c * 7 + r) * MS_DAY);
        const iso = toIsoDate(d.getTime());
        const future = d.getTime() > today.getTime();
        const hit = byDate.get(iso);
        const value =
          metric === "tasks"
            ? (hit?.tasksCompleted ?? 0)
            : metric === "focus"
              ? (hit?.focusSessions ?? 0)
              : (hit?.productiveMs ?? 0);
        const label =
          metric === "time"
            ? `${formatFullDate(iso)}: ${formatDurationCompact(value)}`
            : `${formatFullDate(iso)}: ${value} ${metric === "tasks" ? "task(s)" : "focus session(s)"}`;
        if (!monthShown && r === 0 && d.getMonth() !== lastMonth && c - lastHeaderCol >= 2) {
          headers.push({ colIdx: c, label: SHORT_MONTHS[d.getMonth()] ?? "" });
          lastMonth = d.getMonth();
          lastHeaderCol = c;
          monthShown = true;
        }
        col.push({ date: iso, value, label, isToday: iso === todayIso, future });
      }
      cols.push(col);
    }
    return { columns: cols, monthHeaders: headers };
  }, [byDate, weeks, metric, todayIso]);

  const maxVal = Math.max(1, ...columns.flat().map((c) => (c.future ? 0 : c.value)));
  const levelOpacity = [0, 0.28, 0.52, 0.76, 1];

  return (
    <div className="space-y-2">
      <div className="min-h-[20px] text-[11.5px] text-[var(--text-muted)] tabular-nums">
        {hoverLabel ?? "Hover or focus a day cell to inspect activity"}
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          {/* Month labels */}
          <div className="flex gap-1 pl-7 text-[9.5px] text-[var(--text-muted)]">
            {columns.map((_, idx) => {
              const mh = monthHeaders.find((h) => h.colIdx === idx);
              return (
                <span key={idx} className="w-3.5 shrink-0 overflow-visible whitespace-nowrap">
                  {mh?.label ?? ""}
                </span>
              );
            })}
          </div>

          <div className="flex gap-1">
            {/* Weekday labels */}
            <div
              aria-hidden="true"
              className="flex w-6 shrink-0 flex-col justify-between py-0.5 text-[9px] text-[var(--text-muted)]"
            >
              <span></span>
              <span>Mon</span>
              <span></span>
              <span>Wed</span>
              <span></span>
              <span>Fri</span>
              <span></span>
            </div>

            {columns.map((col, cIdx) => (
              <div key={cIdx} className="flex flex-col gap-1">
                {col.map((c) => {
                  if (c.future) {
                    return <div key={c.date} className="h-3.5 w-3.5" aria-hidden="true" />;
                  }
                  const level = c.value <= 0 ? 0 : Math.min(4, Math.ceil((c.value / maxVal) * 4));
                  const op = levelOpacity[level] ?? 0;
                  return (
                    <button
                      key={c.date}
                      type="button"
                      onMouseEnter={() => setHoverLabel(c.label)}
                      onMouseLeave={() => setHoverLabel(null)}
                      onFocus={() => setHoverLabel(c.label)}
                      onBlur={() => setHoverLabel(null)}
                      aria-label={c.isToday ? `${c.label} (Today)` : c.label}
                      className={`dewdrop-focus h-3.5 w-3.5 rounded-[3px] border ${
                        c.isToday
                          ? "border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]/40"
                          : "border-[var(--border-subtle)]"
                      }`}
                      style={{
                        backgroundColor:
                          level === 0 ? "var(--surface-row)" : "var(--accent-primary)",
                        opacity: level === 0 ? 1 : op,
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[var(--text-primary)]" />
          Today
        </span>
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          {levelOpacity.map((op, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="h-3 w-3 rounded-[2px] border border-[var(--border-subtle)]"
              style={{
                backgroundColor: i === 0 ? "var(--surface-row)" : "var(--accent-primary)",
                opacity: i === 0 ? 1 : op,
              }}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

export default InsightsApp;
