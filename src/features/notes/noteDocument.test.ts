import { describe, expect, it } from "vitest";
import {
  extractNotePlainText,
  NOTE_COLOR_LIST,
  NOTE_PRESETS,
  parseNoteDocument,
  resolveNotePalette,
} from "@/features/notes/noteColors";

describe("sticky note document and color helpers", () => {
  it("parses valid structured documents and extracts plain text with checklists", () => {
    const raw = JSON.stringify({
      version: 1,
      blocks: [
        { id: "1", type: "paragraph", spans: [{ text: "Hello 🚀 世界", bold: true }] },
        { id: "2", type: "checklist", checked: true, spans: [{ text: "Ship notes" }] },
        { id: "3", type: "bullet", spans: [{ text: "Keep it calm" }] },
      ],
    });
    const doc = parseNoteDocument(raw);
    expect(doc.blocks).toHaveLength(3);
    expect(doc.blocks[0]?.spans[0]?.bold).toBe(true);
    expect(extractNotePlainText(doc)).toBe("Hello 🚀 世界\n[x] Ship notes\n• Keep it calm");
  });

  it("recovers gracefully from malformed JSON without throwing", () => {
    const doc = parseNoteDocument("{not valid json");
    expect(doc.version).toBe(1);
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0]?.type).toBe("paragraph");
  });

  it("defines light and dark palettes for every note color preset", () => {
    for (const preset of NOTE_COLOR_LIST) {
      expect(NOTE_PRESETS[preset].light.bg).toBeTruthy();
      expect(NOTE_PRESETS[preset].dark.bg).toBeTruthy();
      expect(resolveNotePalette(preset, "dark").id).toBe(preset);
      expect(resolveNotePalette(preset, "light").id).toBe(preset);
    }
  });
});
