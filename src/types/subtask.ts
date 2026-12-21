import type { Task } from "@/types/task";

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  position: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface CreateSubtaskInput {
  taskId: string;
  title: string;
}

export interface UpdateSubtaskInput {
  id: string;
  title?: string;
  completed?: boolean;
}

export interface ReorderSubtasksInput {
  taskId: string;
  orderedIds: string[];
}

export interface ToggleSubtaskOutcome {
  subtask: Subtask;
  parentTask: Task | null;
  parentAutoChanged: boolean;
  nextOccurrence: Task | null;
}
