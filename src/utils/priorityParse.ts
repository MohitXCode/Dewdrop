import type { TaskPriority } from "@/types/task";

export interface PriorityParseResult {
  cleanTitle: string;
  strippedTitle: string;
  priority: TaskPriority | null;
  hasMatch: boolean;
}

export interface PriorityDisplayMeta {
  value: TaskPriority;
  label: string;
  shortLabel: string;
  colorVar: string;
}

export const PRIORITY_DISPLAY_META: Record<TaskPriority, PriorityDisplayMeta> = {
  high: { value: "high", label: "High", shortLabel: "High", colorVar: "var(--priority-high)" },
  medium: {
    value: "medium",
    label: "Medium",
    shortLabel: "Med",
    colorVar: "var(--priority-medium)",
  },
  low: { value: "low", label: "Low", shortLabel: "Low", colorVar: "var(--priority-low)" },
  none: { value: "none", label: "None", shortLabel: "None", colorVar: "var(--text-secondary)" },
};

const PRIORITY_ALIASES: Record<string, TaskPriority> = {
  high: "high",
  h: "high",
  "1": "high",
  medium: "medium",
  med: "medium",
  m: "medium",
  "2": "medium",
  low: "low",
  l: "low",
  "3": "low",
  none: "none",
  "0": "none",
};

const PRIORITY_TOKEN_RE = /(^|\s)(\\)?!([a-zA-Z0-9]+)(?=$|\s)/g;

/**
 * Normalizes horizontal whitespace while preserving intentional newlines.
 */
function normalizeWhitespace(input: string): string {
  return input
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n")
    .trim();
}

/**
 * Extracts standalone priority shortcuts (`!high`, `!h`, `!1`, `!medium`, `!med`, `!m`, `!2`,
 * `!low`, `!l`, `!3`, `!none`, `!0`) with last-valid-token-wins precedence.
 * Escaped tokens (`\!high`) are unescaped to `!high` without assigning priority.
 */
export function parsePriorityShortcut(raw: string): PriorityParseResult {
  if (!raw.includes("!")) {
    const normalized = normalizeWhitespace(raw);
    return {
      cleanTitle: normalized,
      strippedTitle: normalized,
      priority: null,
      hasMatch: false,
    };
  }

  let priority: TaskPriority | null = null;
  let hasMatch = false;

  const replaced = raw.replace(
    PRIORITY_TOKEN_RE,
    (full, prefix: string, escaped: string | undefined, token: string) => {
      const mapped = PRIORITY_ALIASES[token.toLowerCase()];
      if (!mapped) {
        return full;
      }
      if (escaped) {
        return `${prefix}!${token}`;
      }
      priority = mapped;
      hasMatch = true;
      return prefix;
    },
  );

  const strippedTitle = normalizeWhitespace(replaced);
  const unescapedFallback = normalizeWhitespace(
    raw.replace(
      PRIORITY_TOKEN_RE,
      (full, prefix: string, escaped: string | undefined, token: string) =>
        escaped && PRIORITY_ALIASES[token.toLowerCase()] ? `${prefix}!${token}` : full,
    ),
  );

  return {
    cleanTitle: strippedTitle.length > 0 ? strippedTitle : unescapedFallback,
    strippedTitle,
    priority,
    hasMatch,
  };
}
