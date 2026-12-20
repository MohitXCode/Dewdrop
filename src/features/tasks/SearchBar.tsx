import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { appStore, useAppStore, type SearchFilter } from "@/stores/useAppStore";

const FILTER_OPTIONS: { id: SearchFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "completed", label: "Done" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "overdue", label: "Overdue" },
  { id: "high", label: "High" },
  { id: "recurring", label: "Recurring" },
];

export function SearchBar() {
  const isSearchOpen = useAppStore((state) => state.isSearchOpen);
  const searchQuery = useAppStore((state) => state.searchQuery);
  const searchFilter = useAppStore((state) => state.searchFilter);
  const openSearch = useAppStore((state) => state.openSearch);
  const closeSearch = useAppStore((state) => state.closeSearch);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const setSearchFilter = useAppStore((state) => state.setSearchFilter);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
        requestAnimationFrame(() => inputRef.current?.focus());
      } else if (event.key === "Escape" && appStore.getState().isSearchOpen) {
        event.preventDefault();
        closeSearch();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openSearch, closeSearch]);

  useEffect(() => {
    if (isSearchOpen) {
      inputRef.current?.focus();
    }
  }, [isSearchOpen]);

  if (!isSearchOpen) {
    return null;
  }

  return (
    <div
      role="search"
      aria-label="Search and filter tasks"
      className="dewdrop-panel-enter px-4 pb-2"
    >
      <div className="dewdrop-surface flex items-center gap-2 px-2.5 py-1.5 focus-within:border-[var(--accent-primary)]">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          aria-label="Search tasks"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search all lists..."
          className="w-full bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        <button
          type="button"
          aria-label="Close search"
          onClick={closeSearch}
          className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-1.5 flex flex-wrap gap-1">
        {FILTER_OPTIONS.map((opt) => {
          const active = searchFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSearchFilter(opt.id)}
              className={`dewdrop-focus rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
