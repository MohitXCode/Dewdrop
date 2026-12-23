import { describe, expect, it } from "vitest";
import {
  extractNotePlainText,
  NOTE_COLOR_LIST,
  NOTE_PRESETS,
  parseNoteDocument,
  parseNoteDocumentWithRecovery,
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

  it("recovers legacy ProseMirror/TipTap doc structures with formatting intact", () => {
    const legacy = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Morning focus checklist:", marks: [{ type: "bold" }] }],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Keep the desk clear" }] },
              ],
            },
          ],
        },
      ],
    });
    const res = parseNoteDocumentWithRecovery(
      legacy,
      "Morning focus checklist:\n- Keep the desk clear",
    );
    expect(res.status).toBe("recovered_legacy");
    expect(res.doc.blocks).toHaveLength(2);
    expect(res.doc.blocks[0]?.spans[0]).toEqual({
      text: "Morning focus checklist:",
      bold: true,
      italic: undefined,
      underline: undefined,
      strike: undefined,
    });
    expect(res.doc.blocks[1]?.type).toBe("bullet");
  });

  it("recovers from plain text when JSON is malformed and flags unrecoverable invalid JSON", () => {
    const recovered = parseNoteDocumentWithRecovery(
      "{not valid json",
      "Line 1\n[ ] Task A\n- Bullet B",
    );
    expect(recovered.status).toBe("recovered_text");
    expect(recovered.doc.blocks).toHaveLength(3);
    expect(recovered.doc.blocks[1]?.type).toBe("checklist");
    expect(recovered.doc.blocks[2]?.type).toBe("bullet");

    const invalid = parseNoteDocumentWithRecovery("{not valid json", "");
    expect(invalid.status).toBe("invalid");

    const empty = parseNoteDocumentWithRecovery("{}", "");
    expect(empty.status).toBe("ok");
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
