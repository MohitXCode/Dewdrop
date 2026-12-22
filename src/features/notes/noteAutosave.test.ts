import { describe, expect, it, vi } from "vitest";
import { createNoteAutosaveController } from "@/features/notes/noteAutosave";

describe("createNoteAutosaveController", () => {
  it("serializes delayed saves so edits during save A keep dirty state and persist B", async () => {
    const persisted: string[] = [];
    let releaseFirst!: () => void;
    let callCount = 0;

    const controller = createNoteAutosaveController<string>({
      debounceMs: 1000,
      save: async (snapshot) => {
        callCount += 1;
        if (callCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
        persisted.push(snapshot);
      },
    });

    controller.markDirty("A");
    const firstFlush = controller.flush();

    // User types B while save A is still in flight.
    controller.markDirty("A+B");
    expect(controller.isDirty()).toBe(true);

    // Complete save A -> loop must automatically persist A+B before resolving true!
    releaseFirst();
    const ok = await firstFlush;
    expect(ok).toBe(true);
    expect(callCount).toBe(2);
    expect(persisted).toEqual(["A", "A+B"]);
    expect(controller.isDirty()).toBe(false);
    expect(controller.getStatus()).toBe("saved");
  });

  it("blocks flush resolution and retains dirty state on save failure, then succeeds on retry", async () => {
    let shouldFail = true;
    const saved: string[] = [];
    const controller = createNoteAutosaveController<string>({
      debounceMs: 1000,
      save: async (snapshot) => {
        if (shouldFail) throw new Error("SQLITE_FULL");
        saved.push(snapshot);
      },
    });

    controller.markDirty("important draft");
    const firstOk = await controller.flush();
    expect(firstOk).toBe(false);
    expect(controller.isDirty()).toBe(true);
    expect(controller.getStatus()).toBe("error");

    shouldFail = false;
    const retryOk = await controller.flush();
    expect(retryOk).toBe(true);
    expect(controller.isDirty()).toBe(false);
    expect(saved).toEqual(["important draft"]);
  });

  it("defers flush while IME composition is active", async () => {
    let composing = true;
    const save = vi.fn(async () => {});
    const controller = createNoteAutosaveController<string>({
      debounceMs: 1000,
      save,
      isComposing: () => composing,
    });

    controller.markDirty("にほん");
    const okWhileComposing = await controller.flush();
    expect(okWhileComposing).toBe(false);
    expect(save).not.toHaveBeenCalled();

    composing = false;
    const okAfter = await controller.flush();
    expect(okAfter).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
