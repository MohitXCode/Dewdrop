import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Archive,
  Copy,
  Eye,
  EyeOff,
  Pin,
  Plus,
  RotateCcw,
  Search,
  StickyNote as StickyNoteIcon,
  Trash2,
} from "lucide-react";
import { NOTE_PRESETS } from "@/features/notes/noteColors";
import { isTauriRuntime } from "@/services/dewdropService";
import type { NoteListFilter, NoteSortOption, StickyNoteSummary } from "@/types/note";

export function NotesManagerSection() {
  const [notes, setNotes] = useState<StickyNoteSummary[]>([]);
  const [filter, setFilter] = useState<NoteListFilter>("all");
  const [sort, setSort] = useState<NoteSortOption>("updated");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmPermDeleteId, setConfirmPermDeleteId] = useState<string | null>(null);
  const [lastDeletedId, setLastDeletedId] = useState<string | null>(null);

  const loadNotes = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const data = await invoke<StickyNoteSummary[]>("list_notes", {
        query: { filter, sort, search: search.trim() || undefined },
      });
      setNotes(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [filter, sort, search]);

  useEffect(() => {
    const id = window.setTimeout(() => void loadNotes(), 80);
    return () => window.clearTimeout(id);
  }, [loadNotes]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen("dewdrop://notes-changed", () => void loadNotes()).then((fn) => {
      if (!active) fn();
      else unlisten = fn;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [loadNotes]);

  const callAction = async (cmd: string, args: Record<string, unknown> = {}) => {
    if (!isTauriRuntime()) return;
    try {
      await invoke(cmd, args);
      await loadNotes();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div role="tabpanel" aria-label="Notes settings" className="space-y-3">
      <div className="dewdrop-surface space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <StickyNoteIcon className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Sticky Notes ({notes.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => void callAction("create_note", { input: { visible: true } })}
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1.5 left-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="search"
            aria-label="Search notes"
            placeholder="Search notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] py-1 pr-2 pl-7 text-[11.5px] text-[var(--text-primary)]"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {(
            [
              ["all", "All"],
              ["open", "Open"],
              ["pinned", "Pinned"],
              ["archived", "Archived"],
              ["deleted", "Deleted"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded px-2 py-0.5 text-[10.5px] font-medium ${
                filter === id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
              }`}
            >
              {label}
            </button>
          ))}
          <select
            aria-label="Sort notes"
            value={sort}
            onChange={(e) => setSort(e.target.value as NoteSortOption)}
            className="ml-auto rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[10.5px]"
          >
            <option value="updated">Recent</option>
            <option value="created">Created</option>
            <option value="title">A–Z</option>
          </select>
        </div>
      </div>

      {lastDeletedId && (
        <div className="dewdrop-surface flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
          <span>Note moved to Recently Deleted.</span>
          <button
            type="button"
            onClick={() => {
              const id = lastDeletedId;
              setLastDeletedId(null);
              void callAction("restore_note", { id });
            }}
            className="font-semibold text-[var(--accent-primary)] underline"
          >
            Undo
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {!isTauriRuntime() ? (
        <p className="dewdrop-surface p-3 text-[11.5px] text-[var(--text-muted)]">
          Sticky notes are available in the native Dewdrop Windows app.
        </p>
      ) : notes.length === 0 ? (
        <p className="dewdrop-surface p-4 text-center text-[11.5px] text-[var(--text-muted)]">
          No notes found.
        </p>
      ) : (
        <div className="space-y-2">
          {notes.map((n) => {
            const swatch = (NOTE_PRESETS[n.colorPreset] ?? NOTE_PRESETS.sage).light.swatch;
            return (
              <div key={n.id} className="dewdrop-surface space-y-1.5 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span
                      className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: swatch }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                          {n.title || "Untitled note"}
                        </span>
                        {n.alwaysOnTop && (
                          <Pin className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {n.preview || "Empty note"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {n.deletedAt || n.archived ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Restore ${n.title || "note"}`}
                          onClick={() => void callAction("restore_note", { id: n.id })}
                          className="rounded p-1 text-[var(--accent-primary)] hover:bg-[var(--surface-hover)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete permanently ${n.title || "note"}`}
                          onClick={() => setConfirmPermDeleteId(n.id)}
                          className="rounded p-1 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          aria-label={n.visible ? "Hide note" : "Show note"}
                          onClick={() =>
                            void callAction(n.visible ? "hide_note" : "show_note", { id: n.id })
                          }
                          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                        >
                          {n.visible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label="Duplicate note"
                          onClick={() => void callAction("duplicate_note", { id: n.id })}
                          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Archive note"
                          onClick={() =>
                            void callAction("update_note", {
                              input: { id: n.id, archived: true },
                            })
                          }
                          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete note"
                          onClick={() => {
                            setLastDeletedId(n.id);
                            void callAction("soft_delete_note", { id: n.id });
                          }}
                          className="rounded p-1 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {confirmPermDeleteId === n.id && (
                  <div className="flex items-center justify-between gap-2 rounded bg-[var(--danger-soft)] px-2 py-1 text-[10.5px]">
                    <span className="text-[var(--danger-text)]">Delete permanently?</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmPermDeleteId(null);
                          void callAction("delete_note_permanently", { id: n.id });
                        }}
                        className="rounded bg-[var(--danger-text)] px-2 py-0.5 font-semibold text-white"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPermDeleteId(null)}
                        className="rounded px-1.5 py-0.5 text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
