import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Search, X } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";

interface ShortcutItem {
  id: string;
  category:
    | "General"
    | "Task management"
    | "Search and filtering"
    | "Quick Capture"
    | "Sticky Notes"
    | "Focus and time tracking"
    | "Window management"
    | "Click-through recovery";
  action: string;
  keys: string;
  scope: "Global" | "In-app";
  note?: string;
}

const CATEGORIES: ShortcutItem["category"][] = [
  "General",
  "Task management",
  "Search and filtering",
  "Quick Capture",
  "Sticky Notes",
  "Focus and time tracking",
  "Window management",
  "Click-through recovery",
];

function Keycaps({ combo }: { combo: string }) {
  const parts = combo.split("+").map((p) => p.trim());
  return (
    <span className="inline-flex shrink-0 flex-wrap items-center gap-0.5">
      {parts.map((part, idx) => (
        <span key={`${part}-${idx}`} className="inline-flex items-center gap-0.5">
          {idx > 0 && <span className="text-[10px] text-[var(--text-muted)]">+</span>}
          <kbd className="rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-primary)] shadow-2xs">
            {part}
          </kbd>
        </span>
      ))}
    </span>
  );
}

export function KeyboardShortcutsPanel() {
  const preferences = useAppStore((s) => s.preferences);
  const closeShortcuts = useAppStore((s) => s.closeShortcuts);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeShortcuts();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closeShortcuts]);

  const items = useMemo<ShortcutItem[]>(() => {
    const toggleKeys = preferences.globalShortcutEnabled
      ? preferences.globalShortcut
      : `${preferences.globalShortcut} (disabled)`;
    const qcKeys = preferences.quickCaptureEnabled
      ? preferences.quickCaptureShortcut
      : `${preferences.quickCaptureShortcut} (disabled)`;
    const newNoteKeys = preferences.newNoteShortcutEnabled
      ? (preferences.newNoteShortcut ?? "Ctrl+Shift+N")
      : `${preferences.newNoteShortcut ?? "Ctrl+Shift+N"} (disabled)`;
    const recoveryKeys = preferences.clickThroughRecoveryShortcutEnabled
      ? (preferences.clickThroughRecoveryShortcut ?? "Ctrl+Shift+L")
      : `${preferences.clickThroughRecoveryShortcut ?? "Ctrl+Shift+L"} (disabled)`;

    return [
      {
        id: "gen-toggle",
        category: "General",
        action: "Show or hide Dewdrop",
        keys: toggleKeys,
        scope: "Global",
      },
      {
        id: "gen-esc",
        category: "General",
        action: "Close open menu, panel, or edit",
        keys: "Esc",
        scope: "In-app",
      },
      {
        id: "task-add",
        category: "Task management",
        action: "Add task from composer",
        keys: "Enter",
        scope: "In-app",
      },
      {
        id: "task-edit",
        category: "Task management",
        action: "Edit focused task or save edit",
        keys: "Enter",
        scope: "In-app",
      },
      {
        id: "task-complete",
        category: "Task management",
        action: "Toggle focused task complete",
        keys: "Ctrl+Enter",
        scope: "In-app",
      },
      {
        id: "task-reorder-up",
        category: "Task management",
        action: "Move focused task up",
        keys: "Alt+Up",
        scope: "In-app",
      },
      {
        id: "task-reorder-down",
        category: "Task management",
        action: "Move focused task down",
        keys: "Alt+Down",
        scope: "In-app",
      },
      {
        id: "search-open",
        category: "Search and filtering",
        action: "Search tasks & #tags",
        keys: "Ctrl+F",
        scope: "In-app",
      },
      {
        id: "qc-open",
        category: "Quick Capture",
        action: "Open Quick Capture",
        keys: qcKeys,
        scope: "Global",
      },
      {
        id: "qc-save",
        category: "Quick Capture",
        action: "Save task and close",
        keys: "Enter",
        scope: "In-app",
      },
      {
        id: "qc-save-next",
        category: "Quick Capture",
        action: "Save task and keep open",
        keys: "Shift+Enter",
        scope: "In-app",
      },
      {
        id: "qc-list",
        category: "Quick Capture",
        action: "Jump to destination list",
        keys: "Ctrl+L",
        scope: "In-app",
      },
      {
        id: "note-new",
        category: "Sticky Notes",
        action: "Create new Sticky Note",
        keys: newNoteKeys,
        scope: "Global",
      },
      {
        id: "note-fmt-b",
        category: "Sticky Notes",
        action: "Bold / Italic / Underline",
        keys: "Ctrl+B / Ctrl+I / Ctrl+U",
        scope: "In-app",
      },
      {
        id: "note-undo",
        category: "Sticky Notes",
        action: "Undo / Redo text formatting",
        keys: "Ctrl+Z / Ctrl+Y",
        scope: "In-app",
      },
      {
        id: "focus-menu",
        category: "Focus and time tracking",
        action: "Navigate Focus & Time menus",
        keys: "ArrowUp / ArrowDown",
        scope: "In-app",
      },
      {
        id: "win-menu",
        category: "Window management",
        action: "Switch window modes (Normal / On Top / Desktop)",
        keys: "Alt+Space / Layers",
        scope: "In-app",
        note: "Use the Window mode button in the title bar",
      },
      {
        id: "ct-recover",
        category: "Click-through recovery",
        action: "Restore all widgets and notes, including Desktop Mode and click-through",
        keys: recoveryKeys,
        scope: "Global",
        note: "Also available in the Windows system tray menu",
      },
    ];
  }, [preferences]);

  const normalized = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      normalized
        ? items.filter(
            (item) =>
              item.action.toLowerCase().includes(normalized) ||
              item.category.toLowerCase().includes(normalized) ||
              item.keys.toLowerCase().includes(normalized),
          )
        : items,
    [items, normalized],
  );

  return (
    <section
      aria-label="Keyboard Shortcuts"
      className="dewdrop-panel-enter flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="border-b border-[var(--border-subtle)] px-4 pt-1 pb-2.5">
        <div className="flex items-center justify-between pb-2">
          <button
            type="button"
            onClick={closeShortcuts}
            className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>
          <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
            Keyboard Shortcuts
          </h2>
          <span className="w-12" aria-hidden="true" />
        </div>

        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            type="text"
            aria-label="Filter keyboard shortcuts"
            placeholder="Filter shortcuts..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="dewdrop-focus min-w-0 flex-1 bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear shortcut filter"
              onClick={() => setQuery("")}
              className="dewdrop-focus rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="dewdrop-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {filtered.length === 0 ? (
          <p className="dewdrop-surface p-3 text-center text-[11.5px] text-[var(--text-muted)]">
            No matching shortcuts.
          </p>
        ) : (
          CATEGORIES.map((category) => {
            const catItems = filtered.filter((i) => i.category === category);
            if (catItems.length === 0) return null;
            return (
              <div key={category} className="dewdrop-surface space-y-1.5 p-2.5">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {category}
                </h3>
                <ul className="space-y-1.5">
                  {catItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2 text-[11.5px]"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block leading-snug text-[var(--text-primary)]">
                          {item.action}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {item.scope}
                          {item.note ? ` · ${item.note}` : ""}
                        </span>
                      </div>
                      <Keycaps combo={item.keys} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
