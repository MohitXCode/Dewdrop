export interface ParsedHashtags {
  cleanTitle: string;
  strippedTitle: string;
  tags: string[];
}

const HEX_COLOR_RE = /^[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{5})?$/;
const PURE_DIGITS_RE = /^\d+$/;
const HASHTAG_TOKEN_RE = /(^|\s)(\\)?#([\p{L}\p{N}_-]{1,32})/gu;

/**
 * Extracts standalone `#tag` tokens while preserving URLs, `C#`, hex colors,
 * numeric issue references (`#123`), Markdown headings (`# Heading`), and
 * escaped literal hashtags (`\#work` -> `#work`).
 */
export function parseHashtags(raw: string): ParsedHashtags {
  if (!raw.includes("#")) {
    const normalized = raw.trim().replace(/\s+/g, " ");
    return { cleanTitle: normalized, strippedTitle: normalized, tags: [] };
  }

  const found: string[] = [];
  const seen = new Set<string>();

  const stripped = raw.replace(
    HASHTAG_TOKEN_RE,
    (full, prefix: string, escaped: string | undefined, token: string) => {
      // Escaped literal hashtag: keep as `#token` without extracting
      if (escaped) {
        return `${prefix}#${token}`;
      }
      // Skip pure numeric issue refs (#123) and 3/6/8-char hex colors (#fff, #467a6b)
      if (PURE_DIGITS_RE.test(token)) {
        return full;
      }
      if (
        HEX_COLOR_RE.test(token) &&
        (token.length === 3 || token.length === 6 || token.length === 8)
      ) {
        return full;
      }
      // Must contain at least one letter (avoids #--- or #1_2 noise)
      if (!/\p{L}/u.test(token)) {
        return full;
      }

      const norm = token.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        found.push(token);
      }
      return prefix;
    },
  );

  const strippedTitle = stripped.trim().replace(/\s+/g, " ");
  // Do not silently strip everything if the entire input was just hashtags
  return {
    cleanTitle: strippedTitle || raw.trim().replace(/\s+/g, " "),
    strippedTitle,
    tags: found,
  };
}

/**
 * Detects an active `#prefix` token immediately before the cursor for autocomplete.
 */
export function getActiveHashtagQuery(text: string, cursorPos: number): string | null {
  const beforeCursor = text.slice(0, cursorPos);
  const match = /(?:^|\s)#([\p{L}\p{N}_-]*)$/u.exec(beforeCursor);
  if (!match) return null;
  return match[1] ?? "";
}
