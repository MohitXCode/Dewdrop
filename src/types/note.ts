export type NoteColorPreset =
  | "sage"
  | "yellow"
  | "peach"
  | "blush"
  | "lavender"
  | "sky"
  | "mint"
  | "warm_gray"
  | "charcoal"
  | "inherit";

export type NoteFontSize = "sm" | "md" | "lg";

export type NoteBlockType = "paragraph" | "bullet" | "numbered" | "checklist";

export interface NoteSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  checked?: boolean;
  spans: NoteSpan[];
}

export interface NoteDocument {
  version: 1;
  blocks: NoteBlock[];
}

import type { BackgroundConfig } from "@/types/background";
import type { WindowMode } from "@/types/widget";

export interface StickyNote {
  id: string;
  windowLabel: string;
  title: string;
  contentJson: string;
  contentText: string;
  contentFormatVersion: number;
  colorPreset: NoteColorPreset;
  themeOverride: "light" | "dark" | "system" | null;
  fontSize: NoteFontSize;
  opacity: number;
  backgroundConfig?: BackgroundConfig | null;
  alwaysOnTop: boolean;
  windowMode?: WindowMode;
  clickThrough?: boolean;
  posX: number | null;
  posY: number | null;
  logicalWidth: number;
  logicalHeight: number;
  visible: boolean;
  restoreOnStartup: boolean;
  archived: boolean;
  deletedAt: number | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface StickyNoteSummary {
  id: string;
  windowLabel: string;
  title: string;
  preview: string;
  colorPreset: NoteColorPreset;
  themeOverride: "light" | "dark" | "system" | null;
  alwaysOnTop: boolean;
  windowMode?: WindowMode;
  clickThrough?: boolean;
  visible: boolean;
  restoreOnStartup: boolean;
  archived: boolean;
  deletedAt: number | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export type NoteListFilter = "all" | "open" | "pinned" | "archived" | "deleted";
export type NoteSortOption = "updated" | "created" | "title";

export interface ListNotesPage {
  items: StickyNoteSummary[];
  totalCount: number;
  hasMore: boolean;
}
