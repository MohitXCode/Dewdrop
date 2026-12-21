import { useMemo, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { TAG_COLORS, type Tag, type TagColor } from "@/types/tag";

export function TagManager() {
  const tags = useAppStore((state) => state.tags);
  const createTag = useAppStore((state) => state.createTag);
  const updateTag = useAppStore((state) => state.updateTag);
  const deleteTag = useAppStore((state) => state.deleteTag);

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<TagColor>("sage");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Tag | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().replace(/^#+/, "").toLowerCase();
    return tags.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [tags, search]);

  const handleCreate = async () => {
    const trimmed = newName.trim().replace(/^#+/, "");
    if (!trimmed) return;
    const created = await createTag(trimmed, newColor);
    if (created) setNewName("");
  };

  const commitRename = async (tag: Tag) => {
    const trimmed = draftName.trim().replace(/^#+/, "");
    if (!trimmed || trimmed === tag.name) {
      setEditingId(null);
      return;
    }
    const ok = await updateTag(tag.id, trimmed);
    if (ok) setEditingId(null);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleCreate();
            }
          }}
          placeholder="New tag (e.g. work)"
          aria-label="New tag name"
          maxLength={32}
          className="dewdrop-focus min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        <button
          type="button"
          onClick={() => void handleCreate()}
          aria-label="Create tag"
          className="dewdrop-focus inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          Add
        </button>
      </div>

      <div className="flex items-center gap-1" role="group" aria-label="New tag color">
        {TAG_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            title={c.label}
            aria-label={`${c.label} color`}
            aria-pressed={newColor === c.value}
            onClick={() => setNewColor(c.value)}
            style={{ backgroundColor: c.swatch }}
            className={`dewdrop-focus h-4 w-4 rounded-full transition-transform ${
              newColor === c.value
                ? "scale-110 ring-2 ring-[var(--text-primary)]"
                : "opacity-75 hover:opacity-100"
            }`}
          />
        ))}
      </div>

      {tags.length > 4 && (
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter tags..."
          aria-label="Filter tags"
          className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-transparent px-2 py-1 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      )}

      {confirmDelete && (
        <div
          role="alertdialog"
          aria-label="Confirm delete tag"
          className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] p-2 text-[11.5px]"
        >
          <p className="text-[var(--text-primary)]">
            Remove <strong>#{confirmDelete.name}</strong> from {confirmDelete.usageCount}{" "}
            {confirmDelete.usageCount === 1 ? "task" : "tasks"}? Your tasks will be kept.
          </p>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="dewdrop-focus rounded px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteTag(confirmDelete.id);
                setConfirmDelete(null);
              }}
              className="dewdrop-focus rounded bg-[var(--danger-soft)] px-2 py-0.5 font-medium text-[var(--danger-text)]"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="py-1 text-[11.5px] text-[var(--text-muted)]">No tags created yet.</p>
      ) : (
        <ul className="max-h-44 space-y-1 overflow-y-auto" aria-label="Existing tags">
          {filtered.map((tag) => {
            const swatch = TAG_COLORS.find((c) => c.value === tag.color)?.swatch ?? "#467A6B";
            return (
              <li
                key={tag.id}
                className="flex items-center justify-between gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-1 hover:bg-[var(--surface-hover)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <button
                    type="button"
                    title="Cycle tag color"
                    aria-label={`Change color for #${tag.name}`}
                    onClick={() => {
                      const idx = TAG_COLORS.findIndex((c) => c.value === tag.color);
                      const next = TAG_COLORS[(idx + 1) % TAG_COLORS.length]?.value ?? "sage";
                      void updateTag(tag.id, undefined, next);
                    }}
                    style={{ backgroundColor: swatch }}
                    className="dewdrop-focus h-3 w-3 shrink-0 rounded-full"
                  />
                  {editingId === tag.id ? (
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename(tag);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      autoFocus
                      aria-label={`Rename #${tag.name}`}
                      className="min-w-0 flex-1 rounded bg-[var(--surface-elevated)] px-1 text-[12px] text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
                    />
                  ) : (
                    <span className="truncate text-[12px] text-[var(--text-primary)]">
                      #{tag.name}
                    </span>
                  )}
                  <span className="shrink-0 text-[10.5px] tabular-nums text-[var(--text-muted)]">
                    {tag.usageCount}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  {editingId === tag.id ? (
                    <>
                      <button
                        type="button"
                        aria-label="Save tag name"
                        onClick={() => void commitRename(tag)}
                        className="dewdrop-focus rounded p-0.5 text-[var(--accent-primary)]"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel rename"
                        onClick={() => setEditingId(null)}
                        className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)]"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label={`Rename #${tag.name}`}
                        onClick={() => {
                          setDraftName(tag.name);
                          setEditingId(tag.id);
                        }}
                        className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete #${tag.name}`}
                        onClick={() => setConfirmDelete(tag)}
                        className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--danger-text)]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
