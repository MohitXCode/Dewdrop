import type { RecurrenceRule } from "@/types/task";

export type DueDatePreset = "today" | "tomorrow" | "weekend" | "nextWeek";
export type ReminderPreset = "laterToday" | "in15m" | "in30m" | "in1h" | "tomorrowMorning";

export function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalIsoDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function getQuickDueDate(preset: DueDatePreset, now: Date = new Date()): string {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOfWeek = base.getDay(); // 0 = Sun .. 6 = Sat

  switch (preset) {
    case "today":
      return formatLocalIsoDate(base);
    case "tomorrow":
      base.setDate(base.getDate() + 1);
      return formatLocalIsoDate(base);
    case "weekend": {
      const daysUntilSaturday = dayOfWeek === 6 ? 7 : 6 - dayOfWeek;
      base.setDate(base.getDate() + daysUntilSaturday);
      return formatLocalIsoDate(base);
    }
    case "nextWeek": {
      const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
      base.setDate(base.getDate() + daysUntilMonday);
      return formatLocalIsoDate(base);
    }
  }
}

export function formatDueDateLabel(
  isoDate: string,
  now: Date = new Date(),
): { label: string; isOverdue: boolean } {
  const target = parseLocalIsoDate(isoDate);
  if (!target) {
    return { label: isoDate, isOverdue: false };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays < 0) {
    const shortDate = target.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      label: diffDays === -1 ? "Overdue · Yesterday" : `Overdue · ${shortDate}`,
      isOverdue: true,
    };
  }
  if (diffDays === 0) {
    return { label: "Today", isOverdue: false };
  }
  if (diffDays === 1) {
    return { label: "Tomorrow", isOverdue: false };
  }
  if (diffDays <= 6) {
    return {
      label: target.toLocaleDateString(undefined, { weekday: "short" }),
      isOverdue: false,
    };
  }

  const sameYear = target.getFullYear() === today.getFullYear();
  return {
    label: target.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    }),
    isOverdue: false,
  };
}

function parseHhmm(raw: string): { hours: number; minutes: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return { hours: 9, minutes: 0 };
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  return { hours, minutes };
}

export function getQuickReminderTimestamp(
  preset: ReminderPreset,
  defaultTimeHHMM = "09:00",
  now: Date = new Date(),
): number {
  switch (preset) {
    case "in15m":
      return now.getTime() + 15 * 60_000;
    case "in30m":
      return now.getTime() + 30 * 60_000;
    case "in1h":
      return now.getTime() + 60 * 60_000;
    case "laterToday": {
      const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0, 0, 0);
      if (target.getTime() <= now.getTime() + 15 * 60_000) {
        return now.getTime() + 2 * 60 * 60_000;
      }
      return target.getTime();
    }
    case "tomorrowMorning": {
      const { hours, minutes } = parseHhmm(defaultTimeHHMM);
      const target = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        hours,
        minutes,
        0,
        0,
      );
      return target.getTime();
    }
  }
}

export function formatReminderLabel(timestampMs: number, now: Date = new Date()): string {
  const target = new Date(timestampMs);
  const timeStr = target.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffDays = Math.round((targetDay.getTime() - today.getTime()) / 86_400_000);
  if (diffDays === 0) return `Today ${timeStr}`;
  if (diffDays === 1) return `Tomorrow ${timeStr}`;
  if (diffDays === -1) return `Yesterday ${timeStr}`;
  const dateStr = target.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${dateStr} ${timeStr}`;
}

export function toLocalDateTimeInputValue(timestampMs: number): string {
  const d = new Date(timestampMs);
  const date = formatLocalIsoDate(d);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${date}T${hh}:${mm}`;
}

export function fromLocalDateTimeInputValue(raw: string): number | null {
  if (!raw.trim()) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

const WEEKDAY_SHORT: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

export function formatRecurrenceLabel(rule: RecurrenceRule): string {
  const interval = Math.max(1, rule.interval);
  switch (rule.kind) {
    case "daily":
      return interval === 1 ? "Daily" : `Every ${interval}d`;
    case "weekdays":
      return "Weekdays";
    case "weekly": {
      const days =
        rule.weekdays.length > 0
          ? ` (${rule.weekdays
              .map((d) => WEEKDAY_SHORT[d] ?? "")
              .filter(Boolean)
              .join(", ")})`
          : "";
      return interval === 1 ? `Weekly${days}` : `Every ${interval}w${days}`;
    }
    case "monthly":
      return interval === 1 ? "Monthly" : `Every ${interval}mo`;
    case "yearly":
      return interval === 1 ? "Yearly" : `Every ${interval}yr`;
    case "custom": {
      const days =
        rule.weekdays.length > 0
          ? ` (${rule.weekdays
              .map((d) => WEEKDAY_SHORT[d] ?? "")
              .filter(Boolean)
              .join(", ")})`
          : "";
      return `Every ${interval}d${days}`;
    }
  }
}
