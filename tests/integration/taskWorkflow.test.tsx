import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "@/App";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("Dewdrop widget workflow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    appStore.setState({
      tasks: [],
      preferences: { ...DEFAULT_PREFERENCES },
      isLoading: true,
      error: null,
      isSettingsOpen: false,
    });
  });

  it("supports creating, completing, editing, reordering, deleting tasks, and updating settings", async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = await screen.findByPlaceholderText("Add a task...");
    await user.type(input, "Draft release notes{enter}");
    await user.type(input, "Review pull request{enter}");

    expect(await screen.findByText("Draft release notes")).toBeInTheDocument();
    expect(screen.getByText("Review pull request")).toBeInTheDocument();

    const completeBtn = screen.getByRole("checkbox", {
      name: 'Complete "Draft release notes"',
    });
    await user.click(completeBtn);
    expect(
      screen.getByRole("checkbox", { name: 'Mark "Draft release notes" as incomplete' }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: 'Edit "Review pull request"' }));
    const editInput = screen.getByRole("textbox", { name: 'Edit "Review pull request"' });
    await user.clear(editInput);
    await user.type(editInput, "Merge pull request{enter}");
    expect(await screen.findByText("Merge pull request")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: 'Move "Merge pull request" up' }));
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Merge pull request");
    expect(items[1]).toHaveTextContent("Draft release notes");

    await user.click(screen.getByRole("button", { name: 'Delete "Draft release notes"' }));
    expect(screen.queryByText("Draft release notes")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Toggle settings" }));
    expect(screen.getByRole("heading", { name: "Preferences" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
