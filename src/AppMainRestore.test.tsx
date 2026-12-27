import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type * as dewdropServiceModule from "@/services/dewdropService";
import { appStore } from "@/stores/useAppStore";

const listeners = new Map<string, (event: { payload: unknown }) => void>();

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((name: string, cb: (event: { payload: unknown }) => void) => {
    listeners.set(name, cb);
    return Promise.resolve(() => {
      listeners.delete(name);
    });
  }),
}));

const { getFocusStateMock, getStopwatchStateMock } = vi.hoisted(() => ({
  getFocusStateMock: vi.fn().mockResolvedValue({
    status: "idle",
    sessionType: "focus",
    remainingMs: 1500000,
    totalMs: 1500000,
    cycleCount: 0,
    activeTaskId: null,
    activeTaskTitle: null,
    updatedAt: 0,
  }),
  getStopwatchStateMock: vi.fn().mockResolvedValue({
    status: "idle",
    taskId: null,
    taskTitle: null,
    elapsedMs: 0,
    startedAt: null,
    updatedAt: 0,
  }),
}));

vi.mock("@/services/dewdropService", async (importOriginal) => {
  const actual = await importOriginal<typeof dewdropServiceModule>();
  return {
    ...actual,
    isTauriRuntime: () => true,
    getDewdropAdapter: () => ({
      ...actual.getDewdropAdapter(),
      getFocusState: getFocusStateMock,
      getStopwatchState: getStopwatchStateMock,
    }),
  };
});

describe("App main-restored reconciliation", () => {
  const refreshSpy = vi.fn().mockResolvedValue(undefined);
  const refreshWidgetSpy = vi.fn().mockResolvedValue(undefined);
  const initSpy = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    listeners.clear();
    refreshSpy.mockClear();
    refreshWidgetSpy.mockClear();
    initSpy.mockClear();
    getFocusStateMock.mockClear();
    getStopwatchStateMock.mockClear();
    appStore.setState({
      initialize: initSpy,
      refreshFromExternalEvent: refreshSpy,
      refreshActiveWidget: refreshWidgetSpy,
    });
  });

  afterEach(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });

  it("reconciles tasks, widget, focus, and stopwatch when restored from suspension", async () => {
    render(<App />);
    await waitFor(() => expect(listeners.has("dewdrop://main-restored")).toBe(true));

    listeners.get("dewdrop://main-restored")?.({ payload: { wasSuspended: true } });

    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith("tasks+lists+tags+preferences+time");
      expect(refreshWidgetSpy).toHaveBeenCalledTimes(1);
      expect(getFocusStateMock).toHaveBeenCalledTimes(1);
      expect(getStopwatchStateMock).toHaveBeenCalledTimes(1);
    });
  });

  it("performs complete reconciliation after suspension even when partial pendingScopes were queued", async () => {
    render(<App />);
    await waitFor(() => expect(listeners.has("dewdrop://data-changed")).toBe(true));

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    listeners.get("dewdrop://data-changed")?.({ payload: { scope: "preferences" } });
    expect(refreshSpy).not.toHaveBeenCalled();

    // Even if document.hidden has not flipped yet when main-restored arrives, full sync must run once.
    listeners.get("dewdrop://main-restored")?.({ payload: { wasSuspended: true } });

    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith("tasks+lists+tags+preferences+time");
      expect(refreshWidgetSpy).toHaveBeenCalledTimes(1);
      expect(getFocusStateMock).toHaveBeenCalledTimes(1);
      expect(getStopwatchStateMock).toHaveBeenCalledTimes(1);
    });
  });

  it("flushes deferred scopes without redundant full reload when not suspended", async () => {
    render(<App />);
    await waitFor(() => expect(listeners.has("dewdrop://data-changed")).toBe(true));

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    listeners.get("dewdrop://data-changed")?.({ payload: { scope: "tasks" } });
    expect(refreshSpy).not.toHaveBeenCalled();

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    listeners.get("dewdrop://main-restored")?.({ payload: { wasSuspended: false } });

    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith("tasks");
    });
    expect(getFocusStateMock).not.toHaveBeenCalled();
    expect(getStopwatchStateMock).not.toHaveBeenCalled();
  });

  it("avoids duplicate IPC when visibilitychange flushes before main-restored (not suspended)", async () => {
    render(<App />);
    await waitFor(() => expect(listeners.has("dewdrop://data-changed")).toBe(true));

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    listeners.get("dewdrop://data-changed")?.({ payload: { scope: "tasks+tags" } });

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    listeners.get("dewdrop://main-restored")?.({ payload: { wasSuspended: false } });

    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith("tasks+tags");
    });
  });
});
