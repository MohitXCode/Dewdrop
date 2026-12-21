import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  computeCalendarRange,
  diffCalendarDays,
  toIsoLocalDate,
} from "@/features/insights/dateRanges";
import { formatDelta, formatFullDate, formatShortDate } from "@/types/insights";

describe("insights helpers", () => {
  it("formats period deltas and suppresses misleading percentages when previous is zero", () => {
    expect(formatDelta(10, null)).toBeNull();
    expect(formatDelta(10, 0)).toBeNull();
    expect(formatDelta(10, 10)).toBe("0%");
    expect(formatDelta(15, 10)).toBe("+50%");
    expect(formatDelta(5, 10)).toBe("-50%");
  });

  it("formats ISO calendar keys as human-readable short and full dates", () => {
    expect(formatShortDate(null)).toBe("—");
    expect(formatShortDate("2026-12-05")).toBe("Dec 5");
    expect(formatShortDate("2026-01-19")).toBe("Jan 19");
    expect(formatFullDate("2026-12-05")).toBe("Dec 5, 2026");
  });

  it("handles leap years, month boundaries, and year boundaries using local calendar math", () => {
    // Leap day 2024
    const feb28 = new Date(2024, 1, 28);
    expect(toIsoLocalDate(addCalendarDays(feb28, 1))).toBe("2024-02-29");
    expect(toIsoLocalDate(addCalendarDays(feb28, 2))).toBe("2024-03-01");
    expect(diffCalendarDays(feb28, new Date(2024, 2, 1))).toBe(2);

    // Non-leap 2025
    const feb28_25 = new Date(2025, 1, 28);
    expect(toIsoLocalDate(addCalendarDays(feb28_25, 1))).toBe("2025-03-01");

    // Year boundary
    const dec31 = new Date(2025, 11, 31);
    expect(toIsoLocalDate(addCalendarDays(dec31, 1))).toBe("2026-01-01");

    // Equivalent preceding windows for last30, thisWeek, and custom range
    const anchor = new Date(2026, 2, 15, 14, 30);
    const r30 = computeCalendarRange("last30", 0, "", "", anchor);
    expect(diffCalendarDays(new Date(r30.startMs), new Date(r30.endMs))).toBe(30);
    expect(diffCalendarDays(new Date(r30.prevStartMs), new Date(r30.prevEndMs))).toBe(30);

    const rWeek = computeCalendarRange("thisWeek", 0, "", "", anchor);
    expect(new Date(rWeek.startMs).getDay()).toBe(1); // Monday
    expect(diffCalendarDays(new Date(rWeek.startMs), new Date(rWeek.endMs))).toBe(7);

    const rCustom = computeCalendarRange("custom", 0, "2026-03-01", "2026-03-10", anchor);
    expect(diffCalendarDays(new Date(rCustom.startMs), new Date(rCustom.endMs))).toBe(10);
    expect(diffCalendarDays(new Date(rCustom.prevStartMs), new Date(rCustom.prevEndMs))).toBe(10);
  });

  it("produces contiguous calendar dates across US/EU spring-forward and fall-back months", () => {
    // Stepping day-by-day across March (spring-forward) and November (fall-back) must never skip or repeat a date.
    for (const [y, m, d] of [
      [2026, 2, 7], // March 2026 (US DST spring-forward)
      [2026, 9, 24], // October 2026 (EU DST fall-back)
      [2026, 10, 1], // November 2026 (US DST fall-back)
    ] as const) {
      const start = new Date(y, m, d);
      const seen = new Set<string>();
      for (let i = 0; i < 10; i++) {
        const iso = toIsoLocalDate(addCalendarDays(start, i));
        expect(seen.has(iso)).toBe(false);
        seen.add(iso);
      }
      expect(seen.size).toBe(10);
    }
  });
});
