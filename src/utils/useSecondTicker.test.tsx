import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSecondTicker } from "./useSecondTicker";

function TickerProbe({ active }: { active: boolean }) {
  const now = useSecondTicker(active);
  return <span data-testid="ticker">{Math.floor(now)}</span>;
}

describe("useSecondTicker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });

  it("does not schedule intervals when inactive", () => {
    const spy = vi.spyOn(window, "setInterval");
    render(<TickerProbe active={false} />);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("uses 1000ms interval when active and pauses while document is hidden", () => {
    const setSpy = vi.spyOn(window, "setInterval");
    const clearSpy = vi.spyOn(window, "clearInterval");

    render(<TickerProbe active />);
    expect(setSpy).toHaveBeenCalledWith(expect.any(Function), 1000);
    expect(screen.getByTestId("ticker")).toBeInTheDocument();

    act(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(clearSpy).toHaveBeenCalled();

    const callsBeforeResume = setSpy.mock.calls.length;
    act(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(setSpy.mock.calls.length).toBeGreaterThan(callsBeforeResume);

    setSpy.mockRestore();
    clearSpy.mockRestore();
  });
});
