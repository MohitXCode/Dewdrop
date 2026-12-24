import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaskAttachmentsPanel } from "@/features/attachments/TaskAttachmentsPanel";
import { appStore } from "@/stores/useAppStore";
import type { TaskAttachment } from "@/types/attachment";
import type { Task } from "@/types/task";

const invokeMock = vi.fn();
let dataChangedHandler: ((event: { payload: { scope: string } }) => void) | null = null;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((eventName: string, handler: (event: { payload: { scope: string } }) => void) => {
    if (eventName === "dewdrop://data-changed") {
      dataChangedHandler = handler;
    }
    return Promise.resolve(() => {
      if (eventName === "dewdrop://data-changed") {
        dataChangedHandler = null;
      }
    });
  }),
}));

vi.mock("@/services/dewdropService", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    isTauriRuntime: () => true,
  };
});

const SAMPLE_TASK: Task = {
  id: "task-1",
  listId: "default",
  title: "Ship portfolio",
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
};

const URL_ITEM: TaskAttachment = {
  id: "att-1",
  taskId: "task-1",
  kind: "url",
  title: "Design Spec",
  target: "https://example.com/spec",
  position: 0,
  createdAt: 1,
  updatedAt: 1,
  exists: true,
  unsafeToOpen: false,
};

const MISSING_FILE_ITEM: TaskAttachment = {
  id: "att-2",
  taskId: "task-1",
  kind: "file",
  title: "brief.pdf",
  target: "C:\\Temp\\moved\\brief.pdf",
  position: 1,
  createdAt: 2,
  updatedAt: 2,
  exists: false,
  unsafeToOpen: false,
};

