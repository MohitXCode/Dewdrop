import { useEffect, useState } from "react";

export function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Emits a monotonic timestamp once per second while `active` is true and the
 * document is visible, pausing interval wakeups while hidden and resyncing
 * immediately on `visibilitychange`.
 */
export function useSecondTicker(active: boolean): number {
  const [nowMs, setNowMs] = useState<number>(() => monotonicNow());

  useEffect(() => {
    if (!active) return;

    let intervalId: number | null = null;

    const start = () => {
      if (intervalId !== null || document.hidden) return;
      intervalId = window.setInterval(() => {
        setNowMs(monotonicNow());
      }, 1000);
    };

    const stop = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        setNowMs(monotonicNow());
        start();
      }
    };

    start();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [active]);

  return nowMs;
}
