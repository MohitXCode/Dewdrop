import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { TaskAttachment } from "@/types/attachment";
import type { BackupPreview, ImportMode, ImportSummary } from "@/types/backup";
import {
  DEFAULT_FOCUS_SNAPSHOT,
  type FocusTimerSnapshot,
  type StartFocusInput,
} from "@/types/focus";
import type { CreateListInput, RenameListInput, TaskListModel } from "@/types/list";
import type { CompleteOnboardingInput, OnboardingState } from "@/types/onboarding";
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type GlobalShortcutStatus,
  type UpdatePreferencesInput,
} from "@/types/preferences";
import type {
  CreateSubtaskInput,
  ReorderSubtasksInput,
  Subtask,
  ToggleSubtaskOutcome,
  UpdateSubtaskInput,
} from "@/types/subtask";
import type {
  CreateTagInput,
  SetTaskTagsInput,
  Tag,
  TaskTagLink,
  UpdateTagInput,
} from "@/types/tag";
import type { CreateTaskInput, Task, UpdateTaskInput, UpdateTaskOutcome } from "@/types/task";
import {
  DEFAULT_STOPWATCH_SNAPSHOT,
  type ActiveStopwatchSnapshot,
  type AddManualTimeInput,
  type StartStopwatchInput,
  type TaskTimeHistory,
  type TaskTimeTotal,
  type TimeEntry,
  type UpdateTimeEntryInput,
} from "@/types/timeTracking";

export type NotificationPermissionState = "granted" | "prompt" | "denied" | "unsupported";

export interface NotificationDiagnostics {
  status: "available" | "disabled" | "unknown";
  permissionState: NotificationPermissionState;
  windowsGlobalEnabled: boolean | null;
  windowsAppEnabled: boolean | null;
  restrictionReason: "global_disabled" | "app_disabled" | "permission_denied" | null;
  canOpenSystemSettings: boolean;
}

export interface DewdropAdapter {
  listLists(): Promise<TaskListModel[]>;
  createList(input: CreateListInput): Promise<TaskListModel>;
  renameList(input: RenameListInput): Promise<TaskListModel>;
  deleteList(id: string): Promise<TaskListModel[]>;
  listTasks(listId?: string): Promise<Task[]>;
  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(input: UpdateTaskInput): Promise<UpdateTaskOutcome>;
  deleteTask(id: string): Promise<void>;
  deleteFutureOccurrences(id: string): Promise<Task[]>;
  restoreTask(
    task: Task,
    subtasks?: Subtask[],
    tagIds?: string[],
    attachments?: TaskAttachment[],
  ): Promise<Task[]>;
  clearCompletedTasks(listId?: string): Promise<Task[]>;
  reorderTasks(listId: string, orderedIds: string[]): Promise<Task[]>;
  moveTaskToList(taskId: string, targetListId: string): Promise<Task[]>;
  listSubtasks(taskId?: string): Promise<Subtask[]>;
  createSubtask(input: CreateSubtaskInput): Promise<Subtask>;
  updateSubtask(input: UpdateSubtaskInput): Promise<Subtask>;
  toggleSubtask(id: string, completed: boolean): Promise<ToggleSubtaskOutcome>;
  deleteSubtask(id: string): Promise<Subtask>;
  restoreSubtask(subtask: Subtask): Promise<Subtask[]>;
  reorderSubtasks(input: ReorderSubtasksInput): Promise<Subtask[]>;
  listTags(): Promise<Tag[]>;
  listTaskTags(): Promise<TaskTagLink[]>;
  createTag(input: CreateTagInput): Promise<Tag>;
  updateTag(input: UpdateTagInput): Promise<Tag>;
  deleteTag(id: string): Promise<void>;
  setTaskTags(input: SetTaskTagsInput): Promise<TaskTagLink[]>;
  getPreferences(): Promise<AppPreferences>;
  updatePreferences(input: UpdatePreferencesInput): Promise<AppPreferences>;
  getGlobalShortcutStatus(): Promise<GlobalShortcutStatus>;
  retryGlobalShortcut(): Promise<GlobalShortcutStatus>;
  getQuickCaptureShortcutStatus(): Promise<GlobalShortcutStatus>;
  retryQuickCaptureShortcut(): Promise<GlobalShortcutStatus>;
  getNotificationPermissionState(): Promise<NotificationPermissionState>;
  getNotificationDiagnostics(): Promise<NotificationDiagnostics>;
  openSystemNotificationSettings(): Promise<void>;
  sendTestNotification(): Promise<void>;
  hideWindow(): Promise<void>;
  openSettingsWindow(widgetId?: string, section?: string): Promise<void>;
  getOnboardingState(): Promise<OnboardingState>;
  completeOnboarding(input: CompleteOnboardingInput): Promise<OnboardingState>;
  skipOnboarding(replay?: boolean): Promise<OnboardingState>;
  openOnboardingWindow(replay?: boolean): Promise<void>;
  openQuickCapture(): Promise<void>;
  hideQuickCapture(restoreFocus?: boolean): Promise<void>;
  setQuickCaptureHeight(height: number): Promise<void>;
  startWindowDrag(): Promise<void>;
  exportBackupJson(includeBackgroundImages?: boolean): Promise<string | null>;
  exportBackupMarkdown(): Promise<string | null>;
  pickAndPreviewBackup(): Promise<BackupPreview | null>;
  clearPendingBackupSelection(): Promise<void>;
  importBackupFile(
    importToken: string,
    mode: ImportMode,
    activateReminders?: boolean,
  ): Promise<ImportSummary>;
  getFocusState(): Promise<FocusTimerSnapshot>;
  startFocus(input?: StartFocusInput): Promise<FocusTimerSnapshot>;
  pauseFocus(): Promise<FocusTimerSnapshot>;
  resumeFocus(): Promise<FocusTimerSnapshot>;
  restartFocus(): Promise<FocusTimerSnapshot>;
  skipFocus(): Promise<FocusTimerSnapshot>;
  endFocus(): Promise<FocusTimerSnapshot>;
  getStopwatchState(): Promise<ActiveStopwatchSnapshot>;
  startStopwatch(input: StartStopwatchInput): Promise<ActiveStopwatchSnapshot>;
  pauseStopwatch(): Promise<ActiveStopwatchSnapshot>;
  resumeStopwatch(): Promise<ActiveStopwatchSnapshot>;
  stopStopwatch(): Promise<ActiveStopwatchSnapshot>;
  listTaskTimeTotals(): Promise<TaskTimeTotal[]>;
  getTaskTimeHistory(taskId: string): Promise<TaskTimeHistory>;
  addManualTimeEntry(input: AddManualTimeInput): Promise<TimeEntry>;
  updateTimeEntry(input: UpdateTimeEntryInput): Promise<TimeEntry>;
  deleteTimeEntry(id: string): Promise<TimeEntry>;
  restoreTimeEntry(entry: TimeEntry): Promise<TimeEntry>;
  setTaskEstimate(taskId: string, estimateMs: number | null): Promise<number | null>;
}