describe("TaskAttachmentsPanel", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    dataChangedHandler = null;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    appStore.setState({
      tasks: [SAMPLE_TASK],
      attachmentsTaskId: "task-1",
      attachmentCounts: { "task-1": 2 },
    });
  });

  it("renders populated attachments, handles copy feedback, and closes on Escape", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "list_attachments") return Promise.resolve([URL_ITEM, MISSING_FILE_ITEM]);
      if (cmd === "list_attachment_counts")
        return Promise.resolve([{ taskId: "task-1", count: 2 }]);
      return Promise.resolve(null);
    });

    render(<TaskAttachmentsPanel />);
    expect(await screen.findByText("Design Spec")).toBeInTheDocument();
    expect(screen.getByText("Missing — Relink")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Copy Design Spec"));
    expect(await screen.findByLabelText("Copied Design Spec")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(appStore.getState().attachmentsTaskId).toBeNull();
  });

  it("adds valid link and surfaces validation error on invalid link", async () => {
    let items: TaskAttachment[] = [];
    invokeMock.mockImplementation(
      (cmd: string, args?: { input?: { target?: string; title?: string } }) => {
        if (cmd === "list_attachments") return Promise.resolve(items);
        if (cmd === "list_attachment_counts") {
          return Promise.resolve(items.length ? [{ taskId: "task-1", count: items.length }] : []);
        }
        if (cmd === "create_attachment") {
          if (args?.input?.target?.startsWith("javascript:")) {
            return Promise.reject({
              code: "VALIDATION",
              message: "Only http:// and https:// web links are allowed.",
            });
          }
          items = [URL_ITEM];
          return Promise.resolve(URL_ITEM);
        }
        return Promise.resolve(null);
      },
    );

    render(<TaskAttachmentsPanel />);
    expect(await screen.findByText("No attachments yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    fireEvent.change(screen.getByLabelText("Website URL"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only http:// and https://");

    fireEvent.click(screen.getByLabelText("Dismiss error"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Website URL"), {
      target: { value: "https://example.com/spec" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    expect(await screen.findByText("Design Spec")).toBeInTheDocument();
    expect(appStore.getState().attachmentCounts["task-1"]).toBe(1);
  });

  it("handles native picker cancellation cleanly without creating attachments", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "list_attachments") return Promise.resolve([]);
      if (cmd === "pick_attachment_file") return Promise.resolve(null);
      return Promise.resolve(null);
    });

    render(<TaskAttachmentsPanel />);
    expect(await screen.findByText("No attachments yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Attach file" }));
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith("pick_attachment_file");
    });
    expect(invokeMock).not.toHaveBeenCalledWith("create_attachment", expect.anything());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("relinks missing file, renames, reorders, and removes via overflow menu", async () => {
    let items: TaskAttachment[] = [URL_ITEM, MISSING_FILE_ITEM];
    invokeMock.mockImplementation(
      (
        cmd: string,
        args?: {
          id?: string;
          input?: { id?: string; title?: string; target?: string; orderedIds?: string[] };
        },
      ) => {
        if (cmd === "list_attachments") return Promise.resolve(items);
        if (cmd === "list_attachment_counts") {
          return Promise.resolve([{ taskId: "task-1", count: items.length }]);
        }
        if (cmd === "pick_attachment_file") return Promise.resolve("C:\\Temp\\new\\brief.pdf");
        if (cmd === "update_attachment") {
          items = items.map((i) =>
            i.id === args?.input?.id
              ? {
                  ...i,
                  title: args.input.title ?? i.title,
                  target: args.input.target ?? i.target,
                  exists: args.input.target ? true : i.exists,
                }
              : i,
          );
          return Promise.resolve(items[0]);
        }
        if (cmd === "reorder_attachments") {
          const order = args?.input?.orderedIds ?? [];
          items = order
            .map((id, idx) => {
              const found = items.find((i) => i.id === id);
              return found ? { ...found, position: idx } : null;
            })
            .filter((x): x is TaskAttachment => x !== null);
          return Promise.resolve(items);
        }
        if (cmd === "delete_attachment") {
          items = items.filter((i) => i.id !== args?.id);
          return Promise.resolve(null);
        }
        return Promise.resolve(null);
      },
    );

    render(<TaskAttachmentsPanel />);
    expect(await screen.findByText("brief.pdf")).toBeInTheDocument();

    // Relink missing file
    fireEvent.click(screen.getByLabelText("Relink brief.pdf"));
    await waitFor(() => {
      expect(screen.queryByText("Missing — Relink")).not.toBeInTheDocument();
    });

    // Reorder: move first item down via overflow menu
    fireEvent.click(screen.getByLabelText("More actions for Design Spec"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith("reorder_attachments", {
        input: { taskId: "task-1", orderedIds: ["att-2", "att-1"] },
      });
    });

    // Rename via overflow menu
    fireEvent.click(screen.getByLabelText("More actions for Design Spec"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const renameInput = screen.getByLabelText("Rename attachment");
    fireEvent.change(renameInput, { target: { value: "API Spec" } });
    fireEvent.blur(renameInput);
    expect(await screen.findByText("API Spec")).toBeInTheDocument();

    // Remove reference via overflow menu
    fireEvent.click(screen.getByLabelText("More actions for API Spec"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove reference" }));
    await waitFor(() => {
      expect(screen.queryByText("API Spec")).not.toBeInTheDocument();
    });
    expect(appStore.getState().attachmentCounts["task-1"]).toBe(1);
  });

  it("refreshes on cross-widget data-changed event and closes when task is deleted", async () => {
    let items: TaskAttachment[] = [];
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "list_attachments") return Promise.resolve(items);
      return Promise.resolve(null);
    });

    render(<TaskAttachmentsPanel />);
    expect(await screen.findByText("No attachments yet")).toBeInTheDocument();

    items = [URL_ITEM];
    await act(async () => {
      dataChangedHandler?.({ payload: { scope: "tasks,attachments" } });
    });
    expect(await screen.findByText("Design Spec")).toBeInTheDocument();

    // Deleting the open task closes the panel gracefully.
    act(() => {
      appStore.setState({ tasks: [] });
    });
    await waitFor(() => {
      expect(appStore.getState().attachmentsTaskId).toBeNull();
    });
  });

  it("surfaces backend list failure cleanly", async () => {
    invokeMock.mockRejectedValueOnce(new Error("SQLite read error"));
    render(<TaskAttachmentsPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("SQLite read error");
  });
});
