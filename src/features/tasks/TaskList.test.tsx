import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskList } from "@/features/tasks/TaskList";
import { appStore } from "@/stores/useAppStore";

describe("TaskList", () => {
  beforeEach(() => {
    appStore.setState({
      tasks: [],
      isLoading: false,
      error: null,
    });
  });

  it("renders calm empty state when there are no tasks", () => {
    render(<TaskList />);
    expect(screen.getByText("Clear sky")).toBeInTheDocument();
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
