import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WindowModeMenu } from "@/components/layout/WindowModeMenu";

describe("WindowModeMenu", () => {
  it("opens dropdown, shows active check, selects a new mode, and closes on Escape", () => {
    const onChange = vi.fn();
    render(<WindowModeMenu mode="normal" onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: "Window mode: Normal" });
    fireEvent.click(trigger);

    expect(screen.getByRole("menu", { name: "Window mode" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: /Normal/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: /Desktop Mode/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    fireEvent.click(screen.getByRole("menuitemradio", { name: /Desktop Mode/ }));
    expect(onChange).toHaveBeenCalledWith("desktop");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not fire onChange when selecting the already-active mode", () => {
    const onChange = vi.fn();
    render(<WindowModeMenu mode="always_on_top" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Window mode: Always on Top" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Always on Top/ }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("supports arrow key navigation and restores focus on Escape", async () => {
    vi.useFakeTimers();
    try {
      render(<WindowModeMenu mode="normal" onChange={vi.fn()} />);
      const trigger = screen.getByRole("button", { name: "Window mode: Normal" });
      fireEvent.click(trigger);

      const normalItem = screen.getByRole("menuitemradio", { name: /Normal/ });
      const topItem = screen.getByRole("menuitemradio", { name: /Always on Top/ });
      const desktopItem = screen.getByRole("menuitemradio", { name: /Desktop Mode/ });

      expect(normalItem).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(topItem).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(desktopItem).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowUp" });
      expect(topItem).toHaveFocus();

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      vi.runAllTimers();
      expect(trigger).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });
});
