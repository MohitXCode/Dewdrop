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

export interface ParsedNoteDocumentResult {
  doc: NoteDocument;
  status: NoteParseStatus;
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
    if (n && typeof n.text === "string") {
      const marks = Array.isArray(n.marks) ? n.marks.map((m) => m.type) : [];
      spans.push({
        text: n.text,
        bold: marks.includes("bold") || undefined,
        italic: marks.includes("italic") || undefined,
        underline: marks.includes("underline") || undefined,
        strike: marks.includes("strike") || undefined,
      });
    } else if (n && Array.isArray(n.content)) {
      spans.push(...extractLegacySpans(n.content));
    }
  }
  return spans.length > 0 ? spans : [{ text: "" }];
}

function recoverLegacyProseMirrorDoc(parsed: LegacyDocNode): NoteDocument | null {
  if (parsed.type !== "doc" || !Array.isArray(parsed.content)) return null;
  const blocks: NoteBlock[] = [];
  const pushBlock = (type: NoteBlock["type"], spans: NoteSpan[], checked?: boolean) => {
    blocks.push({
      id: `b-${blocks.length + 1}`,
      type,
      ...(type === "checklist" ? { checked: Boolean(checked) } : {}),
      spans,
    });
  };
  for (const node of parsed.content) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "paragraph" || node.type === "heading") {
      pushBlock("paragraph", extractLegacySpans(node.content));
    } else if (node.type === "bulletList" && Array.isArray(node.content)) {
      for (const li of node.content) {
        pushBlock("bullet", extractLegacySpans(li?.content));
      }
    } else if (node.type === "orderedList" && Array.isArray(node.content)) {
      for (const li of node.content) {
        pushBlock("numbered", extractLegacySpans(li?.content));
      }
    } else if (
      (node.type === "taskList" || node.type === "checkList") &&
      Array.isArray(node.content)
    ) {
      for (const li of node.content) {
        pushBlock("checklist", extractLegacySpans(li?.content), Boolean(li?.attrs?.checked));
      }
    }
  }
  return blocks.length > 0 ? { version: 1, blocks } : null;
}

export function parseNoteDocumentWithRecovery(
  raw: string,
  fallbackPlainText = "",
): ParsedNoteDocumentResult {
  try {
    const parsed = JSON.parse(raw) as Partial<NoteDocument> & LegacyDocNode;
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray(parsed.blocks) &&
      parsed.blocks.length > 0
    ) {
      const blocks: NoteBlock[] = parsed.blocks
        .filter((b): b is NoteBlock =>
          Boolean(b && typeof b === "object" && Array.isArray(b.spans)),
        )
        .map((b, i) => ({
          id: typeof b.id === "string" && b.id ? b.id : `b-${i + 1}`,
          type:
            b.type === "bullet" || b.type === "numbered" || b.type === "checklist"
              ? b.type
              : "paragraph",
          checked: b.type === "checklist" ? Boolean(b.checked) : undefined,
          spans:
            b.spans.length > 0
              ? b.spans.map((s) => ({
                  text: typeof s.text === "string" ? s.text : "",
                  bold: s.bold || undefined,
                  italic: s.italic || undefined,
                  underline: s.underline || undefined,
                  strike: s.strike || undefined,
                }))
              : [{ text: "" }],
        }));
      if (blocks.length > 0) {
        return { doc: { version: 1, blocks }, status: "ok" };
      }
    }
    if (parsed && typeof parsed === "object") {
      const legacy = recoverLegacyProseMirrorDoc(parsed);
      if (legacy) {
        return { doc: legacy, status: "recovered_legacy" };
      }
    }
  } catch {
    // Fall through to plain-text recovery.
  }

  const textDoc = recoverFromPlainText(fallbackPlainText);
  if (textDoc) {
    return { doc: textDoc, status: "recovered_text" };
  }

  const isEmptyRaw = !raw || raw.trim() === "" || raw.trim() === "{}";
  return {
    doc: createEmptyNoteDocument(),
    status: isEmptyRaw ? "ok" : "invalid",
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
