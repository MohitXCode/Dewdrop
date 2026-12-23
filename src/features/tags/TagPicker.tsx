import { useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { TAG_COLORS } from "@/types/tag";

interface TagPickerProps {
  taskId: string;
  onClose?: () => void;
}

export function TagPicker({ taskId }: TagPickerProps) {
  const tags = useAppStore((state) => state.tags);
  const taskTags = useAppStore((state) => state.taskTags);
  const setTaskTags = useAppStore((state) => state.setTaskTags);
  const createTag = useAppStore((state) => state.createTag);

  const [query, setQuery] = useState("");

  const assignedSet = useMemo(
    () => new Set(taskTags.filter((l) => l.taskId === taskId).map((l) => l.tagId)),
    [taskTags, taskId],
  );

  const trimmed = query.trim().replace(/^#+/, "");
  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase();
    return tags.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [tags, trimmed]);

  const exactExists =
    trimmed.length > 0 && tags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase());

  const handleToggle = (tagId: string) => {
    const next = new Set(assignedSet);
    if (next.has(tagId)) next.delete(tagId);
    else next.add(tagId);
    void setTaskTags(taskId, [...next]);
  };

  const handleCreate = async () => {
    if (!trimmed || /\s/.test(trimmed)) return;
    const created = await createTag(trimmed);
    if (created) {
      await setTaskTags(taskId, [...assignedSet, created.id]);
      setQuery("");
    }
  };

  return (
    <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search or create tag..."
        aria-label="Search or create tag"
        autoFocus
        onKeyDown={(e) => {
          if (e.key === "Enter" && trimmed && !exactExists) {
            e.preventDefault();
            void handleCreate();
          }
        }}
        className="dewdrop-focus w-full rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
      />
      <div className="max-h-36 space-y-0.5 overflow-y-auto">
        {filtered.map((tag) => {
          const active = assignedSet.has(tag.id);
          const swatch = TAG_COLORS.find((c) => c.value === tag.color)?.swatch ?? "#467A6B";
          return (
            <button
              key={tag.id}
              type="button"
              role="checkbox"
              aria-checked={active}
              onClick={() => handleToggle(tag.id)}
              className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[11.5px] hover:bg-white/10"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: swatch }}
                />
                <span className="truncate">#{tag.name}</span>
              </span>
              {active && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
        {trimmed && !exactExists && !/\s/.test(trimmed) && (
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="dewdrop-focus flex w-full items-center gap-1.5 rounded bg-white/8 px-1.5 py-1 text-left text-[11.5px] hover:bg-white/15"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Create &ldquo;#{trimmed}&rdquo;
          </button>
        )}
        {filtered.length === 0 && !trimmed && (
          <p className="px-1.5 py-2 text-[11px] opacity-65">No tags yet. Type to create one.</p>
        )}
      </div>
    </div>
  );
}
