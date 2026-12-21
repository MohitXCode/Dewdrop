import { memo, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { Check, GripVertical, Trash2 } from "lucide-react";
import { appStore } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";

interface SubtaskItemProps {
  subtask: Subtask;
  searchQuery?: string;
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStartSubtask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDragOverSubtask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDropSubtask: (id: string, event: DragEvent<HTMLLIElement>) => void;
  onDragEndSubtask: () => void;
}

function renderHighlightedTitle(title: string, query: string) {
  const q = query.trim();
  if (!q) return title;
  const idx = title.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return title;
  return (
    <>
      {title.slice(0, idx)}
      <mark className="rounded-[2px] bg-[var(--accent-soft)] px-0.5 text-[var(--text-primary)]">
        {title.slice(idx, idx + q.length)}
      </mark>
      {title.slice(idx + q.length)}
    </>
  );
}

export const SubtaskItem = memo(function SubtaskItem({
  subtask,
  searchQuery = "",
  isDragging,
  isDropTarget,
  onDragStartSubtask,
  onDragOverSubtask,
  onDropSubtask,
  onDragEndSubtask,
}: SubtaskItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(subtask.title);

  const commitEdit = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(subtask.title);
      setIsEditing(false);
      return;
    }
    if (trimmed !== subtask.title) {
      await appStore.getState().renameSubtask(subtask.id, trimmed);
    }
    setIsEditing(false);
  };

  const handleEditSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void commitEdit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    event.stopPropagation();
    if (isEditing || !event.altKey) return;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      void appStore.getState().moveSubtask(subtask.taskId, subtask.id, "up");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      void appStore.getState().moveSubtask(subtask.taskId, subtask.id, "down");
    }
  };

  return (
    <li
      draggable={!isEditing}
      onDragStart={(e) => {
        e.stopPropagation();
        onDragStartSubtask(subtask.id, e);
      }}
      onDragOver={(e) => {
        e.stopPropagation();
        onDragOverSubtask(subtask.id, e);
      }}
      onDrop={(e) => {
        e.stopPropagation();
        onDropSubtask(subtask.id, e);
      }}
      onDragEnd={(e) => {
        e.stopPropagation();
        onDragEndSubtask();
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      aria-label={`Subtask: ${subtask.title}${subtask.completed ? ", completed" : ""}`}
      className={`dewdrop-focus group/sub relative flex items-start gap-2 rounded-[var(--radius-sm)] py-[3px] pr-1 pl-1 transition-colors hover:bg-[var(--surface-hover)] ${
        isDragging ? "opacity-45" : "opacity-100"
      } ${isDropTarget ? "ring-1 ring-[var(--accent-primary)] bg-[var(--accent-soft)]" : ""}`}
    >
      <span
        aria-hidden="true"
        title="Drag to reorder subtask (or Alt+Up / Alt+Down)"
        className="pointer-events-none absolute top-[5px] -left-2 flex w-2.5 items-center justify-center text-[var(--text-muted)] opacity-0 transition-opacity group-hover/sub:opacity-70 group-focus-within/sub:opacity-70"
      >
        <GripVertical className="h-2.5 w-2.5" />
      </span>

      <button
        type="button"
        role="checkbox"
        aria-checked={subtask.completed}
        aria-label={
          subtask.completed
            ? `Mark subtask "${subtask.title}" incomplete`
            : `Complete subtask "${subtask.title}"`
        }
        onClick={() => void appStore.getState().toggleSubtask(subtask.id)}
        className={`dewdrop-focus mt-[2px] flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border transition-all duration-[var(--motion-hover)] ${
          subtask.completed
            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
            : "border-[var(--border-strong)] hover:border-[var(--accent-primary)]"
        }`}
      >
        {subtask.completed && <Check className="h-2.5 w-2.5" strokeWidth={2.75} />}
      </button>

      <div className="min-w-0 flex-1">
        {isEditing ? (
          <form onSubmit={handleEditSubmit} className="w-full">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={() => void commitEdit()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Escape") {
                  setDraftTitle(subtask.title);
                  setIsEditing(false);
                }
              }}
              aria-label="Edit subtask title"
              maxLength={280}
              autoFocus
              className="w-full rounded-[4px] bg-[var(--surface-elevated)] px-1 text-[12px] leading-[1.4] text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
            />
          </form>
        ) : (
          <span
            onDoubleClick={() => {
              setDraftTitle(subtask.title);
              setIsEditing(true);
            }}
            className={`block break-words text-[12px] leading-[1.4] transition-colors ${
              subtask.completed
                ? "text-[var(--text-completed)] line-through"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {renderHighlightedTitle(subtask.title, searchQuery)}
          </span>
        )}
      </div>

      {!isEditing && (
        <button
          type="button"
          onClick={() => void appStore.getState().removeSubtask(subtask.id)}
          aria-label={`Delete subtask "${subtask.title}"`}
          className="dewdrop-focus absolute top-[3px] right-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] bg-[var(--surface-elevated)]/95 text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--danger-text)] focus:opacity-100 group-hover/sub:opacity-100"
        >
          <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      )}
    </li>
  );
});