const STORAGE_LISTS_KEY = "dewdrop.preview.lists";
const STORAGE_TASKS_KEY = "dewdrop.preview.tasks";
const STORAGE_SUBTASKS_KEY = "dewdrop.preview.subtasks";
const STORAGE_TAGS_KEY = "dewdrop.preview.tags";
const STORAGE_TASK_TAGS_KEY = "dewdrop.preview.task_tags";
const STORAGE_PREFS_KEY = "dewdrop.preview.preferences";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createLocalPreviewAdapter(): DewdropAdapter {
  const readLists = (): TaskListModel[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_LISTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TaskListModel[];
        if (parsed.length > 0) return parsed;
      }
    } catch {
      // Fall through to default list.
    }
    const now = Date.now();
    const initial: TaskListModel[] = [
      { id: "default", name: "Inbox", position: 0, createdAt: now, updatedAt: now },
    ];
    window.localStorage.setItem(STORAGE_LISTS_KEY, JSON.stringify(initial));
    return initial;
  };

  const writeLists = (lists: TaskListModel[]): void => {
    window.localStorage.setItem(STORAGE_LISTS_KEY, JSON.stringify(lists));
  };

  const readTasks = (): Task[] => {
    try {
      const raw = window.localStorage.getItem(STORAGE_TASKS_KEY);
      if (!raw) return [];
      return (JSON.parse(raw) as Partial<Task>[]).map((t) => ({
        id: t.id ?? crypto.randomUUID(),
        listId: t.listId ?? "default",
        title: t.title ?? "",
        completed: t.completed ?? false,
        priority: t.priority ?? "none",
        dueDate: t.dueDate ?? null,
        reminderAt: t.reminderAt ?? null,
        reminderFiredAt: t.reminderFiredAt ?? null,
        recurrenceRule: t.recurrenceRule ?? null,
        recurrenceSeriesId: t.recurrenceSeriesId ?? null,
        position: t.position ?? 0,
        createdAt: t.createdAt ?? Date.now(),
        updatedAt: t.updatedAt ?? Date.now(),
      }));
    } catch {
      return [];
    }
  };

  const writeTasks = (tasks: Task[]): void => {
    window.localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
  };

  const readPrefs = (): AppPreferences => {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFS_KEY);
      return raw
        ? { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) }
        : { ...DEFAULT_PREFERENCES };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  };

  return {
    async listLists() {
      return readLists().sort((a, b) => a.position - b.position);
    },
    async createList(input) {
      const name = input.name.trim();
      if (!name) throw new Error("List name cannot be empty");
      const lists = readLists();
      const now = Date.now();
      const nextPos = lists.reduce((m, l) => Math.max(m, l.position), -1) + 1;
      const list: TaskListModel = {
        id: crypto.randomUUID(),
        name,
        position: nextPos,
        createdAt: now,
        updatedAt: now,
      };
      writeLists([...lists, list]);
      return list;
    },
    async renameList(input) {
      const name = input.name.trim();
      if (!name) throw new Error("List name cannot be empty");
      const lists = readLists();
      const idx = lists.findIndex((l) => l.id === input.id);
      if (idx === -1) throw new Error(`List ${input.id} not found`);
      const current = lists[idx];
      if (!current) throw new Error(`List ${input.id} not found`);
      const updated = { ...current, name, updatedAt: Date.now() };
      const next = [...lists];
      next[idx] = updated;
      writeLists(next);
      return updated;
    },
    async deleteList(id) {
      const lists = readLists();
      if (lists.length <= 1) throw new Error("Cannot delete the final remaining list");
      const remaining = lists.filter((l) => l.id !== id).map((l, idx) => ({ ...l, position: idx }));
      writeLists(remaining);
      writeTasks(readTasks().filter((t) => t.listId !== id));
      return remaining;
    },
    async listTasks(listId?: string) {
      const all = readTasks();
      const filtered = listId ? all.filter((t) => t.listId === listId) : all;
      return filtered.sort((a, b) => a.position - b.position);
    },
    async createTask(input) {
      const title = input.title.trim();
      if (!title) throw new Error("Task title cannot be empty");
      const listId = input.listId ?? "default";
      const tasks = readTasks();
      const now = Date.now();
      const existing = input.id ? tasks.find((item) => item.id === input.id) : undefined;
      if (existing) return existing;

      // Validate tag names & IDs before mutating storage
      const validatedTagNames: { display: string; norm: string }[] = [];
      const seenNorm = new Set<string>();
      for (const raw of input.tagNames ?? []) {
        const display = raw.trim().replace(/^#+/, "").trim();
        if (!display) throw new Error("Tag name cannot be empty");
        if (/\s/.test(display)) throw new Error("Tag name cannot contain spaces");
        if (display.length > 32) throw new Error("Tag name cannot exceed 32 characters");
        const norm = display.toLowerCase();
        if (!seenNorm.has(norm)) {
          seenNorm.add(norm);
          validatedTagNames.push({ display, norm });
        }
      }

      const rawTags = window.localStorage.getItem(STORAGE_TAGS_KEY);
      const tags = rawTags ? (JSON.parse(rawTags) as Tag[]) : [];
      const rawLinks = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
      const links = rawLinks ? (JSON.parse(rawLinks) as TaskTagLink[]) : [];

      const uniqueTagIds = [
        ...new Set((input.tagIds ?? []).map((id) => id.trim()).filter(Boolean)),
      ];
      for (const tid of uniqueTagIds) {
        if (!tags.some((t) => t.id === tid)) {
          throw new Error(`Tag ${tid} not found`);
        }
      }

      const nextPosition =
        tasks
          .filter((t) => t.listId === listId)
          .reduce((max, item) => Math.max(max, item.position), -1) + 1;
      const task: Task = {
        id: input.id?.trim() || crypto.randomUUID(),
        listId,
        title,
        completed: false,
        priority: input.priority ?? "none",
        dueDate: input.dueDate ?? null,
        reminderAt: input.reminderAt ?? null,
        reminderFiredAt: null,
        recurrenceRule: input.recurrenceRule ?? null,
        recurrenceSeriesId: input.recurrenceRule ? crypto.randomUUID() : null,
        position: nextPosition,
        createdAt: now,
        updatedAt: now,
      };

      const nextTags = [...tags];
      const assignedIds = [...uniqueTagIds];
      for (const { display, norm } of validatedTagNames) {
        let match = nextTags.find((t) => t.name.toLowerCase() === norm);
        if (!match) {
          match = {
            id: crypto.randomUUID(),
            name: display,
            color: "sage",
            usageCount: 0,
            createdAt: now,
            updatedAt: now,
          };
          nextTags.push(match);
        }
        if (!assignedIds.includes(match.id)) assignedIds.push(match.id);
      }

      writeTasks([...tasks, task]);
      if (assignedIds.length > 0) {
        const nextLinks = [...links, ...assignedIds.map((tagId) => ({ taskId: task.id, tagId }))];
        window.localStorage.setItem(STORAGE_TAGS_KEY, JSON.stringify(nextTags));
        window.localStorage.setItem(STORAGE_TASK_TAGS_KEY, JSON.stringify(nextLinks));
      }
      return task;
    },
    async updateTask(input) {
      const tasks = readTasks();
      const index = tasks.findIndex((item) => item.id === input.id);
      if (index === -1) throw new Error(`Task ${input.id} not found`);
      const existing = tasks[index];
      if (!existing) throw new Error(`Task ${input.id} not found`);
      const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
      if (!nextTitle) throw new Error("Task title cannot be empty");
      const nextReminderAt = input.clearReminderAt
        ? null
        : input.reminderAt !== undefined
          ? input.reminderAt
          : existing.reminderAt;
      const nextRecurrence = input.clearRecurrenceRule
        ? null
        : input.recurrenceRule !== undefined
          ? input.recurrenceRule
          : existing.recurrenceRule;
      const updated: Task = {
        ...existing,
        title: nextTitle,
        completed: input.completed ?? existing.completed,
        priority: input.priority ?? existing.priority,
        dueDate: input.clearDueDate
          ? null
          : input.dueDate !== undefined
            ? input.dueDate
            : existing.dueDate,
        reminderAt: nextReminderAt,
        reminderFiredAt: nextReminderAt !== existing.reminderAt ? null : existing.reminderFiredAt,
        recurrenceRule: nextRecurrence,
        recurrenceSeriesId: input.clearRecurrenceRule
          ? null
          : nextRecurrence
            ? (existing.recurrenceSeriesId ?? crypto.randomUUID())
            : existing.recurrenceSeriesId,
        updatedAt: Date.now(),
      };
      const nextTasks = [...tasks];
      nextTasks[index] = updated;
      writeTasks(nextTasks);
      return { task: updated, nextOccurrence: null };
    },
    async deleteTask(id) {
      writeTasks(readTasks().filter((item) => item.id !== id));
      try {
        const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
        const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
        window.localStorage.setItem(
          STORAGE_SUBTASKS_KEY,
          JSON.stringify(subs.filter((s) => s.taskId !== id)),
        );
      } catch {
        // ignore
      }
    },
    async deleteFutureOccurrences(id) {
      const tasks = readTasks();
      const target = tasks.find((t) => t.id === id);
      const remaining = target?.recurrenceSeriesId
        ? tasks.filter(
            (t) =>
              t.recurrenceSeriesId !== target.recurrenceSeriesId || (t.completed && t.id !== id),
          )
        : tasks.filter((t) => t.id !== id);
      writeTasks(remaining);
      return remaining;
    },
    async restoreTask(task, subtasks = [], tagIds = []) {
      const tasks = readTasks();
      const inList = tasks.filter((t) => t.listId === task.listId);
      const other = tasks.filter((t) => t.listId !== task.listId);
      const insertAt = Math.max(0, Math.min(task.position, inList.length));
      const nextInList = [...inList];
      nextInList.splice(insertAt, 0, { ...task, updatedAt: Date.now() });
      const reindexed = nextInList.map((item, idx) => ({ ...item, position: idx }));
      const all = [...other, ...reindexed];
      writeTasks(all);
      if (subtasks.length > 0) {
        try {
          const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
          const existing = raw ? (JSON.parse(raw) as Subtask[]) : [];
          const existingIds = new Set(existing.map((s) => s.id));
          const merged = [
            ...existing,
            ...subtasks
              .filter((s) => !existingIds.has(s.id))
              .map((s) => ({ ...s, taskId: task.id })),
          ];
          window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
      if (tagIds.length > 0) {
        try {
          const raw = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
          const links = raw ? (JSON.parse(raw) as TaskTagLink[]) : [];
          const existingKeys = new Set(links.map((l) => `${l.taskId}:${l.tagId}`));
          for (const tagId of tagIds) {
            if (!existingKeys.has(`${task.id}:${tagId}`)) {
              links.push({ taskId: task.id, tagId });
            }
          }
          window.localStorage.setItem(STORAGE_TASK_TAGS_KEY, JSON.stringify(links));
        } catch {
          // ignore
        }
      }
      return all;
    },
    async clearCompletedTasks(listId = "default") {
      const tasks = readTasks();
      const remainingInList = tasks
        .filter((item) => item.listId === listId && !item.completed)
        .map((item, idx) => ({ ...item, position: idx }));
      const other = tasks.filter((item) => item.listId !== listId);
      const all = [...other, ...remainingInList];
      writeTasks(all);
      return all;
    },
    async reorderTasks(listId, orderedIds) {
      const tasks = readTasks();
      const byId = new Map(tasks.map((item) => [item.id, item]));
      const now = Date.now();
      const reordered = orderedIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) throw new Error(`Task ${id} not found`);
        return { ...item, position, updatedAt: now };
      });
      const other = tasks.filter((item) => item.listId !== listId);
      const all = [...other, ...reordered];
      writeTasks(all);
      return all;
    },
    async moveTaskToList(taskId, targetListId) {
      const tasks = readTasks();
      const target = tasks.find((t) => t.id === taskId);
      if (!target) throw new Error(`Task ${taskId} not found`);
      const nextPos =
        tasks
          .filter((t) => t.listId === targetListId)
          .reduce((m, t) => Math.max(m, t.position), -1) + 1;
      const updated = tasks.map((t) =>
        t.id === taskId
          ? { ...t, listId: targetListId, position: nextPos, updatedAt: Date.now() }
          : t,
      );
      writeTasks(updated);
      return updated;
    },
    async listSubtasks(taskId) {
      try {
        const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
        const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
        const filtered = taskId ? subs.filter((s) => s.taskId === taskId) : subs;
        return filtered.sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
      } catch {
        return [];
      }
    },
    async createSubtask(input) {
      const title = input.title.trim().replace(/\s+/g, " ");
      if (!title) throw new Error("Subtask title cannot be empty");
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const siblingMax = subs
        .filter((s) => s.taskId === input.taskId)
        .reduce((acc, s) => Math.max(acc, s.position), -1);
      const now = Date.now();
      const created: Subtask = {
        id: crypto.randomUUID(),
        taskId: input.taskId,
        title,
        completed: false,
        position: siblingMax + 1,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify([...subs, created]));
      return created;
    },
    async updateSubtask(input) {
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const idx = subs.findIndex((s) => s.id === input.id);
      if (idx === -1) throw new Error(`Subtask ${input.id} not found`);
      const existing = subs[idx];
      if (!existing) throw new Error(`Subtask ${input.id} not found`);
      const now = Date.now();
      const nextTitle =
        input.title !== undefined ? input.title.trim().replace(/\s+/g, " ") : existing.title;
      if (!nextTitle) throw new Error("Subtask title cannot be empty");
      const nextCompleted = input.completed ?? existing.completed;
      const updated: Subtask = {
        ...existing,
        title: nextTitle,
        completed: nextCompleted,
        completedAt: nextCompleted ? (existing.completedAt ?? now) : null,
        updatedAt: now,
      };
      const nextSubs = [...subs];
      nextSubs[idx] = updated;
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify(nextSubs));
      return updated;
    },
    async toggleSubtask(id, completed) {
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const idx = subs.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error(`Subtask ${id} not found`);
      const existing = subs[idx];
      if (!existing) throw new Error(`Subtask ${id} not found`);
      const now = Date.now();
      const updated: Subtask = {
        ...existing,
        completed,
        completedAt: completed ? now : null,
        updatedAt: now,
      };
      const nextSubs = [...subs];
      nextSubs[idx] = updated;
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify(nextSubs));

      const prefs = readPrefs();
      if (!prefs.autoCompleteParentOnSubtasks) {
        return {
          subtask: updated,
          parentTask: null,
          parentAutoChanged: false,
          nextOccurrence: null,
        };
      }
      const siblings = nextSubs.filter((s) => s.taskId === updated.taskId);
      const allDone = siblings.length > 0 && siblings.every((s) => s.completed);
      const tasks = readTasks();
      const parent = tasks.find((t) => t.id === updated.taskId);
      if (parent && completed && allDone && !parent.completed) {
        const nextParent = { ...parent, completed: true, updatedAt: now };
        writeTasks(tasks.map((t) => (t.id === parent.id ? nextParent : t)));
        return {
          subtask: updated,
          parentTask: nextParent,
          parentAutoChanged: true,
          nextOccurrence: null,
        };
      }
      if (parent && !completed && parent.completed) {
        const nextParent = { ...parent, completed: false, updatedAt: now };
        writeTasks(tasks.map((t) => (t.id === parent.id ? nextParent : t)));
        return {
          subtask: updated,
          parentTask: nextParent,
          parentAutoChanged: true,
          nextOccurrence: null,
        };
      }
      return { subtask: updated, parentTask: null, parentAutoChanged: false, nextOccurrence: null };
    },
    async deleteSubtask(id) {
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const target = subs.find((s) => s.id === id);
      if (!target) throw new Error(`Subtask ${id} not found`);
      const rest = subs.filter((s) => s.id !== id);
      let pos = 0;
      const reindexed = rest.map((s) =>
        s.taskId === target.taskId ? { ...s, position: pos++ } : s,
      );
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify(reindexed));
      return target;
    },
    async restoreSubtask(subtask) {
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const targetPos = Math.max(0, subtask.position);
      const shifted = subs.map((s) =>
        s.taskId === subtask.taskId && s.position >= targetPos
          ? { ...s, position: s.position + 1 }
          : s,
      );
      const next = [...shifted, { ...subtask, position: targetPos, updatedAt: Date.now() }];
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify(next));
      return next
        .filter((s) => s.taskId === subtask.taskId)
        .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
    },
    async reorderSubtasks(input) {
      const raw = window.localStorage.getItem(STORAGE_SUBTASKS_KEY);
      const subs = raw ? (JSON.parse(raw) as Subtask[]) : [];
      const byId = new Map(subs.map((s) => [s.id, s]));
      const now = Date.now();
      const updated = input.orderedIds
        .map((id, idx) => {
          const item = byId.get(id);
          return item ? { ...item, position: idx, updatedAt: now } : null;
        })
        .filter((item): item is Subtask => item !== null);
      const others = subs.filter((s) => s.taskId !== input.taskId);
      window.localStorage.setItem(STORAGE_SUBTASKS_KEY, JSON.stringify([...others, ...updated]));
      return updated;
    },
    async listTags() {
      try {
        const raw = window.localStorage.getItem(STORAGE_TAGS_KEY);
        const tags = raw ? (JSON.parse(raw) as Tag[]) : [];
        const rawLinks = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
        const links = rawLinks ? (JSON.parse(rawLinks) as TaskTagLink[]) : [];
        const counts = new Map<string, number>();
        for (const l of links) {
          counts.set(l.tagId, (counts.get(l.tagId) ?? 0) + 1);
        }
        return tags
          .map((t) => ({ ...t, usageCount: counts.get(t.id) ?? 0 }))
          .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name));
      } catch {
        return [];
      }
    },
    async listTaskTags() {
      try {
        const raw = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
        return raw ? (JSON.parse(raw) as TaskTagLink[]) : [];
      } catch {
        return [];
      }
    },
    async createTag(input) {
      const name = input.name.trim().replace(/^#+/, "");
      if (!name || /\s/.test(name)) throw new Error("Invalid tag name");
      const raw = window.localStorage.getItem(STORAGE_TAGS_KEY);
      const tags = raw ? (JSON.parse(raw) as Tag[]) : [];
      if (tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`Tag #${name} already exists`);
      }
      const now = Date.now();
      const created: Tag = {
        id: crypto.randomUUID(),
        name,
        color: input.color ?? "sage",
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      window.localStorage.setItem(STORAGE_TAGS_KEY, JSON.stringify([...tags, created]));
      return created;
    },
    async updateTag(input) {
      const raw = window.localStorage.getItem(STORAGE_TAGS_KEY);
      const tags = raw ? (JSON.parse(raw) as Tag[]) : [];
      const idx = tags.findIndex((t) => t.id === input.id);
      if (idx === -1) throw new Error(`Tag ${input.id} not found`);
      const existing = tags[idx];
      if (!existing) throw new Error(`Tag ${input.id} not found`);
      const nextName = input.name ? input.name.trim().replace(/^#+/, "") : existing.name;
      if (tags.some((t) => t.id !== input.id && t.name.toLowerCase() === nextName.toLowerCase())) {
        throw new Error(`Tag #${nextName} already exists`);
      }
      const updated: Tag = {
        ...existing,
        name: nextName,
        color: input.color ?? existing.color,
        updatedAt: Date.now(),
      };
      const next = [...tags];
      next[idx] = updated;
      window.localStorage.setItem(STORAGE_TAGS_KEY, JSON.stringify(next));
      return updated;
    },
    async deleteTag(id) {
      const raw = window.localStorage.getItem(STORAGE_TAGS_KEY);
      const tags = raw ? (JSON.parse(raw) as Tag[]) : [];
      window.localStorage.setItem(
        STORAGE_TAGS_KEY,
        JSON.stringify(tags.filter((t) => t.id !== id)),
      );
      const rawLinks = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
      const links = rawLinks ? (JSON.parse(rawLinks) as TaskTagLink[]) : [];
      window.localStorage.setItem(
        STORAGE_TASK_TAGS_KEY,
        JSON.stringify(links.filter((l) => l.tagId !== id)),
      );
    },
    async setTaskTags(input) {
      const rawLinks = window.localStorage.getItem(STORAGE_TASK_TAGS_KEY);
      const links = rawLinks ? (JSON.parse(rawLinks) as TaskTagLink[]) : [];
      const kept = links.filter((l) => l.taskId !== input.taskId);
      const uniqueIds = [...new Set(input.tagIds)];
      const next = [...kept, ...uniqueIds.map((tagId) => ({ taskId: input.taskId, tagId }))];
      window.localStorage.setItem(STORAGE_TASK_TAGS_KEY, JSON.stringify(next));
      return next;
    },
    async getPreferences() {
      return readPrefs();
    },
    async updatePreferences(input) {
      const current = readPrefs();
      const nextTitle = input.listTitle !== undefined ? input.listTitle.trim() : current.listTitle;
      if (!nextTitle) throw new Error("List title cannot be empty");
      const next: AppPreferences = {
        ...current,
        ...input,
        listTitle: nextTitle,
        opacity: Math.min(1, Math.max(0.45, input.opacity ?? current.opacity)),
      };
      window.localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
      return next;
    },
    async getNotificationPermissionState() {
      return "granted";
    },
    async getNotificationDiagnostics() {
      return {
        status: "unknown",
        permissionState: "granted",
        windowsGlobalEnabled: null,
        windowsAppEnabled: null,
        restrictionReason: null,
        canOpenSystemSettings: false,
      };
    },
    async openSystemNotificationSettings() {},
    async getGlobalShortcutStatus() {
      const prefs = readPrefs();
      return {
        enabled: prefs.globalShortcutEnabled,
        shortcut: prefs.globalShortcut,
        registered: prefs.globalShortcutEnabled,
        conflict: false,
        error: null,
      };
    },
    async getQuickCaptureShortcutStatus() {
      const prefs = readPrefs();
      return {
        enabled: prefs.quickCaptureEnabled,
        shortcut: prefs.quickCaptureShortcut,
        registered: prefs.quickCaptureEnabled,
        conflict: false,
        error: null,
      };
    },
    async retryQuickCaptureShortcut() {
      const prefs = readPrefs();
      return {
        enabled: prefs.quickCaptureEnabled,
        shortcut: prefs.quickCaptureShortcut,
        registered: prefs.quickCaptureEnabled,
        conflict: false,
        error: null,
      };
    },
    async openQuickCapture() {
      // No-op in browser preview mode.
    },
    async hideQuickCapture() {
      // No-op in browser preview mode.
    },
    async setQuickCaptureHeight() {
      // No-op in browser preview mode.
    },
    async retryGlobalShortcut() {
      const prefs = readPrefs();
      return {
        enabled: prefs.globalShortcutEnabled,
        shortcut: prefs.globalShortcut,
        registered: prefs.globalShortcutEnabled,
        conflict: false,
        error: null,
      };
    },
    async sendTestNotification() {},
    async hideWindow() {},
    async openSettingsWindow() {},
    async getOnboardingState() {
      try {
        const raw = localStorage.getItem("dewdrop.preview.onboarding");
        if (raw) return JSON.parse(raw) as OnboardingState;
      } catch {
        // ignore storage errors in preview mode
      }
      return { status: "completed", version: 1, completedAt: Date.now(), updatedAt: Date.now() };
    },
    async completeOnboarding(input) {
      if (input.applyPreferences && input.preferences) {
        await this.updatePreferences(input.preferences);
      }
      const next: OnboardingState = {
        status: "completed",
        version: 1,
        completedAt: Date.now(),
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem("dewdrop.preview.onboarding", JSON.stringify(next));
      } catch {
        // ignore storage errors in preview mode
      }
      return next;
    },
    async skipOnboarding(replay = false) {
      const current = await this.getOnboardingState();
      if (replay && current.status !== "pending") {
        return current;
      }
      const next: OnboardingState = {
        status: "skipped",
        version: 1,
        completedAt: null,
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem("dewdrop.preview.onboarding", JSON.stringify(next));
      } catch {
        // ignore storage errors in preview mode
      }
      return next;
    },
    async openOnboardingWindow() {},
    async startWindowDrag() {},
    async exportBackupJson() {
      return "dewdrop-backup.json";
    },
    async exportBackupMarkdown() {
      return "dewdrop-tasks.md";
    },
    async pickAndPreviewBackup() {
      return null;
    },
    async clearPendingBackupSelection() {},
    async importBackupFile(_importToken, mode) {
      return {
        mode,
        listsImported: 0,
        tasksImported: 0,
        recoveryBackupPath: null,
      };
    },
    async getFocusState() {
      const prefs = readPrefs();
      const planned = prefs.focusDurationMinutes * 60_000;
      return {
        ...DEFAULT_FOCUS_SNAPSHOT,
        plannedDurationMs: planned,
        remainingMs: planned,
        sessionsBeforeLongBreak: prefs.sessionsBeforeLongBreak,
        serverTimeMs: Date.now(),
      };
    },
    async startFocus(input) {
      const prefs = readPrefs();
      const type = input?.sessionType ?? "focus";
      const mins =
        type === "shortBreak"
          ? prefs.shortBreakMinutes
          : type === "longBreak"
            ? prefs.longBreakMinutes
            : prefs.focusDurationMinutes;
      return {
        ...DEFAULT_FOCUS_SNAPSHOT,
        activeSessionId: crypto.randomUUID(),
        taskId: input?.taskId ?? null,
        taskTitle: input?.taskTitle ?? null,
        sessionType: type,
        status: "running",
        plannedDurationMs: mins * 60_000,
        remainingMs: mins * 60_000,
        sessionsBeforeLongBreak: prefs.sessionsBeforeLongBreak,
        serverTimeMs: Date.now(),
      };
    },
    async pauseFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, status: "paused", serverTimeMs: Date.now() };
    },
    async resumeFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, status: "running", serverTimeMs: Date.now() };
    },
    async restartFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, status: "running", serverTimeMs: Date.now() };
    },
    async skipFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, sessionType: "shortBreak", serverTimeMs: Date.now() };
    },
    async endFocus() {
      return { ...DEFAULT_FOCUS_SNAPSHOT, status: "idle", serverTimeMs: Date.now() };
    },
    async getStopwatchState() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, serverTimeMs: Date.now() };
    },
    async startStopwatch(input) {
      const task = readTasks().find((t) => t.id === input.taskId);
      return {
        ...DEFAULT_STOPWATCH_SNAPSHOT,
        activeEntryId: crypto.randomUUID(),
        taskId: input.taskId,
        taskTitle: task?.title ?? null,
        status: "running",
        startedAt: Date.now(),
        serverTimeMs: Date.now(),
      };
    },
    async pauseStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, status: "paused", serverTimeMs: Date.now() };
    },
    async resumeStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, status: "running", serverTimeMs: Date.now() };
    },
    async stopStopwatch() {
      return { ...DEFAULT_STOPWATCH_SNAPSHOT, status: "idle", serverTimeMs: Date.now() };
    },
    async listTaskTimeTotals() {
      return [];
    },
    async getTaskTimeHistory(taskId) {
      return {
        taskId,
        estimatedDurationMs: null,
        stopwatchMs: 0,
        manualMs: 0,
        focusMs: 0,
        totalMs: 0,
        entries: [],
      };
    },
    async addManualTimeEntry(input) {
      const now = Date.now();
      return {
        id: crypto.randomUUID(),
        taskId: input.taskId,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: input.startedAt ?? now - input.durationMs,
        endedAt: (input.startedAt ?? now - input.durationMs) + input.durationMs,
        durationMs: input.durationMs,
        pausedDurationMs: 0,
        status: "completed",
        notes: input.notes ?? null,
        lastStateChangeAt: now,
        createdAt: now,
        updatedAt: now,
      };
    },
    async updateTimeEntry(input) {
      const now = Date.now();
      return {
        id: input.id,
        taskId: null,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: input.startedAt ?? now,
        endedAt: now,
        durationMs: input.durationMs ?? 0,
        pausedDurationMs: 0,
        status: "completed",
        notes: input.clearNotes ? null : (input.notes ?? null),
        lastStateChangeAt: now,
        createdAt: now,
        updatedAt: now,
      };
    },
    async deleteTimeEntry(id) {
      const now = Date.now();
      return {
        id,
        taskId: null,
        taskTitleSnapshot: null,
        source: "manual",
        startedAt: now,
        endedAt: now,
        durationMs: 0,
        pausedDurationMs: 0,
        status: "completed",
        notes: null,
        lastStateChangeAt: now,
        createdAt: now,
        updatedAt: now,
      };
    },
    async restoreTimeEntry(entry) {
      return entry;
    },
    async setTaskEstimate(_taskId, estimateMs) {
      return estimateMs;
    },
  };
}

