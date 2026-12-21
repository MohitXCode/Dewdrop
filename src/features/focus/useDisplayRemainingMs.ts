import { useEffect, useState } from "react";
import { useAppStore } from "@/stores/useAppStore";

export function useDisplayRemainingMs(): number {
  const focusState = useAppStore((s) => s.focusState);
  const [elapsedSinceSnapshot, setElapsedSinceSnapshot] = useState(0);

  useEffect(() => {
    if (focusState.status !== "running") return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedSinceSnapshot(Math.max(0, Date.now() - startedAt));
    }, 500);
    return () => {
      window.clearInterval(id);
      setElapsedSinceSnapshot(0);
    };
  }, [
    focusState.activeSessionId,
    focusState.status,
    focusState.remainingMs,
    focusState.serverTimeMs,
  ]);

  if (focusState.status !== "running") {
    return focusState.remainingMs;
  }
  return Math.max(0, focusState.remainingMs - elapsedSinceSnapshot);
}
