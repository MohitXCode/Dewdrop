import { describe, expect, it } from "vitest";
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
});
