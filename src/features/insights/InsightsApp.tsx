import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { isTauriRuntime } from "@/services/dewdropService";
import {
  formatDelta,
  type CsvExportKind,
  type DateRangePreset,
  type InsightsQuery,
  type InsightsReport,
  type InsightsTab,
} from "@/types/insights";
import type { AppPreferences } from "@/types/preferences";
import { formatDurationCompact } from "@/utils/duration";
import { applyVisualPreferences } from "@/utils/theme";

const MS_DAY = 86_400_000;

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
): { startMs: number; endMs: number; groupBy: "day" | "week" | "month"; label: string } {
  const now = new Date();
  const todayStart = startOfLocalDay(now);

  if (preset === "custom" && customStart && customEnd) {
    const s = new Date(`${customStart}T00:00:00`).getTime();
    const e = new Date(`${customEnd}T00:00:00`).getTime() + MS_DAY;
    const spanDays = Math.max(1, Math.round((e - s) / MS_DAY));
    return {
      startMs: s,
      endMs: e > s ? e : s + MS_DAY,
      groupBy: spanDays > 60 ? "month" : spanDays > 21 ? "week" : "day",
      label: `${customStart} → ${customEnd}`,
    };
  }

  let start: number;
  let end: number;
  let groupBy: "day" | "week" | "month" = "day";
  let label: string;

  switch (preset) {
    case "today":
      start = todayStart + shiftPeriods * MS_DAY;
      end = start + MS_DAY;
      label = shiftPeriods === 0 ? "Today" : toIsoDate(start);
      break;
    case "yesterday":
      start = todayStart + (shiftPeriods - 1) * MS_DAY;
      end = start + MS_DAY;
      label = shiftPeriods === 0 ? "Yesterday" : toIsoDate(start);
      break;
    case "thisWeek": {
      const dow = (now.getDay() + 6) % 7;
      start = todayStart - dow * MS_DAY + shiftPeriods * 7 * MS_DAY;
      end = start + 7 * MS_DAY;
      label = shiftPeriods === 0 ? "This week" : `${toIsoDate(start)} (wk)`;
      break;
    }
    case "lastWeek": {
      const dow = (now.getDay() + 6) % 7;
      start = todayStart - (dow + 7) * MS_DAY + shiftPeriods * 7 * MS_DAY;
      end = start + 7 * MS_DAY;
      label = shiftPeriods === 0 ? "Last week" : `${toIsoDate(start)} (wk)`;
      break;
    }
    case "thisMonth": {
      const m = new Date(now.getFullYear(), now.getMonth() + shiftPeriods, 1);
      const next = new Date(now.getFullYear(), now.getMonth() + shiftPeriods + 1, 1);
      start = m.getTime();
      end = next.getTime();
      groupBy = "day";
      label = m.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    }
    case "lastMonth": {
      const m = new Date(now.getFullYear(), now.getMonth() + shiftPeriods - 1, 1);
      const next = new Date(now.getFullYear(), now.getMonth() + shiftPeriods, 1);
      start = m.getTime();
      end = next.getTime();
      groupBy = "day";
      label = m.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    }
    case "last30":
    default:
      end = todayStart + MS_DAY + shiftPeriods * 30 * MS_DAY;
      start = end - 30 * MS_DAY;
      groupBy = "day";
      label = shiftPeriods === 0 ? "Last 30 days" : `${toIsoDate(start)} → ${toIsoDate(end - 1)}`;
      break;
  }

  return { startMs: start, endMs: end, groupBy, label };
}

