import { describe, expect, it } from "vitest";
import { formatCountdown, getFocusTypeLabel } from "@/types/focus";

describe("focus helpers", () => {
  it("formats countdown values with tabular leading zeroes and clamps negatives", () => {
    expect(formatCountdown(25 * 60_000)).toBe("25:00");
    expect(formatCountdown(59_001)).toBe("01:00");
    expect(formatCountdown(59_000)).toBe("00:59");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-5_000)).toBe("00:00");
  });

  it("maps session types to readable labels", () => {
    expect(getFocusTypeLabel("focus")).toBe("Focus");
    expect(getFocusTypeLabel("shortBreak")).toBe("Short Break");
    expect(getFocusTypeLabel("longBreak")).toBe("Long Break");
  });
});
