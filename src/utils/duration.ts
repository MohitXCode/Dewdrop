/**
 * Format milliseconds into a compact human-readable duration (e.g. "15m", "1h 30m", "2h").
 */
export function formatDurationCompact(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs < 60_000) {
    const secs = Math.round(safeMs / 1000);
    return secs > 0 ? `${secs}s` : "0m";
  }
  if (safeMs < 10 * 60_000) {
    const totalSecs = Math.round(safeMs / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const totalMinutes = Math.round(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/**
 * Format elapsed stopwatch milliseconds as MM:SS or HH:MM:SS.
 */
export function formatElapsedClock(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Parse a flexible human duration input ("15m", "1h", "1h 30m", "2h 15m", "90", "1.5h") into milliseconds.
 * Returns null when input is empty or invalid.
 */
export function parseDurationInput(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // Bare positive number defaults to minutes (e.g. "45" -> 45m).
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const mins = Number(trimmed);
    if (!Number.isFinite(mins) || mins <= 0 || mins > 99 * 60) return null;
    return Math.round(mins * 60_000);
  }

  let totalMs = 0;
  let matched = false;
  const regex = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs)/g;
  let lastIndex = 0;
  for (const m of trimmed.matchAll(regex)) {
    if (m.index !== undefined) {
      const gap = trimmed.slice(lastIndex, m.index).trim();
      if (gap.length > 0) return null;
      lastIndex = m.index + m[0].length;
    }
    const val = Number(m[1]);
    const unit = m[2] ?? "";
    if (!Number.isFinite(val) || val < 0) return null;
    if (unit.startsWith("h")) totalMs += val * 3_600_000;
    else if (unit.startsWith("m")) totalMs += val * 60_000;
    else totalMs += val * 1_000;
    matched = true;
  }
  if (!matched || trimmed.slice(lastIndex).trim().length > 0) return null;
  const rounded = Math.round(totalMs);
  if (rounded <= 0 || rounded > 99 * 3_600_000) return null;
  return rounded;
}
