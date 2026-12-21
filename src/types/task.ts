export type TaskPriority = "none" | "low" | "medium" | "high";

export type RecurrenceKind = "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | "custom";

export interface RecurrenceRule {
  kind: RecurrenceKind;
  interval: number;
  weekdays: number[];
  endDate: string | null;
  maxOccurrences: number | null;
  completedCount: number;
}

export interface Task {
  id: string;
  listId: string;
  title: string;
  completed: boolean;
  priority: TaskPriority;
  dueDate: string | null;
  reminderAt: number | null;
  reminderFiredAt: number | null;
  recurrenceRule: RecurrenceRule | null;
  recurrenceSeriesId: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface CreateTaskInput {
  id?: string;
  listId?: string;
  title: string;
  priority?: TaskPriority;
  dueDate?: string | null;
  reminderAt?: number | null;
  recurrenceRule?: RecurrenceRule | null;
  tagNames?: string[];
  tagIds?: string[];
}

export interface UpdateTaskInput {
  id: string;
  title?: string;
  completed?: boolean;
  priority?: TaskPriority;
  dueDate?: string | null;
  clearDueDate?: boolean;
  reminderAt?: number | null;
  clearReminderAt?: boolean;
  recurrenceRule?: RecurrenceRule | null;
  clearRecurrenceRule?: boolean;
}

export interface UpdateTaskOutcome {
  task: Task;
  nextOccurrence: Task | null;
}
