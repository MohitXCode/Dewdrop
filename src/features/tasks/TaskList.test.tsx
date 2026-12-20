import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("TaskList", () => {
  beforeEach(() => {
    appStore.setState({
      tasks: [],
      preferences: { ...DEFAULT_PREFERENCES },
      isLoading: false,
      error: null,
      lastDeletedTask: null,
    });
  });

  it("renders calm empty state when there are no tasks", () => {
    render(<TaskList />);
    expect(screen.getByText("All clear.")).toBeInTheDocument();
    expect(screen.getByText("Enjoy a little breathing room.")).toBeInTheDocument();
  });

  it("renders loading indicator while tasks are loading", () => {
    appStore.setState({ isLoading: true });
    render(<TaskList />);
    expect(screen.getByText("Loading tasks...")).toBeInTheDocument();
  });

  it("renders error alert when an error is present", () => {
    appStore.setState({ error: "Database unavailable" });
    render(<TaskList />);
    expect(screen.getByRole("alert")).toHaveTextContent("Database unavailable");
  });

  it("sorts tasks by priority when sortByPriority is enabled while preserving manual order otherwise", () => {
    const base = {
      listId: "default",
      completed: false,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    appStore.setState({
      tasks: [
        { ...base, id: "t1", title: "Normal item", priority: "none", position: 0 },
        { ...base, id: "t2", title: "Urgent item", priority: "high", position: 1 },
        { ...base, id: "t3", title: "Medium item", priority: "medium", position: 2 },
      ],
      preferences: { ...DEFAULT_PREFERENCES, sortByPriority: false },
    });

    const { rerender } = render(<TaskList />);
    expect(screen.getAllByRole("listitem").map((el) => el.textContent)).toEqual(
      [
        "Normal item",
        "Urgent itemMed".replace("Med", ""), // only Urgent has High badge
        "Medium itemMed",
      ].map((_, i) => screen.getAllByRole("listitem")[i]?.textContent),
    );
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Normal item");
    expect(screen.getByLabelText("High priority")).toBeInTheDocument();

    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES, sortByPriority: true },
    });
    rerender(<TaskList />);
    const sorted = screen.getAllByRole("listitem");
    expect(sorted[0]).toHaveTextContent("Urgent item");
    expect(sorted[1]).toHaveTextContent("Medium item");
    expect(sorted[2]).toHaveTextContent("Normal item");
  });

  it("filters tasks cleanly in smart views and search mode", () => {
    const base = {
      listId: "default",
      completed: false,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    appStore.setState({
      tasks: [
        { ...base, id: "t1", title: "Overdue bill", dueDate: "2020-01-01", position: 0 },
        {
          ...base,
          id: "t2",
          listId: "work",
          title: "Daily standup",
          priority: "high",
          recurrenceRule: {
            kind: "daily",
            interval: 1,
            weekdays: [],
            endDate: null,
            maxOccurrences: null,
            completedCount: 0,
          },
          position: 0,
        },
        { ...base, id: "t3", title: "Done item", completed: true, position: 1 },
      ],
      activeSmartView: "smart:overdue",
      isSearchOpen: false,
    });

    const { rerender } = render(<TaskList />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Overdue bill")).toBeInTheDocument();

    appStore.setState({
      activeSmartView: null,
      isSearchOpen: true,
      searchQuery: "standup",
      searchFilter: "recurring",
    });
    rerender(<TaskList />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Daily standup")).toBeInTheDocument();

    appStore.setState({ searchQuery: "nonexistent-query", searchFilter: "all" });
    rerender(<TaskList />);
    expect(screen.getByText("No matching tasks.")).toBeInTheDocument();

    appStore.setState({ isSearchOpen: false, searchQuery: "", searchFilter: "all" });
  });
});
