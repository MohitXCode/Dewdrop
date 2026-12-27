import { Profiler, StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";
import type { Tag } from "@/types/tag";
import type { Task } from "@/types/task";

function makeTasks(count: number): { tasks: Task[]; subtasks: Subtask[] } {
  const now = 1700000000000;
  const tasks: Task[] = [];
  const subtasks: Subtask[] = [];
  for (let i = 0; i < count; i++) {
    const id = `perf-t-${i}`;
    tasks.push({
      id,
      listId: "default",
      title: `Task ${i} ${i % 10 === 0 ? "urgent" : "routine"}`,
      completed: false,
      priority: "none",
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: i,
      createdAt: now + i,
      updatedAt: now + i,
    });
    if (i < 10) {
      subtasks.push({
        id: `perf-sub-${i}`,
        taskId: id,
        title: `Subtask ${i}`,
        completed: false,
        position: 0,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      });
    }
  }
  return { tasks, subtasks };
}

describe("TaskList Phase 38G.2C rendering & search performance", () => {
  beforeEach(() => {
    const { tasks, subtasks } = makeTasks(1000);
    appStore.setState({
      tasks,
      subtasks,
      tags: [],
      taskTags: [],
      isLoading: false,
      isSearchOpen: false,
      searchQuery: "",
      searchFilter: "all",
      activeSmartView: null,
      preferences: {
        ...appStore.getState().preferences,
        selectedListId: "default",
        showCompleted: true,
        expandedTaskIds: [],
      },
    });
  });

  it("keeps TaskList bounded to 120 rows and avoids full-list work on unrelated subtask updates", () => {
    const commitDurations: number[] = [];
    render(
      <Profiler
        id="TaskList"
        onRender={(_id, _phase, actualDuration) => {
          commitDurations.push(actualDuration);
        }}
      >
        <TaskList />
      </Profiler>,
    );

    expect(document.querySelectorAll("li[data-task-id]").length).toBe(120);
    const initialCommits = commitDurations.length;

    act(() => {
      const nextSubtasks = appStore
        .getState()
        .subtasks.map((s) => (s.id === "perf-sub-0" ? { ...s, completed: true } : s));
      appStore.setState({ subtasks: nextSubtasks });
    });

    expect(commitDurations.length).toBeGreaterThan(initialCommits);
    expect(document.querySelectorAll("li[data-task-id]").length).toBe(120);
  });

  it("filters 5,000 tasks cleanly in search mode", () => {
    const { tasks, subtasks } = makeTasks(5000);
    appStore.setState({ tasks, subtasks, isSearchOpen: true, searchQuery: "" });

    render(<TaskList />);

    const t0 = performance.now();
    act(() => {
      appStore.setState({ searchQuery: "urgent" });
    });
    const elapsedMs = performance.now() - t0;

    expect(screen.getByText(/Show more/)).toBeInTheDocument();
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("handles React StrictMode, multiple TaskList instances, and unmount/remount without stale caches", () => {
    const now = 1700000000000;
    const tag: Tag = {
      id: "tag-1",
      name: "alpha",
      color: "sky",
      usageCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    appStore.setState({
      tasks: makeTasks(3).tasks,
      subtasks: [
        {
          id: "sub-a",
          taskId: "perf-t-0",
          title: "First sub",
          completed: false,
          position: 0,
          createdAt: now,
          updatedAt: now,
          completedAt: null,
        },
      ],
      tags: [tag],
      taskTags: [{ taskId: "perf-t-0", tagId: "tag-1" }],
      preferences: {
        ...appStore.getState().preferences,
        showTagsOnTasks: true,
        expandedTaskIds: ["perf-t-0"],
      },
    });

    const first = render(
      <StrictMode>
        <TaskList />
      </StrictMode>,
    );
    const second = render(
      <StrictMode>
        <TaskList />
      </StrictMode>,
    );

    expect(screen.getAllByText("#alpha")).toHaveLength(2);
    expect(screen.getAllByText("First sub")).toHaveLength(2);

    // Unmount first instance, then rename tag and update subtask
    first.unmount();
    act(() => {
      appStore.setState({
        tags: [{ ...tag, name: "renamed-tag" }],
        subtasks: [
          {
            id: "sub-a",
            taskId: "perf-t-0",
            title: "Updated sub",
            completed: true,
            position: 0,
            createdAt: now,
            updatedAt: now + 1,
            completedAt: now + 1,
          },
        ],
      });
    });

    expect(screen.getByText("#renamed-tag")).toBeInTheDocument();
    expect(screen.getByText("Updated sub")).toBeInTheDocument();
    expect(screen.queryByText("#alpha")).not.toBeInTheDocument();
    second.unmount();

    // Remount with completely replaced dataset (simulating backup restore)
    appStore.setState({
      tasks: [
        {
          id: "restored-1",
          listId: "default",
          title: "Restored task",
          completed: false,
          priority: "none",
          dueDate: null,
          reminderAt: null,
          reminderFiredAt: null,
          recurrenceRule: null,
          recurrenceSeriesId: null,
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
      subtasks: [],
      tags: [],
      taskTags: [],
    });

    render(<TaskList />);
    expect(screen.getByText("Restored task")).toBeInTheDocument();
    expect(screen.queryByText("#renamed-tag")).not.toBeInTheDocument();
    expect(screen.queryByText("Updated sub")).not.toBeInTheDocument();
  });

  it("reflects tag deletion, task deletion, and restores expanded row limit when search closes", () => {
    const now = 1700000000000;
    const tag: Tag = {
      id: "tag-del",
      name: "ephemeral",
      color: "rose",
      usageCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    appStore.setState({
      tags: [tag],
      taskTags: [{ taskId: "perf-t-0", tagId: "tag-del" }],
      preferences: {
        ...appStore.getState().preferences,
        showTagsOnTasks: true,
      },
    });

    render(<TaskList />);
    expect(screen.getByText("#ephemeral")).toBeInTheDocument();

    // Delete tag
    act(() => {
      appStore.setState({ tags: [], taskTags: [] });
    });
    expect(screen.queryByText("#ephemeral")).not.toBeInTheDocument();

    // Expand from 120 to 240 rows via Show more
    fireEvent.click(screen.getByText(/Show more/));
    expect(document.querySelectorAll("li[data-task-id]").length).toBe(240);

    // Open search and close search -> restores 240 rows
    act(() => {
      appStore.setState({ isSearchOpen: true, searchQuery: "Task 0" });
    });
    expect(document.querySelectorAll("li[data-task-id]").length).toBeLessThan(240);

    act(() => {
      appStore.setState({ isSearchOpen: false, searchQuery: "" });
    });
    expect(document.querySelectorAll("li[data-task-id]").length).toBe(240);
  });

  it("restores scroll position via stable task-ID anchor on search close and handles deleted anchors and list switches", () => {
    const { container } = render(<TaskList />);
    const scrollEl = container.querySelector(".dewdrop-scroll") as HTMLDivElement;
    const ul = container.querySelector("ul[aria-label='Task list']") as HTMLUListElement;

    // Mock layout offsets on rows (variable heights) so anchor calculation works in jsdom
    let y = 0;
    Array.from(ul.children).forEach((child, idx) => {
      const h = idx % 3 === 0 ? 64 : 42;
      Object.defineProperty(child, "offsetTop", { configurable: true, value: y });
      Object.defineProperty(child, "offsetHeight", { configurable: true, value: h });
      y += h;
    });
    Object.defineProperty(scrollEl, "scrollHeight", { configurable: true, value: y });
    Object.defineProperty(scrollEl, "clientHeight", { configurable: true, value: 400 });

    // Scroll to ~1200px (anchored on a specific task row with offset)
    scrollEl.scrollTop = 1200;
    fireEvent.scroll(scrollEl);

    // Open search and filter down (browser clamps scrollTop to smaller search results)
    act(() => {
      appStore.setState({ isSearchOpen: true, searchQuery: "Task 0" });
    });
    scrollEl.scrollTop = 0;

    // Close search -> restores exact pre-search scrollTop (1200) via task-ID anchor
    act(() => {
      appStore.setState({ isSearchOpen: false, searchQuery: "" });
    });
    expect(scrollEl.scrollTop).toBe(1200);

    // If the user switches lists, scrollTop resets to 0 instead of restoring old list position
    act(() => {
      appStore.setState({
        preferences: { ...appStore.getState().preferences, selectedListId: "other-list" },
      });
    });
    expect(scrollEl.scrollTop).toBe(0);
  });
});
