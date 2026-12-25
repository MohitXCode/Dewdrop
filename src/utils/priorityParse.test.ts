import { describe, expect, it } from "vitest";
import { parseHashtags } from "@/utils/hashtagParse";
import { parsePriorityShortcut } from "@/utils/priorityParse";
import { parseSmartTaskInput } from "@/utils/smartParse";

describe("parsePriorityShortcut", () => {
  it("recognizes every supported priority shortcut and alias case-insensitively", () => {
    const cases: Array<[string, "high" | "medium" | "low" | "none"]> = [
      ["Task !high", "high"],
      ["Task !h", "high"],
      ["Task !1", "high"],
      ["Task !HIGH", "high"],
      ["Task !medium", "medium"],
      ["Task !med", "medium"],
      ["Task !MED", "medium"],
      ["Task !m", "medium"],
      ["Task !2", "medium"],
      ["Task !low", "low"],
      ["Task !l", "low"],
      ["Task !3", "low"],
      ["Task !none", "none"],
      ["Task !0", "none"],
    ];

    for (const [input, expected] of cases) {
      const res = parsePriorityShortcut(input);
      expect(res.priority).toBe(expected);
      expect(res.hasMatch).toBe(true);
      expect(res.cleanTitle).toBe("Task");
      expect(res.strippedTitle).toBe("Task");
    }
  });

  it("supports beginning, middle, end, multiple, and conflicting priority tokens (last wins)", () => {
    expect(parsePriorityShortcut("!1 Submit assignment")).toMatchObject({
      cleanTitle: "Submit assignment",
      priority: "high",
    });
    expect(parsePriorityShortcut("Call Alex !medium tomorrow")).toMatchObject({
      cleanTitle: "Call Alex tomorrow",
      priority: "medium",
    });
    expect(parsePriorityShortcut("Finish report !low !high")).toMatchObject({
      cleanTitle: "Finish report",
      priority: "high",
    });
    expect(parsePriorityShortcut("Water plants !high !0")).toMatchObject({
      cleanTitle: "Water plants",
      priority: "none",
    });
  });

  it("preserves Unicode, multiline text, punctuation, and normalizes surrounding whitespace", () => {
    const res = parsePriorityShortcut("  买咖啡   ☕   !2   tonight!  ");
    expect(res.cleanTitle).toBe("买咖啡 ☕ tonight!");
    expect(res.priority).toBe("medium");

    const multi = parsePriorityShortcut("Line one !1\nLine two");
    expect(multi.cleanTitle).toBe("Line one\nLine two");
    expect(multi.priority).toBe("high");
  });

  it("prevents false-positive recognition in punctuation, URLs, emails, paths, and unrecognized tokens", () => {
    const unchanged = [
      "Great job!",
      "Hello!!!",
      "Important!high",
      "https://example.com/!high",
      "name![high@example.com](mailto:high@example.com)",
      "C:\\docs\\!high",
      "Check !higher quality",
      "Error !123 happened",
      "Mark !important item",
      "Drive on !highway 101",
      "Level !4 alert",
      "Score !-1",
    ];
    for (const input of unchanged) {
      const res = parsePriorityShortcut(input);
      expect(res.priority).toBeNull();
      expect(res.hasMatch).toBe(false);
      expect(res.cleanTitle).toBe(input);
    }
  });

  it("supports backslash-escaped literal shortcuts and empty-title detection", () => {
    const escaped = parsePriorityShortcut("Write \\!high in documentation");
    expect(escaped.priority).toBeNull();
    expect(escaped.hasMatch).toBe(false);
    expect(escaped.cleanTitle).toBe("Write !high in documentation");

    const onlyShortcut = parsePriorityShortcut("   !high   ");
    expect(onlyShortcut.priority).toBe("high");
    expect(onlyShortcut.hasMatch).toBe(true);
    expect(onlyShortcut.strippedTitle).toBe("");
  });

  it("combines cleanly with hashtags, dates, and reminder times", () => {
    const fixedNow = new Date(2026, 11, 20, 10, 0, 0, 0); // Sun Dec 20, 2026
    const combinedCases = [
      {
        input: "Review Q4 budget tomorrow !high #finance",
        title: "Review Q4 budget",
        priority: "high",
        dueDate: "2026-12-21",
        tags: ["finance"],
      },
      {
        input: "Buy groceries today !2 #personal",
        title: "Buy groceries",
        priority: "medium",
        dueDate: "2026-12-20",
        tags: ["personal"],
      },
      {
        input: "!1 Submit project tomorrow at 5pm #work",
        title: "Submit project",
        priority: "high",
        dueDate: "2026-12-21",
        tags: ["work"],
      },
      {
        input: "Read for 20 minutes !low #health",
        title: "Read for 20 minutes",
        priority: "low",
        dueDate: null,
        tags: ["health"],
      },
      {
        input: "Call Alex tomorrow !h #work #urgent",
        title: "Call Alex",
        priority: "high",
        dueDate: "2026-12-21",
        tags: ["work", "urgent"],
      },
      {
        input: "Prepare presentation !MED #office",
        title: "Prepare presentation",
        priority: "medium",
        dueDate: null,
        tags: ["office"],
      },
      {
        input: "Clean workspace !3",
        title: "Clean workspace",
        priority: "low",
        dueDate: null,
        tags: [],
      },
      {
        input: "Plan weekend getaway !none #personal",
        title: "Plan weekend getaway",
        priority: "none",
        dueDate: null,
        tags: ["personal"],
      },
    ];

    for (const c of combinedCases) {
      const h = parseHashtags(c.input);
      const s = parseSmartTaskInput(h.tags.length > 0 ? h.cleanTitle : c.input, "09:00", fixedNow);
      expect(s.cleanTitle).toBe(c.title);
      expect(s.priority).toBe(c.priority);
      expect(s.dueDate).toBe(c.dueDate);
      expect(h.tags).toEqual(c.tags);
    }
  });
});
