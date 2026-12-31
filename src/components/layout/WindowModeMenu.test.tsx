import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WindowModeMenu } from "@/components/layout/WindowModeMenu";

function expandAdvanced() {
  fireEvent.click(screen.getByRole("menuitem", { name: "Advanced window options" }));
}

describe("WindowModeMenu", () => {
  it("opens dropdown, shows active check, selects a new mode, and closes on Escape", () => {
    const onChange = vi.fn();
    render(<WindowModeMenu mode="normal" onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: "Window mode: Normal" });
    fireEvent.click(trigger);

    expect(screen.queryByRole("menuitemradio", { name: /Desktop Mode/ })).not.toBeInTheDocument();
    expandAdvanced();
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
      const advancedItem = screen.getByRole("menuitem", { name: "Advanced window options" });

      expect(normalItem).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(topItem).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(advancedItem).toHaveFocus();
      expandAdvanced();
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(screen.getByRole("menuitemradio", { name: /Desktop Mode/ })).toHaveFocus();
      fireEvent.keyDown(document, { key: "ArrowUp" });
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

  it("always explains recovery before enabling click-through and disables immediately", () => {
    window.localStorage.setItem("dewdrop.clickThroughConfirmed", "1");
    const onToggle = vi.fn();
    const { rerender } = render(
      <WindowModeMenu
        mode="normal"
        onChange={vi.fn()}
        clickThrough={false}
        onToggleClickThrough={onToggle}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Window mode: Normal" }));
    expandAdvanced();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Click-through/ }));
    expect(screen.getByText("Enable click-through?")).toBeInTheDocument();
    expect(onToggle).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Enable click-through?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Click-through/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enable" }));
    expect(onToggle).toHaveBeenCalledWith(true);

    rerender(
      <WindowModeMenu
        mode="normal"
        onChange={vi.fn()}
        clickThrough={true}
        onToggleClickThrough={onToggle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Window mode: Normal (click-through)" }));
    expandAdvanced();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Click-through/ }));
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it("shows registered recovery shortcut in confirmation and disables toggle when blocked", () => {
    window.localStorage.clear();
    const onToggle = vi.fn();
    const { rerender } = render(
      <WindowModeMenu
        mode="normal"
        onChange={vi.fn()}
        clickThrough={false}
        onToggleClickThrough={onToggle}
        recoveryShortcutLabel="Ctrl+Shift+L"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Window mode: Normal" }));
    expandAdvanced();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Click-through/ }));
    expect(screen.getByText(/Ctrl\+Shift\+L/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    rerender(
      <WindowModeMenu
        mode="normal"
        onChange={vi.fn()}
        clickThrough={false}
        onToggleClickThrough={onToggle}
        disabledClickThroughReason="Close Settings first"
      />,
    );
    const checkbox = screen.getByRole("menuitemcheckbox", { name: /Click-through/ });
    expect(checkbox).toBeDisabled();
    fireEvent.click(checkbox);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
