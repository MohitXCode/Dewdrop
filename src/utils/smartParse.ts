import type { RecurrenceRule, TaskPriority } from "@/types/task";
import { formatLocalIsoDate } from "@/utils/dates";
import { parsePriorityShortcut } from "@/utils/priorityParse";

export interface SmartParseResult {
  cleanTitle: string;
  strippedTitle: string;
  originalTitle: string;
  dueDate: string | null;
  reminderAt: number | null;
  recurrenceRule: RecurrenceRule | null;
  priority: TaskPriority | null;
  hasMatches: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function nextWeekdayDate(base: Date, targetDay: number, forceNextWeek: boolean): Date {
  const current = base.getDay();
  let diff = (targetDay - current + 7) % 7;
  if (diff === 0 || forceNextWeek) {
    diff = diff === 0 ? 7 : diff + (forceNextWeek && diff < 7 ? 7 : 0);
  }
  return addDays(base, diff);
}

function parseHhmm(raw: string): { hours: number; minutes: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return { hours: 9, minutes: 0 };
  return {
    hours: Math.min(23, Math.max(0, Number(match[1]))),
    minutes: Math.min(59, Math.max(0, Number(match[2]))),
  };
}

export function parseSmartTaskInput(
  raw: string,
  defaultReminderTime = "09:00",
  now: Date = new Date(),
): SmartParseResult {
  const originalTitle = raw.trim();
  if (!originalTitle) {
    return {
      cleanTitle: "",
      strippedTitle: "",
      originalTitle: "",
      dueDate: null,
      reminderAt: null,
      recurrenceRule: null,
      priority: null,
      hasMatches: false,
    };
  }

  const priorityResult = parsePriorityShortcut(originalTitle);
  let working = priorityResult.strippedTitle;
  let dueDateObj: Date | null = null;
  let recurrenceRule: RecurrenceRule | null = null;
  let parsedTime: { hours: number; minutes: number } | null = null;

  const stripMatch = (pattern: RegExp, onMatch: (m: RegExpExecArray) => void) => {
    const match = pattern.exec(working);
    if (match) {
      onMatch(match);
      working = `${working.slice(0, match.index)} ${working.slice(match.index + match[0].length)}`
        .replace(/\s{2,}/g, " ")
        .trim();
    }
  };

  // 1. Recurrence patterns
  stripMatch(/\b(?:every\s+(\d+)\s+(days?|weeks?|months?|years?))\b/i, (m) => {
    const interval = Math.max(1, Math.min(365, Number(m[1])));
    const unit = (m[2] ?? "").toLowerCase();
    const kind = unit.startsWith("week")
      ? "weekly"
      : unit.startsWith("month")
        ? "monthly"
        : unit.startsWith("year")
          ? "yearly"
          : "daily";
    recurrenceRule = {
      kind,
      interval,
      weekdays: [],
      endDate: null,
      maxOccurrences: null,
      completedCount: 0,
    };
  });

  if (!recurrenceRule) {
    stripMatch(/\b(every\s+weekdays?|weekdays)\b/i, () => {
      recurrenceRule = {
        kind: "weekdays",
        interval: 1,
        weekdays: [],
        endDate: null,
        maxOccurrences: null,
        completedCount: 0,
      };
    });
  }

  if (!recurrenceRule) {
    stripMatch(
      /\b(every\s+day|daily|every\s+week|weekly|every\s+month|monthly|every\s+year|yearly)\b/i,
      (m) => {
        const phrase = (m[1] ?? "").toLowerCase();
        const kind = phrase.includes("week")
          ? "weekly"
          : phrase.includes("month")
            ? "monthly"
            : phrase.includes("year")
              ? "yearly"
              : "daily";
        recurrenceRule = {
          kind,
          interval: 1,
          weekdays: [],
          endDate: null,
          maxOccurrences: null,
          completedCount: 0,
        };
      },
    );
  }

  // 2. Date patterns
  stripMatch(/\b(today|tomorrow)\b/i, (m) => {
    const word = (m[1] ?? "").toLowerCase();
    dueDateObj = word === "tomorrow" ? addDays(now, 1) : addDays(now, 0);
  });

  if (!dueDateObj) {
    stripMatch(/\bin\s+(\d+)\s+days?\b/i, (m) => {
      const days = Math.max(0, Math.min(365, Number(m[1])));
      dueDateObj = addDays(now, days);
    });
  }

  if (!dueDateObj) {
    stripMatch(
      /\b(next\s+)?(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|sun)\b/i,
      (m) => {
        const hasNext = Boolean(m[1]);
        const wd = WEEKDAY_MAP[(m[2] ?? "").toLowerCase()];
        if (wd !== undefined) {
          dueDateObj = nextWeekdayDate(now, wd, hasNext);
        }
      },
    );
  }

  // 3. Time pattern -> reminderAt
  stripMatch(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i, (m) => {
    let hours = Number(m[1]);
    const minutes = m[2] ? Number(m[2]) : 0;
    const meridiem = m[3]?.toLowerCase();
    if (minutes < 0 || minutes > 59) return;
    if (meridiem === "pm" && hours < 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
    if (hours >= 0 && hours <= 23) {
      parsedTime = { hours, minutes };
    }
  });

  // If recurrence was detected without an explicit due date, anchor to today (or tomorrow if parsed time passed).
  if (recurrenceRule && !dueDateObj) {
    dueDateObj = addDays(now, 0);
  }

  let reminderAt: number | null = null;
  if (parsedTime !== null) {
    const baseDay = dueDateObj ?? addDays(now, 0);
    const candidate = new Date(
      baseDay.getFullYear(),
      baseDay.getMonth(),
      baseDay.getDate(),
      (parsedTime as { hours: number; minutes: number }).hours,
      (parsedTime as { hours: number; minutes: number }).minutes,
      0,
      0,
    );
    if (!dueDateObj && candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
      dueDateObj = addDays(now, 1);
    }
    reminderAt = candidate.getTime();
  } else if (recurrenceRule && dueDateObj) {
    // Keep reminder optional unless time was specified; dueDate is enough.
    void parseHhmm(defaultReminderTime);
  }

  const dueDate = dueDateObj ? formatLocalIsoDate(dueDateObj) : null;
  const strippedTitle = working.trim();
  const cleanTitle = strippedTitle.length > 0 ? strippedTitle : priorityResult.cleanTitle;
  const hasMatches =
    dueDate !== null || reminderAt !== null || recurrenceRule !== null || priorityResult.hasMatch;

  return {
    cleanTitle,
    strippedTitle,
    originalTitle,
    dueDate,
    reminderAt,
    recurrenceRule,
    priority: priorityResult.priority,
    hasMatches,
  };
}
