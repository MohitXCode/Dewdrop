import { describe, expect, it } from "vitest";
import { applyFormatToRange, spliceSpansText, spansToText } from "@/features/notes/noteSpans";
import type { NoteSpan } from "@/types/note";

describe("noteSpans selection-aware formatting", () => {
  it("applies mixed bold and italic strictly to selected substrings without clobbering neighbors", () => {
    let spans: NoteSpan[] = [{ text: "Normal bold italic normal" }];
    spans = applyFormatToRange(spans, 7, 11, "bold");
    spans = applyFormatToRange(spans, 12, 18, "italic");

    expect(spans).toEqual([
      { text: "Normal " },
      { text: "bold", bold: true },
      { text: " " },
      { text: "italic", italic: true },
      { text: " normal" },
    ]);

    // Toggling bold off on the already-bold slice merges cleanly back into plain text while preserving italic.
    spans = applyFormatToRange(spans, 7, 11, "bold");
    expect(spans).toEqual([
      { text: "Normal bold " },
      { text: "italic", italic: true },
      { text: " normal" },
    ]);
  });

  it("preserves formatting on unaffected spans when editing plain text", () => {
    const initial: NoteSpan[] = [{ text: "Hello " }, { text: "world", bold: true }, { text: "!" }];
    const edited = spliceSpansText(initial, "Hello brave world!");
    expect(spansToText(edited)).toBe("Hello brave world!");
    expect(edited.find((s) => s.text === "world")?.bold).toBe(true);
  });

  it("handles Unicode and emoji safely during range formatting", () => {
    const spans = applyFormatToRange([{ text: "Notes 🚀 世界" }], 0, 5, "underline");
    expect(spans).toEqual([{ text: "Notes", underline: true }, { text: " 🚀 世界" }]);
  });
});
