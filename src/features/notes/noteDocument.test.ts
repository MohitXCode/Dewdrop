// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractNotePlainText,
  NOTE_COLOR_LIST,
  NOTE_PRESETS,
  parseNoteDocument,
  parseNoteDocumentWithRecovery,
  resolveNotePalette,
} from "@/features/notes/noteColors";
import StickyNoteApp from "@/features/notes/StickyNoteApp";

const mockInvoke = vi.fn();
const mockListen = vi.fn();
const mockOnCloseRequested = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => mockListen(...args),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    label: "note-test-1",
    onCloseRequested: (...args: unknown[]) => mockOnCloseRequested(...args),
    startDragging: vi.fn(),
  }),
}));

describe("sticky note document and color helpers", () => {
  it("parses valid structured documents and preserves legitimate empty paragraphs and empty notes", () => {
    const raw = JSON.stringify({
      version: 1,
      blocks: [
        { id: "1", type: "paragraph", spans: [{ text: "Hello 🚀 世界", bold: true }] },
        { id: "2", type: "paragraph", spans: [{ text: "" }] },
        { id: "3", type: "paragraph", spans: [] },
        { id: "4", type: "checklist", checked: true, spans: [{ text: "Ship notes" }] },
        { id: "5", type: "bullet", spans: [{ text: "Keep it calm" }] },
        { id: "6", type: "numbered", spans: [{ text: "Step one" }] },
      ],
    });
    const res = parseNoteDocumentWithRecovery(raw);
    expect(res.status).toBe("ok");
    expect(res.doc.blocks).toHaveLength(6);
    expect(res.doc.blocks[0]?.spans[0]?.bold).toBe(true);
    expect(res.doc.blocks[2]?.spans).toEqual([{ text: "" }]);
    expect(extractNotePlainText(res.doc)).toBe(
      "Hello 🚀 世界\n\n\n[x] Ship notes\n• Keep it calm\nStep one",
    );

    expect(parseNoteDocumentWithRecovery("", "").status).toBe("ok");
    expect(parseNoteDocumentWithRecovery("{}", "").status).toBe("ok");
    expect(parseNoteDocument("{}").blocks).toEqual([
      { id: "b-1", type: "paragraph", spans: [{ text: "" }] },
    ]);
  });

  it("rejects mixed valid/malformed blocks, missing spans, and invalid text types without silent data loss", () => {
    const mixedMissingSpans = JSON.stringify({
      version: 1,
      blocks: [
        { id: "b-1", type: "paragraph", spans: [{ text: "First" }] },
        { id: "b-2", type: "paragraph", text: "Second" },
      ],
    });
    const recoveredMixed = parseNoteDocumentWithRecovery(mixedMissingSpans, "First\nSecond");
    expect(recoveredMixed.status).toBe("recovered_text");
    expect(recoveredMixed.doc.blocks.map((b) => b.spans[0]?.text)).toEqual(["First", "Second"]);

    const invalidMixedNoFallback = parseNoteDocumentWithRecovery(mixedMissingSpans, "");
    expect(invalidMixedNoFallback.status).toBe("invalid");
    expect(invalidMixedNoFallback.reason).toBe("malformed_document");

    const numericSpanText = JSON.stringify({
      version: 1,
      blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: 42 }] }],
    });
    const recoveredNumeric = parseNoteDocumentWithRecovery(numericSpanText, "First\nSecond");
    expect(recoveredNumeric.status).toBe("recovered_text");
    expect(recoveredNumeric.doc.blocks.map((b) => b.spans[0]?.text)).toEqual(["First", "Second"]);
    expect(parseNoteDocumentWithRecovery(numericSpanText, "").status).toBe("invalid");

    const invalidBlockType = JSON.stringify({
      version: 1,
      blocks: [{ id: "b-1", type: "table", spans: [{ text: "Cell" }] }],
    });
    expect(parseNoteDocumentWithRecovery(invalidBlockType, "").status).toBe("invalid");
  });

  it("rejects unsupported future document versions even when plain-text fallback exists", () => {
    const futureDoc = JSON.stringify({
      version: 99,
      blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: "Future content" }] }],
    });
    const res = parseNoteDocumentWithRecovery(futureDoc, "First\nSecond");
    expect(res.status).toBe("invalid");
    expect(res.reason).toBe("unsupported_version");
  });

  it("recovers legacy ProseMirror/TipTap doc structures with nested formatting and checklists", () => {
    const legacy = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Morning focus checklist:",
              marks: [{ type: "bold" }, { type: "italic" }],
            },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Keep the desk clear", marks: [{ type: "underline" }] },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: true },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Done item", marks: [{ type: "strike" }] }],
                },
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
    expect(res.doc.blocks).toHaveLength(3);
    expect(res.doc.blocks[0]?.spans[0]).toEqual({
      text: "Morning focus checklist:",
      bold: true,
      italic: true,
      underline: undefined,
      strike: undefined,
    });
    expect(res.doc.blocks[1]?.type).toBe("bullet");
    expect(res.doc.blocks[1]?.spans[0]?.underline).toBe(true);
    expect(res.doc.blocks[2]).toMatchObject({
      type: "checklist",
      checked: true,
      spans: [{ text: "Done item", strike: true }],
    });

    const emptyLegacy = JSON.stringify({ type: "doc", content: [] });
    expect(parseNoteDocumentWithRecovery(emptyLegacy, "").status).toBe("recovered_legacy");

    const withBlockquoteAndCode = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First" }] },
        {
          type: "blockquote",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Second" }] }],
        },
        {
          type: "codeBlock",
          content: [{ type: "text", text: "const x = 1;\nconst y = 2;" }],
        },
      ],
    });
    const bqCodeRes = parseNoteDocumentWithRecovery(
      withBlockquoteAndCode,
      "First\nSecond\nconst x = 1;\nconst y = 2;",
    );
    expect(bqCodeRes.status).toBe("recovered_legacy");
    expect(bqCodeRes.doc.blocks.map((b) => b.spans[0]?.text)).toEqual([
      "First",
      "Second",
      "const x = 1;",
      "const y = 2;",
    ]);

    const mixedUnsupported = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First" }] },
        { type: "table", content: [{ type: "tableRow", content: [] }] },
      ],
    });
    const mixedWithFallback = parseNoteDocumentWithRecovery(mixedUnsupported, "First\nSecond");
    expect(mixedWithFallback.status).toBe("recovered_text");
    expect(mixedWithFallback.doc.blocks.map((b) => b.spans[0]?.text)).toEqual(["First", "Second"]);

    const mixedWithoutFallback = parseNoteDocumentWithRecovery(mixedUnsupported, "");
    expect(mixedWithoutFallback.status).toBe("invalid");
    expect(mixedWithoutFallback.reason).toBe("malformed_document");

    const unknownOnly = JSON.stringify({
      type: "doc",
      content: [{ type: "customWidget", attrs: { id: "x" } }],
    });
    expect(parseNoteDocumentWithRecovery(unknownOnly, "").status).toBe("invalid");
  });

  it("recovers from plain text when JSON is corrupted and flags unrecoverable JSON", () => {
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
    expect(invalid.reason).toBe("malformed_document");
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

describe("StickyNoteApp non-destructive recovery lifecycle", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockListen.mockReset().mockResolvedValue(() => {});
    mockOnCloseRequested.mockReset();
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    window.history.replaceState({}, "", "/?view=note&noteId=note-test-1");
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("opens and closes a plain-text recovered note without unintended writes", async () => {
    let closeHandler: ((ev: { preventDefault: () => void }) => Promise<void>) | null = null;
    mockOnCloseRequested.mockImplementation(
      async (cb: (ev: { preventDefault: () => void }) => Promise<void>) => {
        closeHandler = cb;
        return () => {};
      },
    );
    mockInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "get_note") {
        return {
          id: "note-test-1",
          windowLabel: "note-test-1",
          title: "Recovered Note",
          contentJson: JSON.stringify({
            version: 1,
            blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: 42 }] }],
          }),
          contentText: "First\nSecond",
          contentFormatVersion: 1,
          colorPreset: "sage",
          themeOverride: "light",
          fontSize: "medium",
          opacity: 1,
          alwaysOnTop: false,
          windowMode: "normal",
          clickThrough: false,
          posX: 100,
          posY: 100,
          logicalWidth: 300,
          logicalHeight: 280,
          visible: true,
          restoreOnStartup: true,
          archived: false,
          deletedAt: null,
          revision: 3,
          createdAt: 1,
          updatedAt: 1,
          backgroundConfig: null,
        };
      }
      if (cmd === "list_lists") return [];
      return null;
    });

    render(createElement(StickyNoteApp));

    await screen.findByText(/Recovered plain text from a malformed note/i);
    expect(screen.getByDisplayValue("First")).toBeTruthy();
    expect(screen.getByDisplayValue("Second")).toBeTruthy();

    await waitFor(() => expect(closeHandler).not.toBeNull());
    if (!closeHandler) throw new Error("closeHandler not registered");
    await (closeHandler as (ev: { preventDefault: () => void }) => Promise<void>)({
      preventDefault: () => {},
    });

    expect(mockInvoke).not.toHaveBeenCalledWith("save_note_content", expect.anything());
    expect(mockInvoke).toHaveBeenCalledWith("hide_note", { id: "note-test-1" });
  });

  it("pauses editing and preserves original data when version is unsupported", async () => {
    mockOnCloseRequested.mockResolvedValue(() => {});
    mockInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "get_note") {
        return {
          id: "note-test-1",
          windowLabel: "note-test-1",
          title: "Future Note",
          contentJson: JSON.stringify({
            version: 99,
            blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: "Future" }] }],
          }),
          contentText: "Future",
          contentFormatVersion: 99,
          colorPreset: "sage",
          themeOverride: "light",
          fontSize: "medium",
          opacity: 1,
          alwaysOnTop: false,
          windowMode: "normal",
          clickThrough: false,
          posX: 100,
          posY: 100,
          logicalWidth: 300,
          logicalHeight: 280,
          visible: true,
          restoreOnStartup: true,
          archived: false,
          deletedAt: null,
          revision: 4,
          createdAt: 1,
          updatedAt: 1,
          backgroundConfig: null,
        };
      }
      if (cmd === "list_lists") return [];
      return null;
    });

    render(createElement(StickyNoteApp));

    await screen.findByText(/unsupported newer document format/i);
    expect(mockInvoke).not.toHaveBeenCalledWith("save_note_content", expect.anything());
  });

  it("parses priority shortcuts in Convert to task without mutating the original note", async () => {
    const createdPayloads: unknown[] = [];
    mockOnCloseRequested.mockResolvedValue(() => {});
    mockInvoke.mockImplementation(async (cmd: string, args: Record<string, unknown>) => {
      if (cmd === "get_note") {
        return {
          id: "note-test-1",
          windowLabel: "note-test-1",
          title: "",
          contentJson: JSON.stringify({
            version: 1,
            blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: "Ship hotfix !1" }] }],
          }),
          contentText: "Ship hotfix !1",
          contentFormatVersion: 1,
          colorPreset: "sage",
          themeOverride: "light",
          fontSize: "medium",
          opacity: 1,
          alwaysOnTop: false,
          windowMode: "normal",
          clickThrough: false,
          posX: 100,
          posY: 100,
          logicalWidth: 300,
          logicalHeight: 280,
          visible: true,
          restoreOnStartup: true,
          archived: false,
          deletedAt: null,
          revision: 1,
          createdAt: 1,
          updatedAt: 1,
          backgroundConfig: null,
        };
      }
      if (cmd === "list_lists") {
        return [{ id: "default", name: "Inbox", position: 0, createdAt: 1, updatedAt: 1 }];
      }
      if (cmd === "create_task") {
        createdPayloads.push(args.input);
        return { id: "task-1", listId: "default", title: "Ship hotfix", priority: "high" };
      }
      return null;
    });

    const user = userEvent.setup();
    render(createElement(StickyNoteApp));

    const moreBtn = await screen.findByRole("button", { name: "More note actions" });
    await user.click(moreBtn);
    const convertItem = await screen.findByRole("menuitem", { name: "Convert to task" });
    await user.click(convertItem);

    await screen.findByText("High");
    const addBtn = await screen.findByRole("button", { name: "Add task" });
    await user.click(addBtn);

    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    expect(createdPayloads[0]).toMatchObject({
      listId: "default",
      title: "Ship hotfix",
      priority: "high",
    });
    expect(screen.getByDisplayValue("Ship hotfix !1")).toBeTruthy();
  });
});
