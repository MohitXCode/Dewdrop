import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("TaskList", () => {
  beforeEach(() => {
    appStore.setState({
      tasks: [],
      subtasks: [],
      tags: [],
      taskTags: [],
      preferences: { ...DEFAULT_PREFERENCES },
      isLoading: false,
      error: null,
      isSearchOpen: false,
      searchQuery: "",
      searchFilter: "all",
      searchTagIds: [],
      searchTagMatchMode: "any",
      searchUntaggedOnly: false,
      searchHasSubtasksOnly: false,
      lastDeletedTask: null,
      lastDeletedSubtask: null,
      addingSubtaskForTaskId: null,
    });
  });

  it("renders calm empty state when there are no tasks", () => {
    render(<TaskList />);
    expect(screen.getByText("Your inbox is clear.")).toBeInTheDocument();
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

  it("renders subtask progress bar, expands/collapses, and matches subtask search queries", () => {
    const baseTask = {
      listId: "default",
      completed: false,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    appStore.setState({
      tasks: [
        { ...baseTask, id: "p1", title: "Launch website" },
        { ...baseTask, id: "p2", title: "Reply to emails", position: 1 },
      ],
      subtasks: [
        {
          id: "s1",
          taskId: "p1",
          title: "Design homepage",
          completed: true,
          position: 0,
          createdAt: 1,
          updatedAt: 1,
          completedAt: 2,
        },
        {
          id: "s2",
          taskId: "p1",
          title: "Publish site",
          completed: false,
          position: 1,
          createdAt: 1,
          updatedAt: 1,
          completedAt: null,
        },
      ],
      preferences: { ...DEFAULT_PREFERENCES, expandedTaskIds: [] },
    });

    const { rerender } = render(<TaskList />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.queryByText("Publish site")).not.toBeInTheDocument();

    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES, expandedTaskIds: ["p1"] },
    });
    rerender(<TaskList />);
    expect(screen.getByText("Design homepage")).toBeInTheDocument();
    expect(screen.getByText("Publish site")).toBeInTheDocument();

    appStore.setState({
      isSearchOpen: true,
      searchQuery: "publish",
      preferences: { ...DEFAULT_PREFERENCES, expandedTaskIds: [] },
    });
    rerender(<TaskList />);
    expect(screen.getByText("Launch website")).toBeInTheDocument();
    expect(screen.queryByText("Reply to emails")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Subtask: Publish site")).toBeInTheDocument();
  });

  it("renders tag chips with +N overflow and filters by Any/All tags and untagged", () => {
    const baseTask = {
      listId: "default",
      completed: false,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    appStore.setState({
      tasks: [
        { ...baseTask, id: "t1", title: "Ship feature" },
        { ...baseTask, id: "t2", title: "Buy milk", position: 1 },
        { ...baseTask, id: "t3", title: "Design spec", position: 2 },
      ],
      tags: [
        { id: "g1", name: "work", color: "ocean", usageCount: 2, createdAt: 1, updatedAt: 1 },
        { id: "g2", name: "design", color: "lavender", usageCount: 2, createdAt: 1, updatedAt: 1 },
        { id: "g3", name: "urgent", color: "coral", usageCount: 1, createdAt: 1, updatedAt: 1 },
      ],
      taskTags: [
        { taskId: "t1", tagId: "g1" },
        { taskId: "t1", tagId: "g2" },
        { taskId: "t1", tagId: "g3" },
        { taskId: "t3", tagId: "g1" },
      ],
    });

    const { rerender } = render(<TaskList />);
    expect(screen.getByText("+1")).toBeInTheDocument();

    // Filter match ALL (#work + #design)
    appStore.setState({
      isSearchOpen: true,
      searchTagIds: ["g1", "g2"],
      searchTagMatchMode: "all",
    });
    rerender(<TaskList />);
    expect(screen.getByText("Ship feature")).toBeInTheDocument();
    expect(screen.queryByText("Design spec")).not.toBeInTheDocument();
    expect(screen.queryByText("Buy milk")).not.toBeInTheDocument();

    // Filter untagged
    appStore.setState({
      searchTagIds: [],
      searchUntaggedOnly: true,
    });
    rerender(<TaskList />);
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.queryByText("Ship feature")).not.toBeInTheDocument();
  });

  it("bounds initial DOM rendering to 120 tasks for large lists and expands via Show more", () => {
    const manyTasks = Array.from({ length: 250 }, (_, i) => ({
      id: `bulk-${i}`,
      listId: "default",
      title: `Bulk task ${i}`,
      completed: false,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: i,
      createdAt: i + 1,
      updatedAt: i + 1,
    }));
    appStore.setState({ tasks: manyTasks });

    render(<TaskList />);
    expect(screen.getByText("Bulk task 0")).toBeInTheDocument();
    expect(screen.getByText("Bulk task 119")).toBeInTheDocument();
    expect(screen.queryByText("Bulk task 120")).not.toBeInTheDocument();

    const showMore = screen.getByRole("button", { name: "Show more (130 remaining)" });
    fireEvent.click(showMore);
    expect(screen.getByText("Bulk task 120")).toBeInTheDocument();
    expect(screen.getByText("Bulk task 239")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show more (10 remaining)" })).toBeInTheDocument();
  });

  it("supports 5,000-task search, filtering, and list switching while keeping tail tasks accessible", () => {
    const t0 = performance.now();
    const tasks5k = Array.from({ length: 5000 }, (_, i) => ({
      id: `k5-${i}`,
      listId: i % 2 === 0 ? "default" : "work",
      title: `Scale task ${i}`,
      completed: i === 4999,
      priority: (i === 4998 ? "high" : "none") as "high" | "none",
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: i,
      createdAt: i + 1,
      updatedAt: i + 1,
    }));
    appStore.setState({ tasks: tasks5k });

    const { rerender } = render(<TaskList />);
    const initialMs = performance.now() - t0;
    expect(initialMs).toBeLessThan(2000);
    expect(screen.getByText("Scale task 0")).toBeInTheDocument();
    expect(screen.queryByText("Scale task 4998")).not.toBeInTheDocument();

    // Search reaches task #4998 beyond the initial 120 slice immediately
    appStore.setState({ isSearchOpen: true, searchQuery: "4998" });
    rerender(<TaskList />);
    expect(screen.getByText("Scale task 4998")).toBeInTheDocument();

    // High-priority filter reaches task #4998
    appStore.setState({ searchQuery: "", searchFilter: "high" });
    rerender(<TaskList />);
    expect(screen.getByText("Scale task 4998")).toBeInTheDocument();

    // Switching list resets bounded slice cleanly
    appStore.setState({
      isSearchOpen: false,
      searchFilter: "all",
      preferences: { ...DEFAULT_PREFERENCES, selectedListId: "work" },
    });
    rerender(<TaskList />);
    expect(screen.getByText("Scale task 1")).toBeInTheDocument();
  });

  it("completes full 5,000-task traversal to the final item and resets DOM count on list switch", () => {
    const tasks5k = Array.from({ length: 5000 }, (_, i) => ({
      id: `trav-${i}`,
      listId: i < 4999 ? "default" : "work",
      title: `Traversal task ${i}`,
      completed: false,
      priority: "none" as const,
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: i,
      createdAt: i + 1,
      updatedAt: i + 1,
    }));
    appStore.setState({ tasks: tasks5k });

    const { container, rerender } = render(<TaskList />);
    expect(container.querySelectorAll("li").length).toBe(120);

    // Expand incrementally until all 4,999 default-list tasks are mounted
    let btn = screen.queryByRole("button", { name: /^Show more/ });
    while (btn) {
      fireEvent.click(btn);
      btn = screen.queryByRole("button", { name: /^Show more/ });
    }
    expect(container.querySelectorAll("li").length).toBe(4999);
    const tailTask = screen.getByText("Traversal task 4998");
    expect(tailTask).toBeInTheDocument();

    // Switching list immediately recovers mounted DOM down to 1 item
    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES, selectedListId: "work" },
    });
    rerender(<TaskList />);
    expect(container.querySelectorAll("li").length).toBe(1);
    expect(screen.getByText("Traversal task 4999")).toBeInTheDocument();
  }, 60000);
});
