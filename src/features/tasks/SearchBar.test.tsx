import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { SearchBar } from "@/features/tasks/SearchBar";
import { appStore } from "@/stores/useAppStore";

describe("SearchBar accessibility", () => {
  beforeEach(() => {
    appStore.setState({
      tags: [],
      isSearchOpen: false,
      searchQuery: "",
      searchFilter: "all",
      searchTagIds: [],
      searchTagMatchMode: "any",
      searchUntaggedOnly: false,
      searchHasSubtasksOnly: false,
    });
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "opens search from the keyboard and focuses the named input (%j)",
    (modifier) => {
      render(<SearchBar />);
      expect(screen.queryByRole("search")).not.toBeInTheDocument();

      fireEvent.keyDown(window, { key: "f", ...modifier });

      expect(appStore.getState().isSearchOpen).toBe(true);
      expect(screen.getByRole("search", { name: "Search and filter tasks" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Search tasks" })).toHaveFocus();
    },
  );

  it("closes search on Escape from the focused input", () => {
    appStore.setState({ isSearchOpen: true, searchQuery: "example", searchFilter: "active" });
    render(<SearchBar />);
    const input = screen.getByRole("textbox", { name: "Search tasks" });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: "Escape" });

    expect(appStore.getState().isSearchOpen).toBe(false);
    expect(appStore.getState().searchQuery).toBe("");
    expect(appStore.getState().searchFilter).toBe("all");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
  });

  it("exposes filter state and a named clear control that resets the search", () => {
    appStore.setState({ isSearchOpen: true, searchQuery: "example" });
    render(<SearchBar />);

    const advanced = screen.getByRole("button", { name: "Toggle advanced filters" });
    const active = screen.getByRole("button", { name: "Active" });
    expect(advanced).toHaveAttribute("aria-expanded", "false");
    expect(active).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(advanced);
    expect(advanced).toHaveAttribute("aria-expanded", "true");
    const untagged = screen.getByRole("button", { name: "Untagged" });
    fireEvent.click(untagged);
    expect(untagged).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(active);
    expect(active).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("textbox", { name: "Search tasks" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(active).toHaveAttribute("aria-pressed", "false");
    expect(untagged).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close search" })).toBeInTheDocument();
  });
});
