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
});
