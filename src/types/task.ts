export type TaskPriority = "none" | "low" | "medium" | "high";

export interface Task {
  id: string;
  listId: string;
  title: string;
  completed: boolean;
  priority: TaskPriority;
  dueDate: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface CreateTaskInput {
  listId?: string;
  title: string;
  priority?: TaskPriority;
  dueDate?: string | null;
}

export interface UpdateTaskInput {
  id: string;
  title?: string;
  completed?: boolean;
  priority?: TaskPriority;
  dueDate?: string | null;
  clearDueDate?: boolean;
}