export function InsightsApp() {
  const [tab, setTab] = useState<InsightsTab>("overview");
  const [preset, setPreset] = useState<DateRangePreset>("last30");
  const [shift, setShift] = useState(0);
  const [customStart, setCustomStart] = useState(() => toIsoDate(Date.now() - 14 * MS_DAY));
  const [customEnd, setCustomEnd] = useState(() => toIsoDate(Date.now()));
  const [heatmapMetric, setHeatmapMetric] = useState<"time" | "tasks" | "focus">("time");
  const [heatmapWeeks, setHeatmapWeeks] = useState<12 | 26 | 52>(12);
  const [csvKind, setCsvKind] = useState<CsvExportKind>("daily_summary");
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);
  const [report, setReport] = useState<InsightsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(
    () => computeRange(preset, shift, customStart, customEnd),
    [preset, shift, customStart, customEnd],
  );

  const buildQuery = useCallback((): InsightsQuery => {
    const span = range.endMs - range.startMs;
    return {
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.startMs - span,
      prevEndMs: range.startMs,
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
      groupBy: range.groupBy,
    };
  }, [range]);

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

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const handleExportCsv = async () => {
    if (!isTauriRuntime()) return;
    setExportStatus(null);
    try {
      const saved = await invoke<string | null>("export_insights_csv", {
        kind: csvKind,
        query: buildQuery(),
      });
      if (saved) setExportStatus("Exported CSV locally.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const overview = report?.overview;
  const maxBucketMs = Math.max(1, ...(report?.buckets.map((b) => b.totalMs) ?? [1]));

  return (
    <div className="flex h-full min-h-screen w-full flex-col bg-[rgb(var(--surface-canvas-rgb))] text-[var(--text-primary)]">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
        <div className="flex items-center gap-2.5">
          <BrandMark size={24} />
          <div>
            <h1 className="text-[16px] font-semibold tracking-tight">Productivity Insights</h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Local-only analytics derived from your tasks, stopwatch, and focus history
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-0.5">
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
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[var(--text-primary)]"
              />
              <span>→</span>
              <input
                type="date"
                aria-label="Custom end date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[var(--text-primary)]"
              />
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <select
              aria-label="CSV export dataset"
              value={csvKind}
              onChange={(e) => setCsvKind(e.target.value as CsvExportKind)}
              className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)] [&>option]:bg-[rgb(var(--surface-canvas-rgb))] [&>option]:text-[var(--text-primary)]"
            >
              <option value="daily_summary">Daily Summary</option>
              <option value="task_completions">Task Completions</option>
              <option value="time_entries">Time Entries</option>
              <option value="focus_sessions">Focus Sessions</option>
            </select>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav
        role="tablist"
        aria-label="Insights sections"
        className="flex items-center gap-1 border-b border-[var(--border-subtle)] px-6 py-2"
      >
        {(
          [
            ["overview", "Overview"],
            ["focus", "Focus"],
            ["time", "Time"],
            ["activity", "Activity"],
          ] as const
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`dewdrop-focus rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          );
        })}
        <span className="ml-auto text-[11.5px] text-[var(--text-muted)]">{range.label}</span>
      </nav>

      {/* Body */}
      <main className="dewdrop-scroll flex-1 overflow-y-auto px-6 py-5">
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
            className="mb-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-2 text-[12px]"
          >
            {exportStatus}
          </div>
        )}

        {!overview ? (
          <p className="py-12 text-center text-[13px] text-[var(--text-muted)]">
            Loading insights...
          </p>
        ) : tab === "overview" ? (
          <div className="space-y-5">
            {overview.legacyCompletedWithoutEvent > 0 && (
              <p className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-3 py-2 text-[11.5px] text-[var(--text-secondary)]">
                Note: {overview.legacyCompletedWithoutEvent} task(s) completed before completion
                history tracking began are excluded from date charts to keep statistics accurate.
              </p>
            )}

            {/* KPI Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <KpiCard
                label="Tasks completed"
                value={String(overview.tasksCompleted)}
                delta={formatDelta(overview.tasksCompleted, overview.prevTasksCompleted)}
              />
              <KpiCard
                label="Productive time"
                value={formatDurationCompact(overview.totalProductiveMs)}
                delta={formatDelta(overview.totalProductiveMs, overview.prevTotalProductiveMs)}
              />
              <KpiCard
                label="Focus sessions"
                value={String(overview.completedFocusSessions)}
                delta={formatDelta(
                  overview.completedFocusSessions,
                  overview.prevCompletedFocusSessions,
                )}
              />
              <KpiCard label="Current streak" value={`${overview.currentStreak}d`} delta={null} />
              <KpiCard
                label="Daily average"
                value={formatDurationCompact(overview.dailyAvgMs)}
                delta={null}
              />
              <KpiCard
                label="Best day"
                value={overview.mostProductiveDay ? overview.mostProductiveDay.slice(5) : "—"}
                sub={
                  overview.mostProductiveDayMs > 0
                    ? formatDurationCompact(overview.mostProductiveDayMs)
                    : undefined
                }
                delta={null}
              />
            </div>

            {/* Productive Time Bar Chart */}
            <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13.5px] font-semibold">Productive time</h2>
                <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-muted)]">
                  <span>Stopwatch: {formatDurationCompact(overview.stopwatchMs)}</span>
                  <span>Manual: {formatDurationCompact(overview.manualMs)}</span>
                  <span>Task Focus: {formatDurationCompact(overview.taskFocusMs)}</span>
                  <span>Standalone: {formatDurationCompact(overview.standaloneFocusMs)}</span>
                </div>
              </div>

              {(report?.buckets ?? []).length === 0 ? (
                <p className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
                  No recorded activity in this period yet. Start a stopwatch or Focus session to see
                  your trends here.
                </p>
              ) : (
                <>
                  <div className="flex h-[200px] items-end gap-1.5 overflow-x-auto pb-1">
                    {report?.buckets.map((b) => {
                      const hPct = Math.max(3, Math.round((b.totalMs / maxBucketMs) * 100));
                      const isHovered = hoveredBucket === b.key;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onMouseEnter={() => setHoveredBucket(b.key)}
                          onMouseLeave={() => setHoveredBucket(null)}
                          onFocus={() => setHoveredBucket(b.key)}
                          onBlur={() => setHoveredBucket(null)}
                          aria-label={`${b.label}: ${formatDurationCompact(b.totalMs)}`}
                          className="dewdrop-focus group flex h-full min-w-[20px] flex-1 flex-col items-center justify-end gap-1 rounded"
                        >
                          {isHovered && (
                            <span className="rounded bg-[var(--surface-toast)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-toast)] tabular-nums">
                              {formatDurationCompact(b.totalMs)}
                            </span>
                          )}
                          <div
                            className="w-full max-w-[34px] rounded-t-[4px] bg-[var(--accent-primary)] transition-opacity group-hover:opacity-85"
                            style={{ height: `${hPct}%` }}
                          />
                          <span className="text-[9.5px] text-[var(--text-muted)] tabular-nums">
                            {b.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <details className="mt-3 text-[11px] text-[var(--text-secondary)]">
                    <summary className="cursor-pointer hover:text-[var(--text-primary)]">
                      View accessible data table
                    </summary>
                    <table className="mt-2 w-full border-collapse text-left tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                          <th className="py-1">Period</th>
                          <th className="py-1">Stopwatch</th>
                          <th className="py-1">Manual</th>
                          <th className="py-1">Focus</th>
                          <th className="py-1">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report?.buckets.map((b) => (
                          <tr key={b.key} className="border-b border-[var(--border-subtle)]/50">
                            <td className="py-1">{b.label}</td>
                            <td className="py-1">{formatDurationCompact(b.stopwatchMs)}</td>
                            <td className="py-1">{formatDurationCompact(b.manualMs)}</td>
                            <td className="py-1">
                              {formatDurationCompact(b.taskFocusMs + b.standaloneFocusMs)}
                            </td>
                            <td className="py-1 font-medium">{formatDurationCompact(b.totalMs)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                </>
              )}
            </section>
          </div>
        ) : tab === "focus" ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard
                label="Completed focus"
                value={String(overview.completedFocusSessions)}
                delta={null}
              />
              <KpiCard
                label="Average session"
                value={formatDurationCompact(overview.avgCompletedFocusMs)}
                delta={null}
              />
              <KpiCard
                label="Interrupted"
                value={String(overview.interruptedFocusSessions)}
                sub={formatDurationCompact(overview.partialFocusMs)}
                delta={null}
              />
              <KpiCard
                label="Breaks completed"
                value={`${overview.shortBreakCount + overview.longBreakCount}`}
                sub={`${overview.shortBreakCount} short · ${overview.longBreakCount} long`}
                delta={null}
              />
            </div>

            <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
              <h2 className="mb-3 text-[13.5px] font-semibold">Most active focus hours</h2>
              <div className="flex h-[150px] items-end gap-1">
                {(() => {
                  const maxH = Math.max(1, ...(report?.focusHours.map((h) => h.durationMs) ?? [1]));
                  return report?.focusHours.map((h) => {
                    const pct = h.durationMs > 0 ? Math.max(4, (h.durationMs / maxH) * 100) : 2;
                    return (
                      <div
                        key={h.hour}
                        title={`${String(h.hour).padStart(2, "0")}:00 — ${formatDurationCompact(h.durationMs)} (${h.sessions} sessions)`}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                      >
                        <div
                          className="w-full rounded-t-[2px]"
                          style={{
                            height: `${pct}%`,
                            backgroundColor:
                              h.durationMs > 0 ? "var(--accent-primary)" : "var(--border-subtle)",
                          }}
                        />
                        {h.hour % 6 === 0 && (
                          <span className="text-[9px] text-[var(--text-muted)] tabular-nums">
                            {h.hour}h
                          </span>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </section>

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
              <h2 className="text-[13.5px] font-semibold">Estimate accuracy</h2>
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
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-row)] px-3 py-2 text-[12px]"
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
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard label="Current streak" value={`${overview.currentStreak}d`} delta={null} />
              <KpiCard label="Longest streak" value={`${overview.longestStreak}d`} delta={null} />
              <KpiCard label="Active days" value={String(overview.activeDays)} delta={null} />
              <KpiCard
                label="Most active day"
                value={overview.mostActiveWeekday ?? "—"}
                delta={null}
              />
            </div>

            <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13.5px] font-semibold">Activity heatmap</h2>
                <div className="flex items-center gap-2 text-[11.5px]">
                  <select
                    aria-label="Heatmap metric"
                    value={heatmapMetric}
                    onChange={(e) => setHeatmapMetric(e.target.value as "time" | "tasks" | "focus")}
                    className="dewdrop-focus rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-0.5 text-[var(--text-primary)] [&>option]:bg-[rgb(var(--surface-canvas-rgb))] [&>option]:text-[var(--text-primary)]"
                  >
                    <option value="time">Productive time</option>
                    <option value="tasks">Completed tasks</option>
                    <option value="focus">Focus sessions</option>
                  </select>
                  <select
                    aria-label="Heatmap duration"
                    value={heatmapWeeks}
                    onChange={(e) => setHeatmapWeeks(Number(e.target.value) as 12 | 26 | 52)}
                    className="dewdrop-focus rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-0.5 text-[var(--text-primary)] [&>option]:bg-[rgb(var(--surface-canvas-rgb))] [&>option]:text-[var(--text-primary)]"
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

function KpiCard({
  label,
  value,
  sub,
  delta,
}: {
  label: string;
  value: string;
  sub?: string;
  delta: string | null;
}) {
  return (
    <div className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
      <p className="text-[11px] text-[var(--text-muted)]">{label}</p>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="text-[20px] font-semibold tracking-tight tabular-nums">{value}</span>
        {delta && (
          <span className="text-[10.5px] font-medium text-[var(--accent-primary)] tabular-nums">
            {delta}
          </span>
        )}
      </div>
      {sub && <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)] tabular-nums">{sub}</p>}
    </div>
  );
}

function BreakdownCard({
  title,
  items,
}: {
  title: string;
  items: { id: string; label: string; durationMs: number; secondaryLabel: string | null }[];
}) {
  const maxMs = Math.max(1, ...items.map((i) => i.durationMs));
  return (
    <section className="dewdrop-surface rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
      <h2 className="mb-3 text-[13px] font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="py-4 text-[12px] text-[var(--text-muted)]">No entries in this period.</p>
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 12).map((item) => {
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
  days: { date: string; tasksCompleted: number; productiveMs: number; focusSessions: number }[];
  weeks: number;
  metric: "time" | "tasks" | "focus";
}) {
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const totalDays = weeks * 7;
  const cells = useMemo(() => {
    const out: { date: string; value: number; label: string }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * MS_DAY);
      const iso = toIsoDate(d.getTime());
      const hit = byDate.get(iso);
      const value =
        metric === "tasks"
          ? (hit?.tasksCompleted ?? 0)
          : metric === "focus"
            ? (hit?.focusSessions ?? 0)
            : (hit?.productiveMs ?? 0);
      const label =
        metric === "time"
          ? `${iso}: ${formatDurationCompact(value)}`
          : `${iso}: ${value} ${metric === "tasks" ? "task(s)" : "focus session(s)"}`;
      out.push({ date: iso, value, label });
    }
    return out;
  }, [byDate, totalDays, metric]);

  const maxVal = Math.max(1, ...cells.map((c) => c.value));

  return (
    <div className="space-y-2">
      <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
        {cells.map((c) => {
          const level = c.value <= 0 ? 0 : Math.min(4, Math.ceil((c.value / maxVal) * 4));
          const opacity = [0, 0.25, 0.5, 0.75, 1][level] ?? 0;
          return (
            <div
              key={c.date}
              tabIndex={0}
              title={c.label}
              aria-label={c.label}
              className="dewdrop-focus h-3.5 w-3.5 rounded-[3px] border border-[var(--border-subtle)]/50"
              style={{
                backgroundColor: level === 0 ? "var(--surface-row)" : "var(--accent-primary)",
                opacity: level === 0 ? 1 : opacity,
              }}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-[10.5px] text-[var(--text-muted)]">
        <span>Less</span>
        {[0, 0.25, 0.5, 0.75, 1].map((op, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="h-3 w-3 rounded-[2px] border border-[var(--border-subtle)]/50"
            style={{
              backgroundColor: i === 0 ? "var(--surface-row)" : "var(--accent-primary)",
              opacity: i === 0 ? 1 : op,
            }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

export default InsightsApp;
