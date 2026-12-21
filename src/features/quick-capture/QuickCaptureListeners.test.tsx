import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickCaptureApp } from "./QuickCaptureApp";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

const handlers = new Map<string, (event: { payload?: unknown }) => void>();
const unlistenSpies: ReturnType<typeof vi.fn>[] = [];
const listenMock = vi.fn();
const listListsMock = vi.fn();
const listTagsMock = vi.fn();
const getPreferencesMock = vi.fn();
const hideQuickCaptureMock = vi.fn();

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));

vi.mock("@/services/dewdropService", () => ({
  isTauriRuntime: () => true,
  getDewdropAdapter: () => ({
    listLists: () => listListsMock(),
    listTags: () => listTagsMock(),
    getPreferences: () => getPreferencesMock(),
    updatePreferences: vi.fn().mockResolvedValue({ ...DEFAULT_PREFERENCES }),
    createTask: vi.fn(),
    hideQuickCapture: () => hideQuickCaptureMock(),
    setQuickCaptureHeight: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe("QuickCaptureApp native listener lifecycle", () => {
  beforeEach(() => {
    handlers.clear();
    unlistenSpies.length = 0;
    listenMock.mockReset();
    listListsMock
      .mockReset()
      .mockResolvedValue([
        { id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 },
      ]);
    listTagsMock.mockReset().mockResolvedValue([]);
    getPreferencesMock.mockReset().mockResolvedValue({ ...DEFAULT_PREFERENCES });
    hideQuickCaptureMock.mockReset().mockResolvedValue(undefined);

    listenMock.mockImplementation(
      (eventName: string, cb: (event: { payload?: unknown }) => void) => {
        const unlisten = vi.fn();
        unlistenSpies.push(unlisten);
        handlers.set(eventName, cb);
        return Promise.resolve(unlisten);
      },
    );
  });

  it("keeps native listeners stable across rapid typing and handles repeated opens and data-changed", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await waitFor(() => expect(listenMock).toHaveBeenCalledTimes(2));

    await user.type(input, "Rapid typing #tag1 tomorrow at 5pm");
    expect(listenMock).toHaveBeenCalledTimes(2);

    // Trigger repeated open event with existing draft text
    await act(async () => {
      handlers.get("dewdrop://quick-capture-open")?.({});
    });
    expect(await screen.findByRole("button", { name: "Discard" })).toBeInTheDocument();

    // Trigger multiple data-changed events
    await act(async () => {
      handlers.get("dewdrop://data-changed")?.({ payload: { scope: "tags" } });
      handlers.get("dewdrop://data-changed")?.({ payload: { scope: "lists" } });
    });
    await waitFor(() => expect(listListsMock.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

  it("cleans up listeners that resolve after unmount and handles React StrictMode", async () => {
    let resolveLate: ((fn: () => void) => void) | undefined;
    const lateUnlisten = vi.fn();
    listenMock.mockImplementationOnce(
      () =>
        new Promise<() => void>((resolve) => {
          resolveLate = resolve;
        }),
    );

    const { unmount } = render(
      <StrictMode>
        <QuickCaptureApp />
      </StrictMode>,
    );
    unmount();

    await act(async () => {
      resolveLate?.(lateUnlisten);
      await Promise.resolve();
    });

    expect(lateUnlisten).toHaveBeenCalledTimes(1);
    for (const spy of unlistenSpies) {
      expect(spy).toHaveBeenCalled();
    }
  });
});
