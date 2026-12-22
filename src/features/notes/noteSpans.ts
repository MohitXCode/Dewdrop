import type { NoteSpan } from "@/types/note";

export type SpanStyleKey = "bold" | "italic" | "underline" | "strike";

function sameStyle(a: NoteSpan, b: NoteSpan): boolean {
  return (
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.italic) === Boolean(b.italic) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    Boolean(a.strike) === Boolean(b.strike)
  );
}

/** Merges adjacent identically styled spans and removes empty spans unless the block would be empty. */
export function normalizeSpans(spans: NoteSpan[]): NoteSpan[] {
  const out: NoteSpan[] = [];
  for (const s of spans) {
    if (!s.text) continue;
    const clean: NoteSpan = {
      text: s.text,
      ...(s.bold ? { bold: true } : {}),
      ...(s.italic ? { italic: true } : {}),
      ...(s.underline ? { underline: true } : {}),
      ...(s.strike ? { strike: true } : {}),
    };
    const prev = out[out.length - 1];
    if (prev && sameStyle(prev, clean)) {
      prev.text += clean.text;
    } else {
      out.push(clean);
    }
  }
  return out.length > 0 ? out : [{ text: "" }];
}

export function spansToText(spans: NoteSpan[]): string {
  return spans.map((s) => s.text).join("");
}

/**
 * Applies or toggles a formatting flag strictly on [start, end) while preserving all surrounding spans.
 */
export function applyFormatToRange(
  spans: NoteSpan[],
  start: number,
  end: number,
  key: SpanStyleKey,
): NoteSpan[] {
  const fullText = spansToText(spans);
  const clampedStart = Math.max(0, Math.min(start, fullText.length));
  const clampedEnd = Math.max(clampedStart, Math.min(end, fullText.length));
  if (clampedStart === clampedEnd) {
    return spans;
  }

  // First check whether every character inside [clampedStart, clampedEnd) already has the flag.
  let offset = 0;
  let allSet = true;
  for (const span of spans) {
    const spanEnd = offset + span.text.length;
    const ovStart = Math.max(offset, clampedStart);
    const ovEnd = Math.min(spanEnd, clampedEnd);
    if (ovStart < ovEnd && !span[key]) {
      allSet = false;
      break;
    }
    offset = spanEnd;
  }
  const nextVal = allSet ? undefined : true;

  const result: NoteSpan[] = [];
  offset = 0;
  for (const span of spans) {
    const spanEnd = offset + span.text.length;
    if (spanEnd <= clampedStart || offset >= clampedEnd) {
      result.push({ ...span });
    } else {
      const localStart = Math.max(0, clampedStart - offset);
      const localEnd = Math.min(span.text.length, clampedEnd - offset);
      if (localStart > 0) {
        result.push({ ...span, text: span.text.slice(0, localStart) });
      }
      if (localEnd > localStart) {
        const mid: NoteSpan = {
          ...span,
          text: span.text.slice(localStart, localEnd),
          [key]: nextVal,
        };
        result.push(mid);
      }
      if (localEnd < span.text.length) {
        result.push({ ...span, text: span.text.slice(localEnd) });
      }
    }
    offset = spanEnd;
  }
  return normalizeSpans(result);
}

/**
 * Updates block spans after a plain-text edit using common prefix/suffix diffing,
 * preserving formatting on every unaffected character.
 */
export function spliceSpansText(spans: NoteSpan[], nextText: string): NoteSpan[] {
  const prevText = spansToText(spans);
  if (prevText === nextText) return spans;

  let prefix = 0;
  const minLen = Math.min(prevText.length, nextText.length);
  while (prefix < minLen && prevText[prefix] === nextText[prefix]) {
    prefix += 1;
  }

  let prevSuffix = prevText.length;
  let nextSuffix = nextText.length;
  while (
    prevSuffix > prefix &&
    nextSuffix > prefix &&
    prevText[prevSuffix - 1] === nextText[nextSuffix - 1]
  ) {
    prevSuffix -= 1;
    nextSuffix -= 1;
  }

  const inserted = nextText.slice(prefix, nextSuffix);
  const out: NoteSpan[] = [];
  let offset = 0;
  let insertedDone = false;

  for (const span of spans) {
    const spanEnd = offset + span.text.length;
    if (spanEnd <= prefix) {
      out.push({ ...span });
    } else if (offset >= prevSuffix) {
      if (!insertedDone && inserted) {
        const inherit = out[out.length - 1] ?? span;
        out.push({ ...inherit, text: inserted });
        insertedDone = true;
      }
      out.push({ ...span });
    } else {
      const keepLeft = Math.max(0, prefix - offset);
      const keepRight = Math.max(0, spanEnd - prevSuffix);
      if (keepLeft > 0) {
        out.push({ ...span, text: span.text.slice(0, keepLeft) });
      }
      if (!insertedDone && inserted) {
        out.push({ ...span, text: inserted });
        insertedDone = true;
      }
      if (keepRight > 0) {
        out.push({ ...span, text: span.text.slice(span.text.length - keepRight) });
      }
    }
    offset = spanEnd;
  }

  if (!insertedDone && inserted) {
    const last = out[out.length - 1];
    out.push({ ...(last ?? {}), text: inserted });
  }

  return normalizeSpans(out);
}
