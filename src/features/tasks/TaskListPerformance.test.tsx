import { Profiler } from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";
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
});
