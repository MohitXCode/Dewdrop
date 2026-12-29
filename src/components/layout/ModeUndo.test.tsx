import { act, fireEvent, render, screen } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModeUndo } from "./ModeUndo";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
});

it("expires after five seconds without changing Desktop Mode", () => {
  render(<ModeUndo />);
  expect(screen.getByRole("status")).toHaveTextContent("Desktop Mode on");
  act(() => {
    vi.advanceTimersByTime(4999);
  });
  expect(invoke).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(invoke).toHaveBeenCalledWith("finish_mode_undo", { undo: false });
});

it("undoes click-through once and cancels the dismissal timer", () => {
  window.history.replaceState({}, "", "/?view=mode-undo&kind=click");
  render(<ModeUndo />);
  expect(screen.getByRole("status")).toHaveTextContent("Click-through on");
  expect(screen.getByRole("status")).toHaveTextContent("Restore all widgets");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  act(() => {
    vi.advanceTimersByTime(5500);
  });
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith("finish_mode_undo", { undo: true });
});
