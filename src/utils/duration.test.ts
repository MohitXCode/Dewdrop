import { describe, expect, it } from "vitest";
import { formatDurationCompact, formatElapsedClock, parseDurationInput } from "@/utils/duration";

describe("duration helpers", () => {
  it("parses flexible human duration expressions", () => {
    expect(parseDurationInput("15m")).toBe(15 * 60_000);
    expect(parseDurationInput("30")).toBe(30 * 60_000);
    expect(parseDurationInput("1h")).toBe(60 * 60_000);
    expect(parseDurationInput("1h 30m")).toBe(90 * 60_000);
    expect(parseDurationInput("2h 15m")).toBe(135 * 60_000);
    expect(parseDurationInput("1.5h")).toBe(90 * 60_000);
    expect(parseDurationInput("")).toBeNull();
    expect(parseDurationInput("-5m")).toBeNull();
    expect(parseDurationInput("0m")).toBeNull();
    expect(parseDurationInput("abc")).toBeNull();
  });

  it("formats compact durations and elapsed clocks", () => {
    expect(formatDurationCompact(0)).toBe("0m");
    expect(formatDurationCompact(35_000)).toBe("35s");
    expect(formatDurationCompact(45_000)).toBe("45s");
    expect(formatDurationCompact(90_000)).toBe("1m 30s");
    expect(formatDurationCompact(15 * 60_000)).toBe("15m");
    expect(formatDurationCompact(25 * 60_000)).toBe("25m");
    expect(formatDurationCompact(60 * 60_000)).toBe("1h");
    expect(formatDurationCompact(75 * 60_000)).toBe("1h 15m");
    expect(formatDurationCompact(90 * 60_000)).toBe("1h 30m");

    expect(formatElapsedClock(0)).toBe("00:00");
    expect(formatElapsedClock(35_000)).toBe("00:35");
    expect(formatElapsedClock(65_000)).toBe("01:05");
    expect(formatElapsedClock(90_000)).toBe("01:30");
    expect(formatElapsedClock(25 * 60_000)).toBe("25:00");
    expect(formatElapsedClock(75 * 60_000)).toBe("01:15:00");
    expect(formatElapsedClock(3_725_000)).toBe("01:02:05");
  });
});
