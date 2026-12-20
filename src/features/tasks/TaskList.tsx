import { Droplet, X } from "lucide-react";
import { TaskItem } from "@/features/tasks/TaskItem";
import { useAppStore } from "@/stores/useAppStore";

export function TaskList() {
  const tasks = useAppStore((state) => state.tasks);
  const isLoading = useAppStore((state) => state.isLoading);
  const error = useAppStore((state) => state.error);
  const clearError = useAppStore((state) => state.clearError);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <p className="text-sm text-[var(--text-muted)]">Loading tasks...</p>
      </div>
    );
  }

  return (
    <div className="dewdrop-scroll flex-1 overflow-y-auto px-2.5 pb-3">
      {error && (
        <div
          role="alert"
          className="mx-1 mb-2 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-text)]"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={clearError}
            className="dewdrop-focus rounded p-0.5 hover:opacity-80"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2 px-6 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Droplet className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-[var(--text-primary)]">Clear sky</p>
          <p className="text-xs text-[var(--text-muted)]">
            Add a task above to keep your day in focus.
          </p>
        </div>
      ) : (
        <ul aria-label="Task list" className="space-y-0.5">
          {tasks.map((task, index) => (
            <TaskItem
              key={task.id}
              task={task}
              isFirst={index === 0}
              isLast={index === tasks.length - 1}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
