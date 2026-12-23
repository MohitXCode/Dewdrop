import { describe, expect, it } from "vitest";
import type { TaskListModel } from "@/types/list";
import { getQuickDueDate } from "@/utils/dates";
import { getDefaultInboxListId, resolveTaskCreationDefaults } from "@/utils/taskCreation";
import { resolveDestinationListId } from "@/features/quick-capture/quickCaptureUtils";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

const SAMPLE_LISTS: TaskListModel[] = [
  { id: "default", name: "Inbox", position: 0, createdAt: 1, updatedAt: 1 },
  { id: "work", name: "Work", position: 1, createdAt: 1, updatedAt: 1 },
  { id: "personal", name: "Personal", position: 2, createdAt: 1, updatedAt: 1 },
];

describe("taskCreation defaults", () => {
  it("resolves Inbox as default list without implicit due dates", () => {
    expect(getDefaultInboxListId(SAMPLE_LISTS)).toBe("default");
    expect(
      resolveTaskCreationDefaults({
        lists: SAMPLE_LISTS,
        selectedListId: "default",
        activeSmartView: null,
      }),
    ).toEqual({ listId: "default", dueDate: null });
  });

  it("preserves explicit selected regular lists without implicit due dates", () => {
    expect(
      resolveTaskCreationDefaults({
        lists: SAMPLE_LISTS,
        selectedListId: "work",
        activeSmartView: null,
      }),
    ).toEqual({ listId: "work", dueDate: null });
  });

  it("routes Today Smart View tasks to Inbox with today's local date unless overridden", () => {
    expect(
      resolveTaskCreationDefaults({
        lists: SAMPLE_LISTS,
        selectedListId: "work",
        activeSmartView: "smart:today",
      }),
    ).toEqual({ listId: "default", dueDate: getQuickDueDate("today") });

    expect(
      resolveTaskCreationDefaults({
        lists: SAMPLE_LISTS,
        selectedListId: "work",
        activeSmartView: "smart:today",
        explicitDueDate: "2027-01-15",
      }),
    ).toEqual({ listId: "default", dueDate: "2027-01-15" });
  });

  it("defaults Quick Capture without explicit destination to Inbox instead of widget selection", () => {
    expect(
      resolveDestinationListId(SAMPLE_LISTS, {
        ...DEFAULT_PREFERENCES,
        selectedListId: "work",
        quickCaptureDefaultListId: null,
        quickCaptureRememberLastList: false,
      }),
    ).toBe("default");

    expect(
      resolveDestinationListId(SAMPLE_LISTS, {
        ...DEFAULT_PREFERENCES,
        selectedListId: "work",
        quickCaptureDefaultListId: "personal",
        quickCaptureRememberLastList: false,
      }),
    ).toBe("personal");
  });
});
