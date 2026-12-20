import { describe, expect, it } from "vitest";
import {
  formatDueDateLabel,
  formatLocalIsoDate,
  getQuickDueDate,
  parseLocalIsoDate,
} from "@/utils/dates";

describe("dates utility", () => {
  const wednesday = new Date(2026, 11, 16, 22, 30); // Dec 16, 2026 (Wed)

  it("formats and parses local ISO dates without timezone shift", () => {
    expect(formatLocalIsoDate(wednesday)).toBe("2026-12-16");
    const parsed = parseLocalIsoDate("2026-12-16");
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(16);
    expect(parseLocalIsoDate("2026-02-29")).toBeNull();
  });

  it("computes quick due date presets from local date", () => {
    expect(getQuickDueDate("today", wednesday)).toBe("2026-12-16");
    expect(getQuickDueDate("tomorrow", wednesday)).toBe("2026-12-17");
    expect(getQuickDueDate("weekend", wednesday)).toBe("2026-12-19"); // Saturday
    expect(getQuickDueDate("nextWeek", wednesday)).toBe("2026-12-21"); // Monday
  });

  it("formats friendly relative labels and detects overdue dates", () => {
    expect(formatDueDateLabel("2026-12-16", wednesday)).toEqual({
      label: "Today",
      isOverdue: false,
    });
    expect(formatDueDateLabel("2026-12-17", wednesday)).toEqual({
      label: "Tomorrow",
      isOverdue: false,
    });
    expect(formatDueDateLabel("2026-12-15", wednesday)).toEqual({
      label: "Overdue · Yesterday",
      isOverdue: true,
    });
    expect(formatDueDateLabel("2026-12-10", wednesday).isOverdue).toBe(true);
  });
});
