import { Plus } from "lucide-react";
import { TAG_COLORS, type Tag } from "@/types/tag";

export interface AutocompleteOption {
  kind: "existing" | "create";
  name: string;
  tag?: Tag;
}

interface TagAutocompleteProps {
  options: AutocompleteOption[];
  highlightedIndex: number;
  onSelect: (option: AutocompleteOption) => void;
}

export function TagAutocomplete({ options, highlightedIndex, onSelect }: TagAutocompleteProps) {
  if (options.length === 0) return null;

  return (
    <ul
      role="listbox"
      aria-label="Tag suggestions"
      style={{ backgroundColor: "rgb(var(--surface-canvas-rgb))" }}
      className="dewdrop-panel-enter mt-1.5 max-h-40 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-strong)] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.18)]"
    >
      {options.map((opt, idx) => {
        const active = idx === highlightedIndex;
        const swatch =
          opt.kind === "existing" && opt.tag
            ? (TAG_COLORS.find((c) => c.value === opt.tag?.color)?.swatch ?? "#467A6B")
            : undefined;
        return (
          <li
            key={opt.kind === "existing" ? (opt.tag?.id ?? opt.name) : `create:${opt.name}`}
            role="option"
            aria-selected={active}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(opt);
            }}
            className={`flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-[12px] ${
              active
                ? "bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {opt.kind === "existing" ? (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: swatch }}
                />
              ) : (
                <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {opt.kind === "existing" ? `#${opt.name}` : `Create "#${opt.name}"`}
              </span>
            </span>
            {opt.kind === "existing" && opt.tag && (
              <span className="shrink-0 text-[10px] tabular-nums text-[var(--text-muted)]">
                {opt.tag.usageCount}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
