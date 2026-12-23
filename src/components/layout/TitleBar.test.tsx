import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TitleBar } from "@/components/layout/TitleBar";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";

describe("TitleBar list selector & empty states", () => {
  beforeEach(() => {
    appStore.setState({
      lists: [
        { id: "default", name: "Inbox", position: 0, createdAt: 1, updatedAt: 1 },
        { id: "work", name: "Work", position: 1, createdAt: 1, updatedAt: 1 },
      ],
      tasks: [],
      subtasks: [],
      tags: [],
      taskTags: [],
      isLoading: false,
      activeSmartView: null,
      isSearchOpen: false,
      highlightedTaskId: null,
      preferences: {
        ...appStore.getState().preferences,
        selectedListId: "default",
      },
    });
  });

  it("separates Smart views and Lists and exposes Open in new widget", async () => {
    render(<TitleBar />);
    fireEvent.click(screen.getByRole("button", { name: "Switch task list" }));

    expect(screen.getByText("Smart views")).toBeInTheDocument();
    expect(screen.getByText("Lists")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: 'Open "Work" in new widget' })).toBeInTheDocument();
    expect(document.title).toBe("Inbox — Dewdrop");

    fireEvent.click(screen.getByRole("menuitem", { name: /Today/ }));
    expect(document.title).toBe("Today — Dewdrop");

    fireEvent.click(screen.getByRole("button", { name: "Switch task list" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Work/ }));
    await waitFor(() => {
      expect(document.title).toBe("Work — Dewdrop");
    });
  });

  it("shows Inbox and Today Smart View contextual empty states", () => {
    const { rerender } = render(<TaskList />);
    expect(screen.getByText("Your inbox is clear.")).toBeInTheDocument();

    appStore.setState({ activeSmartView: "smart:today" });
    rerender(<TaskList />);
    expect(screen.getByText("Nothing scheduled for today.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open Inbox" }));
    expect(appStore.getState().activeSmartView).toBeNull();
    expect(appStore.getState().preferences.selectedListId).toBe("default");
  });
});
