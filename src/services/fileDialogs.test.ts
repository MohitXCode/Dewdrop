import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    startDragging: vi.fn(),
  }),
}));

import { getDewdropAdapter } from "./dewdropService";

describe("Native file dialog IPC adapter result handling", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    (window as unknown as { __TAURI_INTERNALS__?: Record<string, unknown> }).__TAURI_INTERNALS__ =
      {};
  });

  afterEach(() => {
    delete (window as unknown as { __TAURI_INTERNALS__?: Record<string, unknown> })
      .__TAURI_INTERNALS__;
  });

  it("handles cancellation (null) cleanly for backup export and preview dialogs", async () => {
    invokeMock.mockResolvedValue(null);
    const adapter = getDewdropAdapter();

    await expect(adapter.exportBackupJson(true)).resolves.toBeNull();
    await expect(adapter.exportBackupMarkdown()).resolves.toBeNull();
    await expect(adapter.pickAndPreviewBackup()).resolves.toBeNull();

    expect(invokeMock).toHaveBeenNthCalledWith(1, "export_backup_json", {
      includeBackgroundImages: true,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "export_backup_markdown");
    expect(invokeMock).toHaveBeenNthCalledWith(3, "pick_and_preview_backup");
  });

  it("preserves Unicode paths and propagates backend I/O errors cleanly", async () => {
    const unicodePath = "C:\\Users\\测试\\💧-dewdrop-backup.json";
    invokeMock.mockResolvedValueOnce(unicodePath);
    const adapter = getDewdropAdapter();

    await expect(adapter.exportBackupJson(false)).resolves.toBe(unicodePath);

    invokeMock.mockRejectedValueOnce(new Error("Destination file is locked by another process."));
    await expect(adapter.exportBackupMarkdown()).rejects.toThrow(
      "Destination file is locked by another process.",
    );

    const preview = {
      importToken: "tok-123",
      schemaVersion: 1,
      exportedAt: 1700000000000,
      listCount: 1,
      taskCount: 2,
      reminderCount: 0,
      hasPreferences: true,
    };
    invokeMock.mockResolvedValueOnce(preview);
    await expect(adapter.pickAndPreviewBackup()).resolves.toEqual(preview);

    invokeMock.mockResolvedValueOnce({
      mode: "merge",
      listsImported: 1,
      tasksImported: 2,
      recoveryBackupPath: null,
    });
    await adapter.importBackupFile("tok-123", "merge", false);
    expect(invokeMock).toHaveBeenLastCalledWith("import_backup_file", {
      importToken: "tok-123",
      mode: "merge",
      activateReminders: false,
    });

    invokeMock.mockResolvedValueOnce(undefined);
    await adapter.clearPendingBackupSelection();
    expect(invokeMock).toHaveBeenLastCalledWith("clear_pending_backup_selection");
  });
});
