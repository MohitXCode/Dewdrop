import { useState, type FormEvent } from "react";
import { ArrowLeft, Clock, Pencil, Plus, Timer, Trash2 } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { formatDurationCompact, parseDurationInput } from "@/utils/duration";

export function TimeHistoryPanel() {
  const taskId = useAppStore((s) => s.timeHistoryTaskId);
  const history = useAppStore((s) => s.timeHistory);
  const task = useAppStore((s) => s.tasks.find((t) => t.id === s.timeHistoryTaskId));
  const prefs = useAppStore((s) => s.preferences);
  const closeTimeHistory = useAppStore((s) => s.closeTimeHistory);
  const startStopwatch = useAppStore((s) => s.startStopwatch);
  const addManualTimeEntry = useAppStore((s) => s.addManualTimeEntry);
  const updateTimeEntry = useAppStore((s) => s.updateTimeEntry);
  const deleteTimeEntry = useAppStore((s) => s.deleteTimeEntry);
  const setTaskEstimate = useAppStore((s) => s.setTaskEstimate);

  const [estimateDraft, setEstimateDraft] = useState("");
  const [editingEstimate, setEditingEstimate] = useState(false);
  const [manualDuration, setManualDuration] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editDuration, setEditDuration] = useState("");
  const [editNotes, setEditNotes] = useState("");

  if (!taskId) return null;

  const totalMs = history?.totalMs ?? 0;
  const estimateMs = history?.estimatedDurationMs ?? null;
  const ratio = estimateMs && estimateMs > 0 ? totalMs / estimateMs : 0;
  const isOver = estimateMs !== null && totalMs > estimateMs;

  const handleSaveEstimate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = estimateDraft.trim();
    if (!trimmed) {
      await setTaskEstimate(taskId, null);
      setEditingEstimate(false);
      setFormError(null);
      return;
    }
    const ms = parseDurationInput(trimmed);
    if (!ms || ms < 60_000) {
      setFormError("Use formats like 15m, 1h, 1h 30m (min 1m).");
      return;
    }
    const ok = await setTaskEstimate(taskId, ms);
    if (ok) {
      setEditingEstimate(false);
      setFormError(null);
    }
  };

  const handleAddManual = async (e: FormEvent) => {
    e.preventDefault();
    const ms = parseDurationInput(manualDuration);
    if (!ms) {
      setFormError("Enter a valid duration like 30m or 1h 15m.");
      return;
    }
    const ok = await addManualTimeEntry({
      taskId,
      durationMs: ms,
      notes: manualNotes.trim() || undefined,
    });
    if (ok) {
      setManualDuration("");
      setManualNotes("");
      setFormError(null);
    }
  };

  const handleSaveEdit = async (id: string) => {
    const ms = parseDurationInput(editDuration);
    if (!ms) {
      setFormError("Enter a valid duration to save.");
      return;
    }
    const ok = await updateTimeEntry({
      id,
      durationMs: ms,
      notes: editNotes.trim() ? editNotes.trim() : undefined,
      clearNotes: !editNotes.trim(),
    });
    if (ok) {
      setEditingEntryId(null);
      setFormError(null);
    }
  };

  return (
    <section
      aria-label="Task time history"
      className="dewdrop-panel-enter dewdrop-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={closeTimeHistory}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Tasks
        </button>
        <button
          type="button"
          onClick={() => void startStopwatch(taskId, task?.title)}
          className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
        >
          <Clock className="h-3 w-3" aria-hidden="true" />
          Track
        </button>
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-2.5">
        <p className="line-clamp-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
          {task?.title || "Task"}
        </p>
        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[11.5px]">
          <span className="text-[var(--text-secondary)]">
            Total:{" "}
            <strong className="font-semibold text-[var(--text-primary)] tabular-nums">
              {formatDurationCompact(totalMs)}
            </strong>
          </span>
          {estimateMs !== null && !editingEstimate ? (
            <button
              type="button"
              onClick={() => {
                setEstimateDraft(formatDurationCompact(estimateMs));
                setEditingEstimate(true);
              }}
              className={`dewdrop-focus rounded px-1.5 py-0.5 text-[11px] font-medium ${
                isOver
                  ? "bg-[var(--danger-soft)] text-[var(--danger-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              Est: {formatDurationCompact(estimateMs)}
              {isOver ? " · Over" : ""}
            </button>
          ) : (
            !editingEstimate && (
              <button
                type="button"
                onClick={() => {
                  setEstimateDraft("");
                  setEditingEstimate(true);
                }}
                className="dewdrop-focus rounded px-1.5 py-0.5 text-[11px] text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
              >
                + Estimate
              </button>
            )
          )}
        </div>

        {prefs.showEstimateProgress && estimateMs !== null && (
          <div
            role="progressbar"
            aria-label="Time estimate progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(estimateMs / 60_000)}
            aria-valuenow={Math.round(totalMs / 60_000)}
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]"
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, Math.round(ratio * 100))}%`,
                backgroundColor: isOver ? "var(--danger-text)" : "var(--accent-primary)",
              }}
            />
          </div>
        )}

        {editingEstimate && (
          <form onSubmit={(e) => void handleSaveEstimate(e)} className="mt-2 flex gap-1.5">
            <input
              type="text"
              autoFocus
              aria-label="Estimated duration"
              placeholder="e.g. 1h 30m (empty removes)"
              value={estimateDraft}
              onChange={(e) => setEstimateDraft(e.target.value)}
              className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
            />
            <button
              type="submit"
              className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
            >
              Save
            </button>
          </form>
        )}

        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-[var(--text-muted)] tabular-nums">
          <span>Stopwatch: {formatDurationCompact(history?.stopwatchMs ?? 0)}</span>
          <span>Manual: {formatDurationCompact(history?.manualMs ?? 0)}</span>
          {prefs.includeFocusInTimeTotals && (
            <span>Focus: {formatDurationCompact(history?.focusMs ?? 0)}</span>
          )}
        </div>
      </div>

      {/* Add manual entry */}
      <form
        onSubmit={(e) => void handleAddManual(e)}
        className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-2"
      >
        <div className="flex gap-1.5">
          <input
            type="text"
            aria-label="Manual entry duration"
            placeholder="Add time (e.g. 30m)"
            value={manualDuration}
            onChange={(e) => setManualDuration(e.target.value)}
            className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
          />
          <button
            type="submit"
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Log
          </button>
        </div>
        <input
          type="text"
          aria-label="Manual entry note"
          placeholder="Optional note"
          value={manualNotes}
          onChange={(e) => setManualNotes(e.target.value)}
          className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
        />
      </form>

      {formError && (
        <p role="alert" className="px-1 text-[11px] text-[var(--danger-text)]">
          {formError}
        </p>
      )}

      {/* History list */}
      <div className="flex flex-col gap-1.5 pb-2">
        {(history?.entries ?? []).length === 0 ? (
          <p className="py-4 text-center text-[11.5px] text-[var(--text-muted)]">
            No time recorded yet.
          </p>
        ) : (
          history?.entries.map((entry) => {
            const isEditing = editingEntryId === entry.id;
            const dateLabel = new Date(entry.startedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            });
            return (
              <div
                key={`${entry.source}-${entry.id}`}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2.5 py-1.5 text-[11px]"
              >
                {isEditing ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-1">
                      <input
                        type="text"
                        aria-label="Edit duration"
                        value={editDuration}
                        onChange={(e) => setEditDuration(e.target.value)}
                        className="dewdrop-focus min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-input)] px-1.5 py-0.5 text-[11px] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(entry.id)}
                        className="rounded bg-[var(--accent-primary)] px-2 py-0.5 font-medium text-[var(--accent-contrast)]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEntryId(null)}
                        className="rounded px-1.5 py-0.5 text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                    <input
                      type="text"
                      aria-label="Edit note"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Optional note"
                      className="dewdrop-focus rounded border border-[var(--border-subtle)] bg-[var(--surface-input)] px-1.5 py-0.5 text-[11px] outline-none"
                    />
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {entry.source === "focus" ? (
                          <Timer
                            className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Clock
                            className="h-3 w-3 shrink-0 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                          {formatDurationCompact(entry.durationMs)}
                        </span>
                        <span className="capitalize text-[var(--text-muted)]">
                          {entry.source} · {dateLabel}
                        </span>
                      </div>
                      {entry.notes && (
                        <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-secondary)]">
                          {entry.notes}
                        </p>
                      )}
                    </div>
                    {entry.editable && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label="Edit entry"
                          onClick={() => {
                            setEditingEntryId(entry.id);
                            setEditDuration(formatDurationCompact(entry.durationMs));
                            setEditNotes(entry.notes ?? "");
                          }}
                          className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete entry"
                          onClick={() => void deleteTimeEntry(entry.id)}
                          className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
