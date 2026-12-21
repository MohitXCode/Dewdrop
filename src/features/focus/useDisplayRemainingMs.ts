import { useEffect, useState } from "react";
import { useAppStore } from "@/stores/useAppStore";

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function computeDisplayRemainingMs(
  status: string,
  remainingMs: number,
  receivedAtMs: number,
  nowMs: number,
): number {
  if (status !== "running" || receivedAtMs <= 0) {
    return remainingMs;
  }
  const elapsed = Math.max(0, nowMs - receivedAtMs);
  return Math.max(0, remainingMs - elapsed);
}

export function useDisplayRemainingMs(): number {
  const focusState = useAppStore((s) => s.focusState);
  const focusStateReceivedAt = useAppStore((s) => s.focusStateReceivedAt);
  const [nowMs, setNowMs] = useState<number>(() => monotonicNow());

  useEffect(() => {
    if (focusState.status !== "running") return;
    const id = window.setInterval(() => {
      setNowMs(monotonicNow());
    }, 500);
    return () => {
      window.clearInterval(id);
    };
  }, [focusState.status]);

  return computeDisplayRemainingMs(
    focusState.status,
    focusState.remainingMs,
    focusStateReceivedAt,
    nowMs,
  );
}
