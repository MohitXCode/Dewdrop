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

  it("keeps native dragging on the grip and off interactive controls", async () => {
    render(<QuickCaptureApp />);
    await screen.findByLabelText("Task title");
    expect(screen.getByTitle("Drag to move")).toHaveAttribute("data-tauri-drag-region");
    for (const control of document.querySelectorAll("input, select, button")) {
      expect(control).not.toHaveAttribute("data-tauri-drag-region");
    }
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

  it("synchronizes live priority preview & dropdown and enforces manual override precedence", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    const prioSelect = screen.getByLabelText("Task priority");

    await user.type(input, "Review Q4 budget !high");
    expect(prioSelect).toHaveValue("high");
    expect(screen.getByLabelText("Remove detected priority")).toBeInTheDocument();

    // Manual override replaces parsed priority
    await user.selectOptions(prioSelect, "low");
    expect(prioSelect).toHaveValue("low");

    // Removing the shortcut must not clear the intentional manual selection
    await user.clear(input);
    await user.type(input, "Review Q4 budget");
    expect(prioSelect).toHaveValue("low");

    // Adding a new shortcut updates preview and dropdown
    await user.type(input, " !med");
    expect(prioSelect).toHaveValue("medium");

    // !0 explicitly clears priority
    await user.type(input, " !0");
    expect(prioSelect).toHaveValue("none");

    await user.keyboard("{Enter}");
    expect(createdInputs).toHaveLength(1);
    expect(createdInputs[0]?.priority).toBe("none");
    expect(createdInputs[0]?.title).toBe("Review Q4 budget");
  });

  it("submits with a single Enter when hashtag autocomplete is open without arrow navigation", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");
    await user.type(input, "Review Q4 budget tomorrow !high #finance");
    expect(screen.getByRole("listbox", { name: "Tag suggestions" })).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(createdInputs).toHaveLength(1);
    expect(createdInputs[0]).toMatchObject({
      title: "Review Q4 budget",
      priority: "high",
      tagNames: ["finance"],
    });
    expect(createdInputs[0]?.dueDate).toBeTruthy();
  });

  it("supports Tab, ArrowDown+Enter, Escape, mouse click, IME guard, and empty-title protection", async () => {
    const user = userEvent.setup();
    render(<QuickCaptureApp />);

    const input = await screen.findByLabelText("Task title");

    // Empty-title protection
    await user.type(input, "!high{Enter}");
    expect(createdInputs).toHaveLength(0);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Enter a task title/i);

    // Keep literal text preserves !high
    await user.click(screen.getByRole("button", { name: "Keep literal text" }));
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(createdInputs).toHaveLength(1);
    expect(createdInputs[0]?.title).toBe("!high");
    expect(createdInputs[0]?.priority).toBe("none");

    const awaitCaretAtEnd = async () => {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      await waitFor(() => {
        expect(input).toHaveFocus();
        expect((input as HTMLInputElement).selectionStart).toBe(
          (input as HTMLInputElement).value.length,
        );
      });
    };

    // Tab accepts suggestion without submitting
    await user.type(input, "Check #wo");
    await user.keyboard("{Tab}");
    expect(createdInputs).toHaveLength(1);
    expect(input).toHaveValue("Check #work ");
    await awaitCaretAtEnd();

    // ArrowDown + Enter accepts highlighted suggestion without submitting
    await user.type(input, "#urg");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(createdInputs).toHaveLength(1);
    expect(input).toHaveValue("Check #work #urg ");
    await awaitCaretAtEnd();

    // Mouse click on suggestion keeps focus and does not submit
    await user.type(input, "#wo");
    const opt = await screen.findByRole("option", { name: /#work/i });
    await user.pointer({ target: opt, keys: "[MouseLeft]" });
    expect(createdInputs).toHaveLength(1);
    await awaitCaretAtEnd();

    // First Escape dismisses autocomplete without closing window
    hideSpy.mockClear();
    await user.type(input, "#fi");
    expect(screen.getByRole("listbox", { name: "Tag suggestions" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox", { name: "Tag suggestions" })).not.toBeInTheDocument();
    expect(hideSpy).not.toHaveBeenCalled();

    // IME composition Enter must not submit prematurely
    const imeEvent = new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    Object.defineProperty(imeEvent, "isComposing", { value: true });
    input.dispatchEvent(imeEvent);
    expect(createdInputs).toHaveLength(1);

    // Shift+Enter saves and keeps Quick Capture open with reset priority
    await user.clear(input);
    await user.type(input, "Rapid item !2");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(createdInputs).toHaveLength(2);
    expect(createdInputs[1]).toMatchObject({ title: "Rapid item", priority: "medium" });
    expect(screen.getByLabelText("Task priority")).toHaveValue("none");
    expect(input).toHaveValue("");
  });
});
