export type AttachmentKind = "url" | "file" | "folder";

export interface TaskAttachment {
  id: string;
  taskId: string;
  kind: AttachmentKind;
  title: string;
  target: string;
  position: number;
  createdAt: number;
  updatedAt: number;
  exists: boolean;
  unsafeToOpen: boolean;
}

export interface TaskAttachmentCount {
  taskId: string;
  count: number;
}
