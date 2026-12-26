import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickCaptureApp } from "./QuickCaptureApp";
import type { DewdropAdapter } from "@/services/dewdropService";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { TaskListModel } from "@/types/list";
import type { Tag } from "@/types/tag";
import type { CreateTaskInput, Task } from "@/types/task";

let mockAdapter: DewdropAdapter;
let rustDraftSnapshot: Record<string, unknown> | null = null;
const setDraftCalls: (Record<string, unknown> | null)[] = [];
const eventHandlers = new Map<string, () => void>();
let getDraftDelayMs = 0;

vi.mock("@/services/dewdropService", () => ({
  getDewdropAdapter: () => mockAdapter,
  isTauriRuntime: () => true,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args?: { draft?: Record<string, unknown> | null }) => {
    if (cmd === "get_quick_capture_draft") {
      if (getDraftDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, getDraftDelayMs));
      }
      return rustDraftSnapshot;
    }
    if (cmd === "set_quick_capture_draft") {
      const next = args?.draft ?? null;
      setDraftCalls.push(next);
      rustDraftSnapshot = next;
      return undefined;
    }
    if (cmd === "set_quick_capture_busy") {
      return undefined;
    }
    return undefined;
  }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (eventName: string, handler: () => void) => {
    eventHandlers.set(eventName, handler);
    return () => {
      eventHandlers.delete(eventName);
    };
  }),
}));

const sampleLists: TaskListModel[] = [
  { id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 },
  { id: "work", name: "Work", position: 1, createdAt: 1, updatedAt: 1 },
];

const sampleTags: Tag[] = [
  { id: "t-work", name: "work", color: "sage", usageCount: 2, createdAt: 1, updatedAt: 1 },
];

describe("QuickCaptureApp draft hydration & failed-save recovery", () => {
  let createdInputs: CreateTaskInput[];
  let shouldFailCreate: boolean;
  let hideSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    rustDraftSnapshot = null;
    setDraftCalls.length = 0;
    eventHandlers.clear();
    getDraftDelayMs = 0;
    createdInputs = [];
    shouldFailCreate = false;
    hideSpy = vi.fn().mockResolvedValue(undefined);

    mockAdapter = {
      listLists: vi.fn().mockResolvedValue(sampleLists),
      listTags: vi.fn().mockResolvedValue(sampleTags),
      getPreferences: vi.fn().mockResolvedValue({ ...DEFAULT_PREFERENCES }),
      updatePreferences: vi.fn().mockResolvedValue({ ...DEFAULT_PREFERENCES }),
      createTask: vi.fn().mockImplementation(async (input: CreateTaskInput): Promise<Task> => {
        createdInputs.push(input);
        if (shouldFailCreate) {
          throw new Error("Simulated SQLite write failure");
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

  it("never overwrites Rust snapshot with null before delayed hydration completes (including StrictMode)", async () => {
    getDraftDelayMs = 30;
    rustDraftSnapshot = {
      text: "Restored task tomorrow #work",
      selectedListId: "work",
      manualPriority: "high",
      keepOriginal: false,
      dismissedDue: false,
      dismissedReminder: false,
      dismissedRecurrence: false,
      dismissedPriority: false,
      dismissedTags: [],
      pendingSubmissionId: null,
      pendingRetry: false,
      hasRestoredDraft: true,
      error: null,
    };

    render(
      <StrictMode>
        <QuickCaptureApp />
      </StrictMode>,
    );

    // Immediately after mount (before delayed IPC resolves), set_quick_capture_draft(null) must NOT be called.
    expect(setDraftCalls).toHaveLength(0);

    await waitFor(() => {
      expect(screen.getByLabelText("Task title")).toHaveValue("Restored task tomorrow #work");
    });
    expect(screen.getByLabelText("Destination list")).toHaveValue("work");
    expect(screen.getByLabelText("Task priority")).toHaveValue("high");
    expect(setDraftCalls.every((c) => c !== null)).toBe(true);
  });

  it("does not discard saved draft on transient list/preferences initialization error", async () => {
    rustDraftSnapshot = {
      text: "Survives transient init error",
      selectedListId: "work",
      manualPriority: "medium",
      keepOriginal: false,
      dismissedDue: false,
      dismissedReminder: false,
      dismissedRecurrence: false,
      dismissedPriority: false,
      dismissedTags: [],
      pendingSubmissionId: null,
      pendingRetry: false,
      hasRestoredDraft: true,
      error: null,
    };

    mockAdapter.listLists = vi.fn().mockRejectedValue(new Error("Temporary DB lock"));
    mockAdapter.getPreferences = vi.fn().mockRejectedValue(new Error("Temporary prefs error"));

    render(<QuickCaptureApp />);

    await waitFor(() => {
      expect(screen.getByLabelText("Task title")).toHaveValue("Survives transient init error");
    });
    expect(rustDraftSnapshot).not.toBeNull();
  });

  it("preserves failed-save retry across dismissal and reopen even when preserve-draft is disabled, then retries idempotently", async () => {
    const user = userEvent.setup();
    mockAdapter.getPreferences = vi.fn().mockResolvedValue({
      ...DEFAULT_PREFERENCES,
      quickCapturePreserveDraft: false,
    });
    shouldFailCreate = true;

    render(<QuickCaptureApp />);
    const input = await screen.findByLabelText("Task title");
    await waitFor(() => expect(mockAdapter.getPreferences).toHaveBeenCalled());

    await user.type(input, "Critical retry task");
    await user.click(screen.getByRole("button", { name: "Save task" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated SQLite write failure");
    });
    const firstId = createdInputs[0]?.id;
    expect(firstId).toBeTruthy();

    // Dismissing after a failed save must NOT clear draft or retry state even with preserve-draft off.
    await user.click(screen.getByRole("button", { name: "Close Quick Capture" }));
    expect(hideSpy).toHaveBeenCalledWith(true);
    expect(rustDraftSnapshot).not.toBeNull();
    expect(rustDraftSnapshot?.pendingRetry).toBe(true);
    expect(rustDraftSnapshot?.pendingSubmissionId).toBe(firstId);

    // Reopening via quick-capture-open must keep the retry error and submission ID intact.
    act(() => {
      eventHandlers.get("dewdrop://quick-capture-open")?.();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Simulated SQLite write failure");

    // Retry succeeds and reuses the exact same idempotency ID, then clears the draft.
    shouldFailCreate = false;
    await user.click(screen.getByRole("button", { name: "Save task" }));

    await waitFor(() => {
      expect(createdInputs).toHaveLength(2);
    });
    expect(createdInputs[1]?.id).toBe(firstId);
    await waitFor(() => {
      expect(rustDraftSnapshot).toBeNull();
    });
  });

  it("clears ordinary draft on dismiss when quickCapturePreserveDraft is disabled", async () => {
    const user = userEvent.setup();
    mockAdapter.getPreferences = vi.fn().mockResolvedValue({
      ...DEFAULT_PREFERENCES,
      quickCapturePreserveDraft: false,
    });

    render(<QuickCaptureApp />);
    const input = await screen.findByLabelText("Task title");
    await waitFor(() => expect(mockAdapter.getPreferences).toHaveBeenCalled());

    await user.type(input, "Disposable note");
    await user.click(screen.getByRole("button", { name: "Close Quick Capture" }));

    await waitFor(() => {
      expect(rustDraftSnapshot).toBeNull();
    });
  });
});
