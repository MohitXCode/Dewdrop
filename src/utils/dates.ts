export type DueDatePreset = "today" | "tomorrow" | "weekend" | "nextWeek";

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
