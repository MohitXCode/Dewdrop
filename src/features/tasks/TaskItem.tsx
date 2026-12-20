import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useAppStore } from "@/stores/useAppStore";
import type { Task } from "@/types/task";

interface TaskItemProps {
  task: Task;
  isFirst: boolean;
  isLast: boolean;
}

export function TaskItem({ task, isFirst, isLast }: TaskItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);

  const toggleTask = useAppStore((state) => state.toggleTask);
  const renameTask = useAppStore((state) => state.renameTask);
  const removeTask = useAppStore((state) => state.removeTask);
  const moveTask = useAppStore((state) => state.moveTask);

  const startEditing = () => {
    setDraftTitle(task.title);
    setIsEditing(true);
  };

  const commitEdit = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(task.title);
      setIsEditing(false);
      return;
    }
    if (trimmed !== task.title) {
      await renameTask(task.id, trimmed);
    }
    setIsEditing(false);
  };

  const handleEditSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void commitEdit();
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setDraftTitle(task.title);
      setIsEditing(false);
    }
  };

  return (
    <li className="group flex items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 transition-colors hover:bg-[var(--surface-hover)]">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        aria-label={
          task.completed ? `Mark "${task.title}" as incomplete` : `Complete "${task.title}"`
        }
        onClick={() => void toggleTask(task.id)}
        className={`dewdrop-focus flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
          task.completed
            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
            : "border-[var(--border-strong)] bg-transparent hover:border-[var(--accent-primary)]"
        }`}
      >
        {task.completed && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
      </button>

      {isEditing ? (
        <form onSubmit={handleEditSubmit} className="min-w-0 flex-1">
          <input
            aria-label={`Edit "${task.title}"`}
            type="text"
            autoFocus
            value={draftTitle}
            maxLength={280}
            onChange={(event) => setDraftTitle(event.target.value)}
            onBlur={() => void commitEdit()}
            onKeyDown={handleEditKeyDown}
            className="w-full rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-sm text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
          />
        </form>
      ) : (
        <span
          onDoubleClick={startEditing}
          className={`min-w-0 flex-1 break-words text-sm leading-snug ${
            task.completed ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"
          }`}
        >
          {task.title}
        </span>
      )}

      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton
          label={`Move "${task.title}" up`}
          disabled={isFirst}
          onClick={() => void moveTask(task.id, "up")}
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton
          label={`Move "${task.title}" down`}
          disabled={isLast}
          onClick={() => void moveTask(task.id, "down")}
        >
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton label={`Edit "${task.title}"`} onClick={startEditing}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton
          label={`Delete "${task.title}"`}
          onClick={() => void removeTask(task.id)}
          className="hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}
