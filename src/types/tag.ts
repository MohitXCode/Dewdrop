export type TagColor = "sage" | "ocean" | "lavender" | "rose" | "amber" | "sky" | "slate" | "coral";

export const TAG_COLORS: { value: TagColor; label: string; swatch: string }[] = [
  { value: "sage", label: "Sage", swatch: "#467A6B" },
  { value: "ocean", label: "Ocean", swatch: "#25788F" },
  { value: "lavender", label: "Lavender", swatch: "#7658A6" },
  { value: "rose", label: "Rose", swatch: "#B54D6C" },
  { value: "amber", label: "Amber", swatch: "#9A6B22" },
  { value: "sky", label: "Sky", swatch: "#3B6FA8" },
  { value: "slate", label: "Slate", swatch: "#596370" },
  { value: "coral", label: "Coral", swatch: "#C2594E" },
];

export interface Tag {
  id: string;
  name: string;
  color: TagColor;
  usageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface TaskTagLink {
  taskId: string;
  tagId: string;
}

export interface CreateTagInput {
  name: string;
  color?: TagColor;
}

export interface UpdateTagInput {
  id: string;
  name?: string;
  color?: TagColor;
}

export interface SetTaskTagsInput {
  taskId: string;
  tagIds: string[];
}
