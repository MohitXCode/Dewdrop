import { formatFullDate, formatShortDate, type DateRangePreset } from "@/types/insights";

/** Returns a local calendar Date anchored at `00:00:00.000` local time. */
export function startOfLocalDate(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Adds a whole number of local calendar days (DST-safe: uses `new Date(y, m, d + delta)`
 * instead of adding `86_400_000` milliseconds, avoiding 23h/25h transition drift).
 */
export function addCalendarDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Formats a local Date as `YYYY-MM-DD`. */
export function toIsoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Parses `YYYY-MM-DD` strictly as a local calendar date at `00:00:00`. */
export function parseIsoLocalDate(iso: string): Date | null {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

/** Counts inclusive local calendar days between two dates (handles DST, leap years, year boundaries). */
export function diffCalendarDays(start: Date, end: Date): number {
  const utcA = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const utcB = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

export interface ComputedDateRange {
  startMs: number;
  endMs: number;
  prevStartMs: number;
  prevEndMs: number;
  defaultGroupBy: "day" | "week" | "month";
  label: string;
}

/**
 * Computes DST-safe half-open local date ranges `[startMs, endMs)` and an equivalent
 * preceding comparison window `[prevStartMs, prevEndMs)`.
 */
export function computeCalendarRange(
  preset: DateRangePreset,
  shiftPeriods: number,
  customStart: string,
  customEnd: string,
  nowInput: Date = new Date(),
): ComputedDateRange {
  const today = startOfLocalDate(nowInput);

  if (preset === "custom" && customStart && customEnd) {
    const sDate = parseIsoLocalDate(customStart) ?? today;
    const eDateRaw = parseIsoLocalDate(customEnd) ?? sDate;
    const eDate = eDateRaw >= sDate ? eDateRaw : sDate;
    const endExclusive = addCalendarDays(eDate, 1);
    const spanDays = Math.max(1, diffCalendarDays(sDate, endExclusive));
    const prevStart = addCalendarDays(sDate, -spanDays);
    return {
      startMs: sDate.getTime(),
      endMs: endExclusive.getTime(),
      prevStartMs: prevStart.getTime(),
      prevEndMs: sDate.getTime(),
      defaultGroupBy: spanDays > 120 ? "month" : spanDays > 35 ? "week" : "day",
      label: `${formatShortDate(toIsoLocalDate(sDate))} – ${formatShortDate(toIsoLocalDate(eDate))}`,
    };
  }

  let startDate: Date;
  let endExclusive: Date;
  let prevStartDate: Date;
  let label: string;

  switch (preset) {
    case "today":
      startDate = addCalendarDays(today, shiftPeriods);
      endExclusive = addCalendarDays(startDate, 1);
      prevStartDate = addCalendarDays(startDate, -1);
      label = shiftPeriods === 0 ? "Today" : formatFullDate(toIsoLocalDate(startDate));
      break;
    case "yesterday":
      startDate = addCalendarDays(today, shiftPeriods - 1);
      endExclusive = addCalendarDays(startDate, 1);
      prevStartDate = addCalendarDays(startDate, -1);
      label = shiftPeriods === 0 ? "Yesterday" : formatFullDate(toIsoLocalDate(startDate));
      break;
    case "thisWeek": {
      const dow = (today.getDay() + 6) % 7; // Monday = 0
      startDate = addCalendarDays(today, -dow + shiftPeriods * 7);
      endExclusive = addCalendarDays(startDate, 7);
      prevStartDate = addCalendarDays(startDate, -7);
      label =
        shiftPeriods === 0 ? "This week" : `${formatShortDate(toIsoLocalDate(startDate))} (week)`;
      break;
    }
    case "lastWeek": {
      const dow = (today.getDay() + 6) % 7;
      startDate = addCalendarDays(today, -(dow + 7) + shiftPeriods * 7);
      endExclusive = addCalendarDays(startDate, 7);
      prevStartDate = addCalendarDays(startDate, -7);
      label =
        shiftPeriods === 0 ? "Last week" : `${formatShortDate(toIsoLocalDate(startDate))} (week)`;
      break;
    }
    case "thisMonth":
      startDate = new Date(today.getFullYear(), today.getMonth() + shiftPeriods, 1);
      endExclusive = new Date(today.getFullYear(), today.getMonth() + shiftPeriods + 1, 1);
      prevStartDate = new Date(today.getFullYear(), today.getMonth() + shiftPeriods - 1, 1);
      label = startDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    case "lastMonth":
      startDate = new Date(today.getFullYear(), today.getMonth() + shiftPeriods - 1, 1);
      endExclusive = new Date(today.getFullYear(), today.getMonth() + shiftPeriods, 1);
      prevStartDate = new Date(today.getFullYear(), today.getMonth() + shiftPeriods - 2, 1);
      label = startDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      break;
    case "last30":
    default: {
      endExclusive = addCalendarDays(today, 1 + shiftPeriods * 30);
      startDate = addCalendarDays(endExclusive, -30);
      prevStartDate = addCalendarDays(startDate, -30);
      const inclusiveEnd = addCalendarDays(endExclusive, -1);
      label =
        shiftPeriods === 0
          ? "Last 30 days"
          : `${formatShortDate(toIsoLocalDate(startDate))} – ${formatShortDate(toIsoLocalDate(inclusiveEnd))}`;
      break;
    }
  }

  return {
    startMs: startDate.getTime(),
    endMs: endExclusive.getTime(),
    prevStartMs: prevStartDate.getTime(),
    prevEndMs: startDate.getTime(),
    defaultGroupBy: "day",
    label,
  };
}
