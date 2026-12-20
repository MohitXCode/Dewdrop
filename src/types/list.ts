export interface TaskListModel {
  id: string;
  name: string;
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface CreateListInput {
  name: string;
}

export interface RenameListInput {
  id: string;
  name: string;
}
