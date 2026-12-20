export interface Task {
  id: string;
  title: string;
  completed: boolean;
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface CreateTaskInput {
  title: string;
}

export interface UpdateTaskInput {
  id: string;
  title?: string;
  completed?: boolean;
}
