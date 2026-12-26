import { useEffect, useState } from "react";

export function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

const listeners = new Set<(nowMs: number) => void>();
let sharedIntervalId: number | null = null;
let visibilityBound = false;

function startSharedInterval() {
  if (sharedIntervalId !== null || listeners.size === 0) return;
  if (typeof document !== "undefined" && document.hidden) return;
  sharedIntervalId = window.setInterval(() => {
    const now = monotonicNow();
    for (const listener of listeners) {
      listener(now);
    }
  }, 1000);
}

function stopSharedInterval() {
  if (sharedIntervalId !== null) {
    window.clearInterval(sharedIntervalId);
    sharedIntervalId = null;
  }
}

function handleSharedVisibility() {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    stopSharedInterval();
  } else {
    const now = monotonicNow();
    for (const listener of listeners) {
      listener(now);
    }
    startSharedInterval();
  }
}

/**
 * Subscribes to a shared monotonic 1-second ticker while `active` is true and the
 * document is visible, pausing interval wakeups while hidden and resyncing
 * immediately on `visibilitychange`. Cleans up the shared interval when the last
 * active subscriber unmounts.
 */
export function useSecondTicker(active: boolean): number {
  const [nowMs, setNowMs] = useState<number>(() => monotonicNow());

  useEffect(() => {
    if (!active) return;

    const listener = (now: number) => setNowMs(now);
    listeners.add(listener);
    if (!visibilityBound && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleSharedVisibility);
      visibilityBound = true;
    }
    startSharedInterval();

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stopSharedInterval();
        if (visibilityBound && typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", handleSharedVisibility);
          visibilityBound = false;
        }
      }
    };
  }, [active]);

  return nowMs;
}
