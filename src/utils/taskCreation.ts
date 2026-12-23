import type { TaskListModel } from "@/types/list";
import { getQuickDueDate } from "@/utils/dates";

export type CreationSmartViewId =
  "smart:all" | "smart:today" | "smart:upcoming" | "smart:overdue" | "smart:completed";

export function getDefaultInboxListId(lists: TaskListModel[]): string {
  return (
    lists.find((l) => l.id === "default")?.id ??
    lists.find((l) => l.name.trim().toLowerCase() === "inbox")?.id ??
    lists[0]?.id ??
    "default"
  );
}

export interface ResolveTaskCreationOptions {
  lists: TaskListModel[];
  selectedListId?: string | null;
  activeSmartView?: CreationSmartViewId | null;
  explicitListId?: string | null;
  explicitDueDate?: string | null;
}

export interface ResolvedTaskCreationDefaults {
  listId: string;
  dueDate: string | null;
}

/**
 * Centralizes destination list and default due-date rules across TaskComposer,
 * Quick Capture, and Sticky Note conversion.
 */
export function resolveTaskCreationDefaults({
  lists,
  selectedListId,
  activeSmartView,
  explicitListId,
  explicitDueDate,
}: ResolveTaskCreationOptions): ResolvedTaskCreationDefaults {
  const inboxId = getDefaultInboxListId(lists);

  let listId = inboxId;
  if (explicitListId && lists.some((l) => l.id === explicitListId)) {
    listId = explicitListId;
  } else if (activeSmartView) {
    listId = inboxId;
  } else if (selectedListId && lists.some((l) => l.id === selectedListId)) {
    listId = selectedListId;
  }

  let dueDate: string | null = null;
  if (explicitDueDate !== undefined) {
    dueDate = explicitDueDate;
  } else if (activeSmartView === "smart:today") {
    dueDate = getQuickDueDate("today");
  } else if (activeSmartView === "smart:upcoming") {
    dueDate = getQuickDueDate("tomorrow");
  }

  return { listId, dueDate };
}
