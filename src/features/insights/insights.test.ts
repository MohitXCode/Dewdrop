import { describe, expect, it } from "vitest";
import { formatDelta } from "@/types/insights";

describe("insights helpers", () => {
  it("formats period deltas and suppresses misleading percentages when previous is zero", () => {
    expect(formatDelta(10, null)).toBeNull();
    expect(formatDelta(10, 0)).toBeNull();
    expect(formatDelta(10, 10)).toBe("0%");
    expect(formatDelta(15, 10)).toBe("+50%");
    expect(formatDelta(5, 10)).toBe("-50%");
  });
});
