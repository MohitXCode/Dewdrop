import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { appStore } from "@/stores/useAppStore";

interface SubtaskComposerProps {
  taskId: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}

export function SubtaskComposer({ taskId, autoFocus = false, onCancel }: SubtaskComposerProps) {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const ok = await appStore.getState().addSubtask(taskId, trimmed);
    if (ok) {
      setTitle("");
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      setTitle("");
      onCancel?.();
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-1 transition-colors hover:bg-[var(--surface-hover)] focus-within:bg-[var(--surface-hover)]"
    >
      <Plus className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Add subtask..."
        aria-label="Add subtask"
        maxLength={280}
        className="dewdrop-focus w-full min-w-0 rounded bg-transparent text-[12px] leading-[1.4] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
      />
    </form>
  );
}
