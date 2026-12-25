import type { NoteBlock, NoteColorPreset, NoteDocument, NoteSpan } from "@/types/note";

export interface NotePalette {
  id: NoteColorPreset;
  label: string;
  swatch: string;
  bg: string;
  fg: string;
  muted: string;
  border: string;
  accent: string;
  hover: string;
}

export const NOTE_PRESETS: Record<NoteColorPreset, { light: NotePalette; dark: NotePalette }> = {
  sage: {
    light: {
      id: "sage",
      label: "Sage",
      swatch: "#DCE8E2",
      bg: "#EDF3F0",
      fg: "#1D2B26",
      muted: "#4F655D",
      border: "rgba(41, 71, 63, 0.16)",
      accent: "#3C6E60",
      hover: "rgba(41, 71, 63, 0.08)",
    },
    dark: {
      id: "sage",
      label: "Sage",
      swatch: "#263631",
      bg: "#21302B",
      fg: "#E7F0EC",
      muted: "#9CB4AB",
      border: "rgba(166, 204, 190, 0.18)",
      accent: "#7DB4A3",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  yellow: {
    light: {
      id: "yellow",
      label: "Butter Yellow",
      swatch: "#FBF1C4",
      bg: "#FDF6D8",
      fg: "#2D2712",
      muted: "#6B6039",
      border: "rgba(110, 92, 24, 0.18)",
      accent: "#8A6D15",
      hover: "rgba(110, 92, 24, 0.09)",
    },
    dark: {
      id: "yellow",
      label: "Butter Yellow",
      swatch: "#3E371E",
      bg: "#332E19",
      fg: "#F7F0D4",
      muted: "#C4B788",
      border: "rgba(235, 212, 128, 0.2)",
      accent: "#DFBF5A",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  peach: {
    light: {
      id: "peach",
      label: "Peach",
      swatch: "#FBE2D0",
      bg: "#FDF0E6",
      fg: "#312017",
      muted: "#6E4F3E",
      border: "rgba(128, 72, 42, 0.16)",
      accent: "#A45934",
      hover: "rgba(128, 72, 42, 0.08)",
    },
    dark: {
      id: "peach",
      label: "Peach",
      swatch: "#412C22",
      bg: "#35241C",
      fg: "#F6E5DA",
      muted: "#C7A694",
      border: "rgba(235, 178, 148, 0.18)",
      accent: "#E39B73",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  blush: {
    light: {
      id: "blush",
      label: "Blush Pink",
      swatch: "#F7DCE4",
      bg: "#FBEDF1",
      fg: "#311C24",
      muted: "#6E4957",
      border: "rgba(124, 58, 82, 0.16)",
      accent: "#9E4666",
      hover: "rgba(124, 58, 82, 0.08)",
    },
    dark: {
      id: "blush",
      label: "Blush Pink",
      swatch: "#3D2630",
      bg: "#332028",
      fg: "#F5E2E8",
      muted: "#C49EAB",
      border: "rgba(229, 166, 189, 0.18)",
      accent: "#DF8FAB",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  lavender: {
    light: {
      id: "lavender",
      label: "Lavender",
      swatch: "#E7DEF6",
      bg: "#F2EEFA",
      fg: "#251E35",
      muted: "#5C5175",
      border: "rgba(86, 62, 134, 0.16)",
      accent: "#6B4DA8",
      hover: "rgba(86, 62, 134, 0.08)",
    },
    dark: {
      id: "lavender",
      label: "Lavender",
      swatch: "#2F2840",
      bg: "#262034",
      fg: "#ECE6F6",
      muted: "#B1A3CE",
      border: "rgba(191, 173, 232, 0.2)",
      accent: "#AE95E6",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  sky: {
    light: {
      id: "sky",
      label: "Sky Blue",
      swatch: "#D8EBF7",
      bg: "#EAF4FB",
      fg: "#172733",
      muted: "#486375",
      border: "rgba(42, 92, 128, 0.16)",
      accent: "#2D6D99",
      hover: "rgba(42, 92, 128, 0.08)",
    },
    dark: {
      id: "sky",
      label: "Sky Blue",
      swatch: "#203342",
      bg: "#1A2A36",
      fg: "#E2EFF8",
      muted: "#95B3C7",
      border: "rgba(155, 204, 235, 0.18)",
      accent: "#71B3DF",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  mint: {
    light: {
      id: "mint",
      label: "Mint",
      swatch: "#D7F0E9",
      bg: "#E9F7F3",
      fg: "#172D28",
      muted: "#466960",
      border: "rgba(38, 108, 92, 0.16)",
      accent: "#2B7A68",
      hover: "rgba(38, 108, 92, 0.08)",
    },
    dark: {
      id: "mint",
      label: "Mint",
      swatch: "#1F3932",
      bg: "#192F29",
      fg: "#E1F4EE",
      muted: "#93BDB1",
      border: "rgba(150, 224, 205, 0.18)",
      accent: "#6BC2AC",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  warm_gray: {
    light: {
      id: "warm_gray",
      label: "Warm Gray",
      swatch: "#E7E4DF",
      bg: "#F3F1EE",
      fg: "#262421",
      muted: "#625E58",
      border: "rgba(74, 70, 62, 0.16)",
      accent: "#5D574F",
      hover: "rgba(74, 70, 62, 0.08)",
    },
    dark: {
      id: "warm_gray",
      label: "Warm Gray",
      swatch: "#32302C",
      bg: "#292724",
      fg: "#EDEAE5",
      muted: "#ABA69E",
      border: "rgba(205, 198, 188, 0.18)",
      accent: "#BFB8AE",
      hover: "rgba(255, 255, 255, 0.08)",
    },
  },
  charcoal: {
    light: {
      id: "charcoal",
      label: "Charcoal",
      swatch: "#2B2F36",
      bg: "#252930",
      fg: "#EDF0F4",
      muted: "#A3ACB8",
      border: "rgba(255, 255, 255, 0.14)",
      accent: "#7EB2A2",
      hover: "rgba(255, 255, 255, 0.1)",
    },
    dark: {
      id: "charcoal",
      label: "Charcoal",
      swatch: "#1D2026",
      bg: "#191C21",
      fg: "#EDF0F4",
      muted: "#9AA4B2",
      border: "rgba(255, 255, 255, 0.12)",
      accent: "#7EB2A2",
      hover: "rgba(255, 255, 255, 0.09)",
    },
  },
  inherit: {
    light: {
      id: "inherit",
      label: "App default",
      swatch: "#ECEEF0",
      bg: "var(--surface-base)",
      fg: "var(--text-primary)",
      muted: "var(--text-muted)",
      border: "var(--border-subtle)",
      accent: "var(--accent-primary)",
      hover: "var(--surface-hover)",
    },
    dark: {
      id: "inherit",
      label: "App default",
      swatch: "#22252B",
      bg: "var(--surface-base)",
      fg: "var(--text-primary)",
      muted: "var(--text-muted)",
      border: "var(--border-subtle)",
      accent: "var(--accent-primary)",
      hover: "var(--surface-hover)",
    },
  },
};

export const NOTE_COLOR_LIST: NoteColorPreset[] = [
  "sage",
  "yellow",
  "peach",
  "blush",
  "lavender",
  "sky",
  "mint",
  "warm_gray",
  "charcoal",
  "inherit",
];

export function resolveNotePalette(
  preset: NoteColorPreset,
  themeOverride: "light" | "dark" | "system" | null,
): NotePalette {
  let mode: "light" | "dark" = "light";
  if (themeOverride === "dark") {
    mode = "dark";
  } else if (themeOverride === "light") {
    mode = "light";
  } else if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  const entry = NOTE_PRESETS[preset] ?? NOTE_PRESETS.sage;
  return entry[mode];
}

export function createEmptyNoteDocument(): NoteDocument {
  return {
    version: 1,
    blocks: [{ id: "b-1", type: "paragraph", spans: [{ text: "" }] }],
  };
}

export type NoteParseStatus = "ok" | "recovered_legacy" | "recovered_text" | "invalid";
export type NoteParseFailureReason = "unsupported_version" | "malformed_document";

export interface ParsedNoteDocumentResult {
  doc: NoteDocument;
  status: NoteParseStatus;
  reason?: NoteParseFailureReason;
}

const VALID_BLOCK_TYPES = new Set<NoteBlock["type"]>([
  "paragraph",
  "bullet",
  "numbered",
  "checklist",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isValidOptionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean";
}

function validateAndNormalizeSpan(rawSpan: unknown): NoteSpan | null {
  if (!isPlainObject(rawSpan)) return null;
  if (typeof rawSpan.text !== "string") return null;
  if (
    !isValidOptionalBoolean(rawSpan.bold) ||
    !isValidOptionalBoolean(rawSpan.italic) ||
    !isValidOptionalBoolean(rawSpan.underline) ||
    !isValidOptionalBoolean(rawSpan.strike)
  ) {
    return null;
  }
  return {
    text: rawSpan.text,
    bold: rawSpan.bold || undefined,
    italic: rawSpan.italic || undefined,
    underline: rawSpan.underline || undefined,
    strike: rawSpan.strike || undefined,
  };
}

function validateAndNormalizeV1Block(rawBlock: unknown, index: number): NoteBlock | null {
  if (!isPlainObject(rawBlock)) return null;
  if (rawBlock.id !== undefined && typeof rawBlock.id !== "string") return null;
  if (
    typeof rawBlock.type !== "string" ||
    !VALID_BLOCK_TYPES.has(rawBlock.type as NoteBlock["type"])
  ) {
    return null;
  }
  const blockType = rawBlock.type as NoteBlock["type"];
  if (blockType === "checklist" && !isValidOptionalBoolean(rawBlock.checked)) {
    return null;
  }
  if (!Array.isArray(rawBlock.spans)) {
    return null;
  }
  const spans: NoteSpan[] = [];
  for (const rawSpan of rawBlock.spans) {
    const normalized = validateAndNormalizeSpan(rawSpan);
    if (!normalized) return null;
    spans.push(normalized);
  }
  return {
    id: typeof rawBlock.id === "string" && rawBlock.id ? rawBlock.id : `b-${index + 1}`,
    type: blockType,
    ...(blockType === "checklist" ? { checked: Boolean(rawBlock.checked) } : {}),
    spans: spans.length > 0 ? spans : [{ text: "" }],
  };
}

function recoverFromPlainText(text: string): NoteDocument | null {
  const trimmed = text.replace(/\r\n/g, "\n");
  if (!trimmed.trim()) return null;
  const lines = trimmed.split("\n");
  const blocks: NoteBlock[] = lines.map((line, i) => {
    const id = `b-${i + 1}`;
    if (line.startsWith("[x] ") || line.startsWith("[X] ")) {
      return { id, type: "checklist", checked: true, spans: [{ text: line.slice(4) }] };
    }
    if (line.startsWith("[ ] ")) {
      return { id, type: "checklist", checked: false, spans: [{ text: line.slice(4) }] };
    }
    if (line.startsWith("• ") || line.startsWith("- ")) {
      return { id, type: "bullet", spans: [{ text: line.slice(2) }] };
    }
    return { id, type: "paragraph", spans: [{ text: line }] };
  });
  return { version: 1, blocks };
}

interface LegacyDocNode {
  type?: unknown;
  text?: unknown;
  attrs?: { checked?: unknown };
  marks?: Array<{ type?: unknown }>;
  content?: LegacyDocNode[];
}

function extractLegacySpans(nodes: LegacyDocNode[] | undefined): NoteSpan[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return [{ text: "" }];
  const spans: NoteSpan[] = [];
  for (const n of nodes) {
    if (!n || typeof n !== "object") continue;
    if (typeof n.text === "string") {
      const marks = Array.isArray(n.marks) ? n.marks.map((m) => m.type) : [];
      spans.push({
        text: n.text,
        bold: marks.includes("bold") || undefined,
        italic: marks.includes("italic") || undefined,
        underline: marks.includes("underline") || undefined,
        strike: marks.includes("strike") || undefined,
      });
    } else if (n.type === "hardBreak") {
      spans.push({ text: "\n" });
    } else if (Array.isArray(n.content)) {
      spans.push(...extractLegacySpans(n.content));
    }
  }
  return spans.length > 0 ? spans : [{ text: "" }];
}

function recoverLegacyProseMirrorDoc(
  parsed: LegacyDocNode,
): { doc: NoteDocument; complete: boolean } | null {
  if (parsed.type !== "doc" || !Array.isArray(parsed.content)) return null;
  const blocks: NoteBlock[] = [];
  let complete = true;

  const pushBlock = (type: NoteBlock["type"], spans: NoteSpan[], checked?: boolean) => {
    blocks.push({
      id: `b-${blocks.length + 1}`,
      type,
      ...(type === "checklist" ? { checked: Boolean(checked) } : {}),
      spans,
    });
  };

  const visitNodes = (nodes: LegacyDocNode[]) => {
    for (const node of nodes) {
      if (!node || typeof node !== "object") {
        complete = false;
        continue;
      }
      if (node.type === "paragraph" || node.type === "heading") {
        pushBlock("paragraph", extractLegacySpans(node.content));
      } else if (node.type === "blockquote" && Array.isArray(node.content)) {
        if (node.content.length === 0) {
          pushBlock("paragraph", [{ text: "" }]);
        } else {
          visitNodes(node.content);
        }
      } else if (node.type === "codeBlock") {
        const spans = extractLegacySpans(node.content);
        const rawText = spans.map((s) => s.text).join("");
        const lines = rawText.split("\n");
        for (const line of lines) {
          pushBlock("paragraph", [{ text: line }]);
        }
      } else if (node.type === "bulletList" && Array.isArray(node.content)) {
        for (const li of node.content) {
          if (!li || typeof li !== "object") {
            complete = false;
            continue;
          }
          pushBlock("bullet", extractLegacySpans(li.content));
        }
      } else if (node.type === "orderedList" && Array.isArray(node.content)) {
        for (const li of node.content) {
          if (!li || typeof li !== "object") {
            complete = false;
            continue;
          }
          pushBlock("numbered", extractLegacySpans(li.content));
        }
      } else if (
        (node.type === "taskList" || node.type === "checkList") &&
        Array.isArray(node.content)
      ) {
        for (const li of node.content) {
          if (!li || typeof li !== "object") {
            complete = false;
            continue;
          }
          pushBlock("checklist", extractLegacySpans(li.content), Boolean(li.attrs?.checked));
        }
      } else {
        complete = false;
      }
    }
  };

  visitNodes(parsed.content);
  return blocks.length > 0 ? { doc: { version: 1, blocks }, complete } : null;
}

export function parseNoteDocumentWithRecovery(
  raw: string,
  fallbackPlainText = "",
): ParsedNoteDocumentResult {
  const trimmedRaw = typeof raw === "string" ? raw.trim() : "";
  if (trimmedRaw === "" || trimmedRaw === "{}") {
    const textDoc = recoverFromPlainText(fallbackPlainText);
    if (textDoc) {
      return { doc: textDoc, status: "recovered_text" };
    }
    return { doc: createEmptyNoteDocument(), status: "ok" };
  }

  let unsupportedVersion = false;
  try {
    const parsed: unknown = JSON.parse(trimmedRaw);
    if (isPlainObject(parsed)) {
      if ("version" in parsed && parsed.version !== undefined) {
        if (parsed.version !== 1) {
          unsupportedVersion = true;
        } else if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
          const blocks: NoteBlock[] = [];
          let allBlocksValid = true;
          for (let i = 0; i < parsed.blocks.length; i += 1) {
            const normalized = validateAndNormalizeV1Block(parsed.blocks[i], i);
            if (!normalized) {
              allBlocksValid = false;
              break;
            }
            blocks.push(normalized);
          }
          if (allBlocksValid && blocks.length > 0) {
            return { doc: { version: 1, blocks }, status: "ok" };
          }
        }
      } else {
        const legacyNode = parsed as LegacyDocNode;
        if (legacyNode.type === "doc" && Array.isArray(legacyNode.content)) {
          if (legacyNode.content.length === 0 && !fallbackPlainText.trim()) {
            return { doc: createEmptyNoteDocument(), status: "recovered_legacy" };
          }
          const legacy = recoverLegacyProseMirrorDoc(legacyNode);
          if (legacy && legacy.complete) {
            return { doc: legacy.doc, status: "recovered_legacy" };
          }
        }
      }
    }
  } catch {
    // Fall through to plain-text recovery.
  }

  if (unsupportedVersion) {
    return {
      doc: createEmptyNoteDocument(),
      status: "invalid",
      reason: "unsupported_version",
    };
  }

  const textDoc = recoverFromPlainText(fallbackPlainText);
  if (textDoc) {
    return { doc: textDoc, status: "recovered_text" };
  }

  return {
    doc: createEmptyNoteDocument(),
    status: "invalid",
    reason: "malformed_document",
  };
}

export function parseNoteDocument(raw: string, fallbackPlainText = ""): NoteDocument {
  return parseNoteDocumentWithRecovery(raw, fallbackPlainText).doc;
}

export function extractNotePlainText(doc: NoteDocument): string {
  return doc.blocks
    .map((b) => {
      const line = b.spans.map((s) => s.text).join("");
      if (b.type === "checklist") return `${b.checked ? "[x]" : "[ ]"} ${line}`;
      if (b.type === "bullet") return `• ${line}`;
      return line;
    })
    .join("\n")
    .trim();
}
