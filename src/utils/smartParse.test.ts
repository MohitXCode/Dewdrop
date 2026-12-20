import { describe, expect, it } from "vitest";
import { parseSmartTaskInput } from "@/utils/smartParse";

describe("parseSmartTaskInput", () => {
  const fixedNow = new Date(2026, 11, 20, 10, 0, 0, 0); // Sun Dec 20, 2026 10:00

  it("parses tomorrow and preserves meaningful title", () => {
    const res = parseSmartTaskInput("Buy groceries tomorrow", "09:00", fixedNow);
    expect(res.cleanTitle).toBe("Buy groceries");
    expect(res.dueDate).toBe("2026-12-21");
    expect(res.reminderAt).toBeNull();
  });

  it("parses weekday and time expression into due date and reminder", () => {
    const res = parseSmartTaskInput("Submit report Friday at 5pm", "09:00", fixedNow);
    expect(res.cleanTitle).toBe("Submit report");
    expect(res.dueDate).toBe("2026-12-25");
    expect(res.reminderAt).toBe(new Date(2026, 11, 25, 17, 0, 0, 0).getTime());
  });

  it("parses daily and monthly recurrence expressions", () => {
    const daily = parseSmartTaskInput("Drink water every day at 9am", "09:00", fixedNow);
    expect(daily.cleanTitle).toBe("Drink water");
    expect(daily.recurrenceRule?.kind).toBe("daily");
    expect(daily.dueDate).toBe("2026-12-20");
    expect(daily.reminderAt).toBe(new Date(2026, 11, 20, 9, 0, 0, 0).getTime());

    const monthly = parseSmartTaskInput("Pay rent every month", "09:00", fixedNow);
    expect(monthly.cleanTitle).toBe("Pay rent");
    expect(monthly.recurrenceRule?.kind).toBe("monthly");
  });

  it("parses next Monday and never strips title to empty", () => {
    const thisMon = parseSmartTaskInput("Team meeting Monday", "09:00", fixedNow);
    expect(thisMon.cleanTitle).toBe("Team meeting");
    expect(thisMon.dueDate).toBe("2026-12-21");

    const nextMon = parseSmartTaskInput("Team meeting next Monday", "09:00", fixedNow);
    expect(nextMon.cleanTitle).toBe("Team meeting");
    expect(nextMon.dueDate).toBe("2026-12-28");

    const onlyKeyword = parseSmartTaskInput("Tomorrow", "09:00", fixedNow);
    expect(onlyKeyword.cleanTitle).toBe("Tomorrow");
  });
});
