import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";

export function TaskComposer() {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const addTask = useAppStore((state) => state.addTask);

  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const created = await addTask(title);
    if (created) {
      setTitle("");
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setTitle("");
      inputRef.current?.blur();
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="px-4 pb-2.5">
      <label htmlFor="new-task-input" className="sr-only">
        Add a new task
      </label>
      <div className="dewdrop-surface flex items-center gap-2 px-3 py-2 transition-colors duration-[var(--motion-hover)] focus-within:border-[var(--accent-primary)]">
        <Plus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id="new-task-input"
          ref={inputRef}
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={280}
          placeholder="Add a task..."
          className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
      </div>
    </form>
  );
}
