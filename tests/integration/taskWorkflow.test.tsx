import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "@/App";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("Dewdrop widget workflow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    appStore.setState({
      lists: [{ id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 }],
      tasks: [],
      preferences: { ...DEFAULT_PREFERENCES },
      isLoading: true,
      error: null,
      isSettingsOpen: false,
      lastDeletedTask: null,
    });
  });

  it("supports creating, completing, editing, reordering, undoing deletion, clearing completed, and settings", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Rename list title via double-click
    const heading = await screen.findByRole("heading", { name: "Today" });
    await user.dblClick(heading);
    const titleInput = screen.getByRole("textbox", { name: "Edit list title" });
    await user.clear(titleInput);
    await user.type(titleInput, "Focus{enter}");
    expect(await screen.findByRole("heading", { name: "Focus" })).toBeInTheDocument();

    // Create two tasks and confirm focus remains in composer
    const input = screen.getByPlaceholderText("Add a task...");
    await user.type(input, "Draft release notes{enter}");
    expect(input).toHaveFocus();
    await user.type(input, "Review pull request{enter}");
    expect(input).toHaveFocus();

    expect(await screen.findByText("Draft release notes")).toBeInTheDocument();
    expect(screen.getByText("Review pull request")).toBeInTheDocument();

    // Keyboard reorder second task up via Alt+ArrowUp
    const secondItem = screen.getAllByRole("listitem")[1];
    expect(secondItem).toHaveTextContent("Review pull request");
    if (secondItem) {
      secondItem.focus();
      await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    }
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Review pull request");

    // Drag-and-drop reorder first task onto second task
    const listItems = screen.getAllByRole("listitem");
    const firstRow = listItems[0];
    const secondRow = listItems[1];
    if (firstRow && secondRow) {
      const dataTransfer = {
        effectAllowed: "move",
        dropEffect: "move",
        setData: () => {},
        getData: () => "",
      };
      fireEvent.dragStart(firstRow, { dataTransfer });
      fireEvent.dragOver(secondRow, { dataTransfer });
      fireEvent.drop(secondRow, { dataTransfer });
      fireEvent.dragEnd(firstRow);
    }
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Draft release notes"),
    );

    // Complete first task; moveCompletedToBottom shifts it below active tasks
    await user.click(screen.getByRole("checkbox", { name: 'Complete "Draft release notes"' }));
    expect(
      screen.getByRole("checkbox", { name: 'Mark "Draft release notes" as incomplete' }),
    ).toBeChecked();

    const itemsAfterComplete = screen.getAllByRole("listitem");
    expect(itemsAfterComplete[0]).toHaveTextContent("Review pull request");
    expect(itemsAfterComplete[1]).toHaveTextContent("Draft release notes");

    // Inline edit via double-click
    await user.dblClick(screen.getByText("Review pull request"));
    const editInput = screen.getByRole("textbox", { name: 'Edit "Review pull request"' });
    await user.clear(editInput);
    await user.type(editInput, "Merge pull request{enter}");
    expect(await screen.findByText("Merge pull request")).toBeInTheDocument();

    // Open task context menu to set High priority and Today due date
    await user.click(screen.getByRole("button", { name: 'Task actions for "Merge pull request"' }));
    expect(
      screen.getByRole("menu", { name: "Actions for Merge pull request" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "High" }));
    expect(screen.getByLabelText("High priority")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: 'Task actions for "Merge pull request"' }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByText("Today", { selector: "span" })).toBeInTheDocument();

    // Delete and undo deletion
    await user.click(screen.getByRole("button", { name: 'Delete "Merge pull request"' }));
    expect(screen.queryByText("Merge pull request")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Merge pull request")).toBeInTheDocument();

    // Clear completed tasks
    await user.click(screen.getByRole("button", { name: "Clear completed (1)" }));
    expect(screen.queryByText("Draft release notes")).not.toBeInTheDocument();

    // Open Quick Settings, then Full Settings and adjust theme + accent + navigate sections
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog", { name: "Quick Settings" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open Full Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await user.click(screen.getByRole("button", { name: "Sky accent" }));
    expect(document.documentElement.dataset.accent).toBe("sky");

    await user.click(screen.getByRole("tab", { name: "Tasks" }));
    expect(screen.getByLabelText("Show completed tasks")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByPlaceholderText("Add a task...")).toBeInTheDocument();
  });
});