const tauriAdapter: DewdropAdapter = {
  listLists: () => invoke<TaskListModel[]>("list_lists"),
  createList: (input) => invoke<TaskListModel>("create_list", { input }),
  renameList: (input) => invoke<TaskListModel>("rename_list", { input }),
  deleteList: (id) => invoke<TaskListModel[]>("delete_list", { id }),
  listTasks: (listId?: string) => invoke<Task[]>("list_tasks", listId ? { listId } : {}),
  createTask: (input) => invoke<Task>("create_task", { input }),
  updateTask: (input) => invoke<UpdateTaskOutcome>("update_task", { input }),
  deleteTask: async (id) => {
    await invoke("delete_task", { id });
  },
  deleteFutureOccurrences: (id) => invoke<Task[]>("delete_future_occurrences", { id }),
  restoreTask: (task, subtasks, tagIds, attachments) =>
    invoke<Task[]>("restore_task", { task, subtasks, tagIds, attachments }),
  clearCompletedTasks: (listId) => invoke<Task[]>("clear_completed_tasks", { listId }),
  reorderTasks: (listId, orderedIds) => invoke<Task[]>("reorder_tasks", { listId, orderedIds }),
  moveTaskToList: (taskId, targetListId) =>
    invoke<Task[]>("move_task_to_list", { taskId, targetListId }),
  listSubtasks: (taskId) => invoke<Subtask[]>("list_subtasks", { taskId }),
  createSubtask: (input) => invoke<Subtask>("create_subtask", { input }),
  updateSubtask: (input) => invoke<Subtask>("update_subtask", { input }),
  toggleSubtask: (id, completed) =>
    invoke<ToggleSubtaskOutcome>("toggle_subtask", { id, completed }),
  deleteSubtask: (id) => invoke<Subtask>("delete_subtask", { id }),
  restoreSubtask: (subtask) => invoke<Subtask[]>("restore_subtask", { subtask }),
  reorderSubtasks: (input) => invoke<Subtask[]>("reorder_subtasks", { input }),
  listTags: () => invoke<Tag[]>("list_tags"),
  listTaskTags: () => invoke<TaskTagLink[]>("list_task_tags"),
  createTag: (input) => invoke<Tag>("create_tag", { input }),
  updateTag: (input) => invoke<Tag>("update_tag", { input }),
  deleteTag: async (id) => {
    await invoke("delete_tag", { id });
  },
  setTaskTags: (input) => invoke<TaskTagLink[]>("set_task_tags", { input }),
  getPreferences: () => invoke<AppPreferences>("get_preferences"),
  updatePreferences: (input) => invoke<AppPreferences>("update_preferences", { input }),
  getGlobalShortcutStatus: () => invoke<GlobalShortcutStatus>("get_global_shortcut_status"),
  retryGlobalShortcut: () => invoke<GlobalShortcutStatus>("retry_global_shortcut"),
  getQuickCaptureShortcutStatus: () =>
    invoke<GlobalShortcutStatus>("get_quick_capture_shortcut_status"),
  retryQuickCaptureShortcut: () => invoke<GlobalShortcutStatus>("retry_quick_capture_shortcut"),
  getNotificationPermissionState: () =>
    invoke<NotificationPermissionState>("get_notification_permission_state"),
  getNotificationDiagnostics: () => invoke<NotificationDiagnostics>("get_notification_diagnostics"),
  openSystemNotificationSettings: async () => {
    await invoke("open_system_notification_settings");
  },
  sendTestNotification: async () => {
    await invoke("send_test_notification");
  },
  hideWindow: async () => {
    await invoke("hide_window");
  },
  openSettingsWindow: async (widgetId, section) => {
    await invoke("open_settings_window", {
      widgetId: widgetId ?? null,
      section: section ?? null,
    });
  },
  getOnboardingState: () => invoke<OnboardingState>("get_onboarding_state"),
  completeOnboarding: (input) => invoke<OnboardingState>("complete_onboarding", { input }),
  skipOnboarding: (replay = false) => invoke<OnboardingState>("skip_onboarding", { replay }),
  openOnboardingWindow: async (replay = true) => {
    await invoke("open_onboarding_window", { replay });
  },
  openQuickCapture: async () => {
    await invoke("open_quick_capture");
  },
  hideQuickCapture: async (restoreFocus = true) => {
    await invoke("hide_quick_capture", { restoreFocus });
  },
  setQuickCaptureHeight: async (height) => {
    await invoke("set_quick_capture_height", { height });
  },
  startWindowDrag: () => getCurrentWindow().startDragging(),
  exportBackupJson: (includeBackgroundImages = false) =>
    invoke<string | null>("export_backup_json", { includeBackgroundImages }),
  exportBackupMarkdown: () => invoke<string | null>("export_backup_markdown"),
  pickAndPreviewBackup: () => invoke<BackupPreview | null>("pick_and_preview_backup"),
  clearPendingBackupSelection: () => invoke("clear_pending_backup_selection").then(() => undefined),
  importBackupFile: (importToken, mode, activateReminders = false) =>
    invoke<ImportSummary>("import_backup_file", { importToken, mode, activateReminders }),
  getFocusState: () => invoke<FocusTimerSnapshot>("get_focus_state"),
  startFocus: (input) => invoke<FocusTimerSnapshot>("start_focus", { input }),
  pauseFocus: () => invoke<FocusTimerSnapshot>("pause_focus"),
  resumeFocus: () => invoke<FocusTimerSnapshot>("resume_focus"),
  restartFocus: () => invoke<FocusTimerSnapshot>("restart_focus"),
  skipFocus: () => invoke<FocusTimerSnapshot>("skip_focus"),
  endFocus: () => invoke<FocusTimerSnapshot>("end_focus"),
  getStopwatchState: () => invoke<ActiveStopwatchSnapshot>("get_stopwatch_state"),
  startStopwatch: (input) => invoke<ActiveStopwatchSnapshot>("start_stopwatch", { input }),
  pauseStopwatch: () => invoke<ActiveStopwatchSnapshot>("pause_stopwatch"),
  resumeStopwatch: () => invoke<ActiveStopwatchSnapshot>("resume_stopwatch"),
  stopStopwatch: () => invoke<ActiveStopwatchSnapshot>("stop_stopwatch"),
  listTaskTimeTotals: () => invoke<TaskTimeTotal[]>("list_task_time_totals"),
  getTaskTimeHistory: (taskId) => invoke<TaskTimeHistory>("get_task_time_history", { taskId }),
  addManualTimeEntry: (input) => invoke<TimeEntry>("add_manual_time_entry", { input }),
  updateTimeEntry: (input) => invoke<TimeEntry>("update_time_entry", { input }),
  deleteTimeEntry: (id) => invoke<TimeEntry>("delete_time_entry", { id }),
  restoreTimeEntry: (entry) => invoke<TimeEntry>("restore_time_entry", { entry }),
  setTaskEstimate: (taskId, estimateMs) =>
    invoke<number | null>("set_task_estimate", { taskId, estimateMs }),
};

export function getDewdropAdapter(): DewdropAdapter {
  return isTauriRuntime() ? tauriAdapter : createLocalPreviewAdapter();
}
