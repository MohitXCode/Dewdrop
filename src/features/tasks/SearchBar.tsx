import { useEffect, useRef, useState } from "react";
import { Filter, Search, X } from "lucide-react";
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
  const tags = useAppStore((state) => state.tags);
  const searchTagIds = useAppStore((state) => state.searchTagIds);
  const searchTagMatchMode = useAppStore((state) => state.searchTagMatchMode);
  const searchUntaggedOnly = useAppStore((state) => state.searchUntaggedOnly);
  const searchHasSubtasksOnly = useAppStore((state) => state.searchHasSubtasksOnly);
  const openSearch = useAppStore((state) => state.openSearch);
  const closeSearch = useAppStore((state) => state.closeSearch);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const setSearchFilter = useAppStore((state) => state.setSearchFilter);
  const toggleSearchTag = useAppStore((state) => state.toggleSearchTag);
  const setSearchTagMatchMode = useAppStore((state) => state.setSearchTagMatchMode);
  const setSearchUntaggedOnly = useAppStore((state) => state.setSearchUntaggedOnly);
  const setSearchHasSubtasksOnly = useAppStore((state) => state.setSearchHasSubtasksOnly);
  const clearSearchFilters = useAppStore((state) => state.clearSearchFilters);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasSearchOpenRef = useRef(isSearchOpen);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        if (!appStore.getState().isSearchOpen) {
          previousFocusRef.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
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
    const wasOpen = wasSearchOpenRef.current;
    wasSearchOpenRef.current = isSearchOpen;
    if (isSearchOpen) {
      if (!wasOpen && !previousFocusRef.current && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      inputRef.current?.focus();
    } else if (wasOpen) {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      } else {
        const composer = document.querySelector<HTMLElement>("#new-task-input");
        composer?.focus();
      }
    }
  }, [isSearchOpen]);

  if (!isSearchOpen) {
    return null;
  }

  const hasActiveFilters =
    searchFilter !== "all" ||
    searchTagIds.length > 0 ||
    searchUntaggedOnly ||
    searchHasSubtasksOnly ||
    searchQuery.trim().length > 0;

  return (
    <div
      role="search"
      aria-label="Search and filter tasks"
      className="dewdrop-panel-enter px-4 pb-2"
    >
      <div className="dewdrop-surface flex items-center gap-1.5 px-2.5 py-1.5 focus-within:border-[var(--accent-primary)]">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          aria-label="Search tasks"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search tasks or #tags..."
          className="dewdrop-focus w-full min-w-0 rounded bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        <button
          type="button"
          aria-label="Toggle advanced filters"
          aria-expanded={showAdvanced || searchTagIds.length > 0}
          onClick={() => setShowAdvanced((v) => !v)}
          className={`dewdrop-focus rounded p-0.5 transition-colors ${
            showAdvanced || searchTagIds.length > 0 || searchUntaggedOnly || searchHasSubtasksOnly
              ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
              : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Close search"
          onClick={closeSearch}
          className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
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
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearSearchFilters}
            className="dewdrop-focus rounded-full px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      {(showAdvanced || searchTagIds.length > 0 || searchUntaggedOnly || searchHasSubtasksOnly) && (
        <div className="mt-1.5 space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60 p-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              aria-pressed={searchUntaggedOnly}
              onClick={() => setSearchUntaggedOnly(!searchUntaggedOnly)}
              className={`dewdrop-focus rounded-full px-2 py-0.5 text-[10px] font-medium ${
                searchUntaggedOnly
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
              }`}
            >
              Untagged
            </button>
            <button
              type="button"
              aria-pressed={searchHasSubtasksOnly}
              onClick={() => setSearchHasSubtasksOnly(!searchHasSubtasksOnly)}
              className={`dewdrop-focus rounded-full px-2 py-0.5 text-[10px] font-medium ${
                searchHasSubtasksOnly
                  ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
              }`}
            >
              Has subtasks
            </button>
            {searchTagIds.length > 1 && (
              <button
                type="button"
                onClick={() => setSearchTagMatchMode(searchTagMatchMode === "any" ? "all" : "any")}
                aria-label="Toggle multi-tag matching mode"
                className="dewdrop-focus ml-auto rounded bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Match: {searchTagMatchMode === "any" ? "Any" : "All"}
              </button>
            )}
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1" aria-label="Filter by tags">
              {tags.map((tag) => {
                const active = searchTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSearchTag(tag.id)}
                    className={`dewdrop-focus rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                        : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    #{tag.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
