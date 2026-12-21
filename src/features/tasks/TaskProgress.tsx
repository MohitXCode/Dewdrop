interface TaskProgressProps {
  completed: number;
  total: number;
  taskTitle: string;
}

export function TaskProgress({ completed, total, taskTitle }: TaskProgressProps) {
  if (total <= 0) return null;
  const percent = Math.round((completed / total) * 100);

  return (
    <div
      className="mt-1 flex items-center gap-2 pr-1"
      title={`${completed} of ${total} subtasks completed (${percent}%)`}
    >
      <div
        role="progressbar"
        aria-label={`Progress for ${taskTitle}: ${completed} of ${total} subtasks completed`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
        className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-[var(--border-subtle)]"
      >
        <div
          className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-[200ms] ease-[var(--motion-ease)]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="shrink-0 text-[10.5px] tabular-nums text-[var(--text-muted)]">
        {completed}/{total}
      </span>
    </div>
  );
}
