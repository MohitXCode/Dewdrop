import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { expect, it, vi } from "vitest";
import { WidgetManagerSection } from "./WidgetManagerSection";

vi.mock(import("@tauri-apps/api/core"), async (importOriginal) => ({
  ...(await importOriginal()),
  invoke: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock(import("@/services/dewdropService"), async (importOriginal) => ({
  ...(await importOriginal()),
  isTauriRuntime: () => true,
}));

it.each([
  ["desktop", "bring_widget_to_front"],
  ["always_on_top", "show_widget"],
  ["normal", "show_widget"],
])(
  "brings a %s widget forward without changing unrelated settings",
  async (windowMode, command) => {
    vi.mocked(invoke)
      .mockClear()
      .mockResolvedValue([
        {
          id: "w-1",
          name: "Work",
          visible: true,
          windowMode,
          alwaysOnTop: windowMode === "always_on_top",
          clickThrough: true,
          logicalWidth: 320,
          logicalHeight: 420,
        },
      ]);
    const user = userEvent.setup();
    render(<WidgetManagerSection />);
    await user.click(await screen.findByRole("button", { name: "Bring Work to front" }));
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd !== "list_widgets")).toEqual([
      [command, { id: "w-1" }],
    ]);
  },
);
