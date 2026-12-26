import { useAppStore } from "@/stores/useAppStore";
import { useSecondTicker } from "@/utils/useSecondTicker";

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
  const nowMs = useSecondTicker(focusState.status === "running");

  return computeDisplayRemainingMs(
    focusState.status,
    focusState.remainingMs,
    focusStateReceivedAt,
    nowMs,
  );
}
