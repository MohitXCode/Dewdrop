export interface BackupPreview {
  importToken: string;
  schemaVersion: number;
  exportedAt: number;
  listCount: number;
  taskCount: number;
  reminderCount: number;
  hasPreferences: boolean;
}

export type ImportMode = "merge" | "replace";

export interface ImportSummary {
  mode: ImportMode;
  listsImported: number;
  tasksImported: number;
  recoveryBackupPath: string | null;
}
