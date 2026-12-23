import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickCaptureApp } from "./QuickCaptureApp";
import { resolveDestinationListId } from "./quickCaptureUtils";
import type { DewdropAdapter } from "@/services/dewdropService";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { TaskListModel } from "@/types/list";
import type { Tag } from "@/types/tag";
import type { CreateTaskInput, Task } from "@/types/task";

let mockAdapter: DewdropAdapter;

vi.mock("@/services/dewdropService", () => ({
  getDewdropAdapter: () => mockAdapter,
  isTauriRuntime: () => false,
}));

const sampleLists: TaskListModel[] = [
  { id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 },
  { id: "work", name: "Work", position: 1, createdAt: 1, updatedAt: 1 },
];

const sampleTags: Tag[] = [
  { id: "t-work", name: "work", color: "sage", usageCount: 2, createdAt: 1, updatedAt: 1 },
];

describe("resolveDestinationListId", () => {
  it("falls back safely to Inbox when saved or default list was deleted", () => {
    expect(
      resolveDestinationListId(sampleLists, {
        quickCaptureDefaultListId: "deleted-default",
        quickCaptureRememberLastList: true,
        quickCaptureLastListId: "deleted-last",
        selectedListId: "work",
      }),
    ).toBe("default");

    expect(
      resolveDestinationListId(sampleLists, {
        quickCaptureDefaultListId: "deleted",
        quickCaptureRememberLastList: false,
        quickCaptureLastListId: "work",
        selectedListId: "also-deleted",
      }),
    ).toBe("default");
  });
});

describe("QuickCaptureApp", () => {
  let createdInputs: CreateTaskInput[];
  let shouldFailOnce: boolean;
  let hideSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createdInputs = [];
    shouldFailOnce = false;
    hideSpy = vi.fn().mockResolvedValue(undefined);
    mockAdapter = {
      listLists: vi.fn().mockResolvedValue(sampleLists),
      listTags: vi.fn().mockResolvedValue(sampleTags),
      getPreferences: vi.fn().mockResolvedValue({ ...DEFAULT_PREFERENCES }),
      updatePreferences: vi.fn().mockResolvedValue({ ...DEFAULT_PREFERENCES }),
      createTask: vi.fn().mockImplementation(async (input: CreateTaskInput): Promise<Task> => {
        createdInputs.push(input);
        if (shouldFailOnce) {
          shouldFailOnce = false;
          throw new Error("Simulated write failure");
        }
        return {
          id: input.id ?? "gen-id",
          listId: input.listId ?? "default",
          title: input.title,
          completed: false,
          priority: input.priority ?? "none",
          dueDate: input.dueDate ?? null,
          reminderAt: input.reminderAt ?? null,
          reminderFiredAt: null,
          recurrenceRule: input.recurrenceRule ?? null,
          recurrenceSeriesId: null,
          position: 0,
          createdAt: 1,
          updatedAt: 1,
        };
      }),
      hideQuickCapture: hideSpy as DewdropAdapter["hideQuickCapture"],
      setQuickCaptureHeight: vi.fn().mockResolvedValue(undefined),
    } as unknown as DewdropAdapter;
  });

  it("saves smart-parsed task with tags and priority on Enter and closes", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "Review PR tomorrow #work");
    await user.selectOptions(screen.getByLabelText("Destination list"), "work");
    await user.selectOptions(screen.getByLabelText("Task priority"), "high");
    // Focus back to input: first Enter accepts active autocomplete suggestion, second Enter submits.
    input.focus();
    await user.keyboard("{Enter}{Enter}");

    await waitFor(() => {
      expect(createdInputs).toHaveLength(1);
      expect(hideSpy).toHaveBeenCalledWith(true);
    });
    expect(createdInputs[0]?.listId).toBe("work");
    expect(createdInputs[0]?.priority).toBe("high");
    expect(createdInputs[0]?.tagNames).toEqual(["work"]);
    expect(createdInputs[0]?.dueDate).toBeTruthy();
  });

  it("preserves draft on Escape and keeps open on Shift+Enter", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "First task");
    await user.keyboard("{Shift>}{Enter}{/Shift}");

    await waitFor(() => expect(createdInputs).toHaveLength(1));
    expect(hideSpy).not.toHaveBeenCalled();

    await user.type(input, "Unsaved draft");
    await user.keyboard("{Escape}");
    expect(hideSpy).toHaveBeenCalledWith(true);
    expect(input).toHaveValue("Unsaved draft");
  });

  it("shows error on failure, preserves input, and retries with the same idempotency id", async () => {
    const user = userEvent.setup();
    shouldFailOnce = true;
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "Retry me");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Simulated write failure");
    expect(input).toHaveValue("Retry me");
    expect(hideSpy).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    await waitFor(() => expect(hideSpy).toHaveBeenCalledWith(true));
    expect(createdInputs).toHaveLength(2);
    expect(createdInputs[0]?.id).toBeTruthy();
    expect(createdInputs[0]?.id).toBe(createdInputs[1]?.id);
  });

  it("rejects whitespace-only submission", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "   ");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a task title first.");
    expect(createdInputs).toHaveLength(0);
  });

  it("treats saved task as successful when hiding the window fails", async () => {
    hideSpy.mockRejectedValueOnce(new Error("Hide failed"));
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "Saved despite hide error");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Task saved, but window could not hide: Hide failed",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(createdInputs).toHaveLength(1);
  });

  it("prevents duplicate submissions on rapid double Enter and ignores failed preference updates", async () => {
    let resolveCreate: ((task: Task) => void) | undefined;
    mockAdapter.createTask = vi.fn().mockImplementation((input: CreateTaskInput) => {
      createdInputs.push(input);
      return new Promise<Task>((resolve) => {
        resolveCreate = resolve;
      });
    });
    mockAdapter.updatePreferences = vi.fn().mockRejectedValueOnce(new Error("Pref error"));

    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "Double enter task");
    await user.selectOptions(screen.getByLabelText("Destination list"), "work");
    input.focus();
    await user.keyboard("{Enter}{Enter}");

    expect(createdInputs).toHaveLength(1);
    resolveCreate?.({
      id: createdInputs[0]?.id ?? "gen-id",
      listId: "work",
      title: "Double enter task",
      completed: false,
      priority: "none",
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      position: 0,
      createdAt: 1,
      updatedAt: 1,
    });

    await waitFor(() => expect(hideSpy).toHaveBeenCalledWith(true));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
