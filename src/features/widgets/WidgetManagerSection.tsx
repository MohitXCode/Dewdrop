import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Copy, Eye, EyeOff, LayoutGrid, Pin, Plus, RotateCcw, Trash2 } from "lucide-react";
import { isTauriRuntime } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import type { DesktopWidget } from "@/types/widget";

const ACCENT_SWATCHES: { value: string; label: string; color: string }[] = [
  { value: "", label: "Global", color: "transparent" },
  { value: "sage", label: "Sage", color: "#638B80" },
  { value: "sky", label: "Sky", color: "#4B7F9E" },
  { value: "sand", label: "Sand", color: "#8C704B" },
  { value: "slate", label: "Slate", color: "#596370" },
];

export function WidgetManagerSection() {
  const lists = useAppStore((s) => s.lists);
  const [widgets, setWidgets] = useState<DesktopWidget[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newListId, setNewListId] = useState<string>("");
  const [newAccent, setNewAccent] = useState("");
  const [newOpenNow, setNewOpenNow] = useState(true);
  const [newRestore, setNewRestore] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadWidgets = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const data = await invoke<DesktopWidget[]>("list_widgets");
      setWidgets(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => void loadWidgets(), 0);
    return () => window.clearTimeout(id);
  }, [loadWidgets]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen("dewdrop://widgets-changed", () => void loadWidgets()).then((fn) => {
      if (!active) fn();
      else unlisten = fn;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [loadWidgets]);

  const handleCreate = async () => {
    if (!newName.trim() || !isTauriRuntime()) return;
    try {
      await invoke("create_widget", {
        input: {
          name: newName.trim(),
          listId: newListId || lists[0]?.id || null,
          accentOverride: newAccent || null,
          visible: newOpenNow,
          restoreOnStartup: newRestore,
        },
      });
      setNewName("");
      setNewAccent("");
      setShowCreate(false);
      await loadWidgets();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const callAction = async (cmd: string, args: Record<string, unknown> = {}) => {
    if (!isTauriRuntime()) return;
    try {
      await invoke(cmd, args);
      await loadWidgets();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div role="tabpanel" aria-label="Widgets settings" className="space-y-3">
      <div className="dewdrop-surface space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Desktop Widgets ({widgets.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            New
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void callAction("show_all_widgets")}
            className="dewdrop-focus rounded bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Show all
          </button>
          <button
            type="button"
            onClick={() => void callAction("hide_all_widgets")}
            className="dewdrop-focus rounded bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Hide all
          </button>
          <button
            type="button"
            onClick={() => void callAction("bring_all_widgets_into_view")}
            className="dewdrop-focus rounded bg-[var(--surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Bring all into view
          </button>
        </div>
      </div>

      {showCreate && (
        <div className="dewdrop-surface space-y-2 p-3">
          <span className="block text-[11.5px] font-semibold text-[var(--text-primary)]">
            Create widget
          </span>
          <input
            type="text"
            aria-label="Widget name"
            placeholder="e.g. Work, Personal, Learning"
            maxLength={60}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)]"
          />
          <select
            aria-label="Widget list"
            value={newListId}
            onChange={(e) => setNewListId(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <p className="text-[10.5px] text-[var(--text-muted)]">
            Widgets assigned to the same list share their tasks in real time.
          </p>
          <div className="flex items-center gap-1.5">
            {ACCENT_SWATCHES.map((s) => (
              <button
                key={s.label}
                type="button"
                aria-label={`${s.label} accent`}
                aria-pressed={newAccent === s.value}
                onClick={() => setNewAccent(s.value)}
                className={`dewdrop-focus h-5 w-5 rounded-full border ${
                  newAccent === s.value
                    ? "border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]"
                    : "border-[var(--border-strong)]"
                }`}
                style={{ backgroundColor: s.color }}
              />
            ))}
          </div>
          <label className="flex items-center justify-between text-[11.5px]">
            <span>Open immediately</span>
            <input
              type="checkbox"
              checked={newOpenNow}
              onChange={(e) => setNewOpenNow(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
          </label>
          <label className="flex items-center justify-between text-[11.5px]">
            <span>Restore on startup</span>
            <input
              type="checkbox"
              checked={newRestore}
              onChange={(e) => setNewRestore(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
          </label>
          <div className="flex gap-1.5 pt-1">
            <button
              type="button"
              disabled={!newName.trim()}
              onClick={() => void handleCreate()}
              className="dewdrop-focus flex-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-contrast)] disabled:opacity-50"
            >
              Create widget
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="dewdrop-focus rounded-[var(--radius-sm)] px-2.5 py-1 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {!isTauriRuntime() ? (
        <p className="dewdrop-surface p-3 text-[11.5px] text-[var(--text-muted)]">
          Multiple desktop widgets are available in the native Dewdrop Windows app.
        </p>
      ) : (
        <div className="space-y-2">
          {widgets.map((w) => {
            const listName = lists.find((l) => l.id === w.listId)?.name ?? "Default list";
            return (
              <div key={w.id} className="dewdrop-surface space-y-2 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {w.name}
                      </span>
                      {w.id === "main" && (
                        <span className="shrink-0 rounded-full bg-[var(--surface-hover)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--text-muted)]">
                          Main
                        </span>
                      )}
                      {w.alwaysOnTop && (
                        <Pin
                          className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                          aria-label="Pinned"
                        />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {listName} · {w.visible ? "Visible" : "Hidden"} · {w.logicalWidth}×
                      {w.logicalHeight}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={w.visible ? `Hide ${w.name}` : `Show ${w.name}`}
                      onClick={() =>
                        void callAction(w.visible ? "hide_widget" : "show_widget", { id: w.id })
                      }
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      {w.visible ? (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate ${w.name}`}
                      onClick={() => void callAction("duplicate_widget", { id: w.id })}
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Reset position for ${w.name}`}
                      onClick={() => void callAction("reset_widget_position", { id: w.id })}
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {widgets.length > 1 && w.id !== "main" && (
                      <button
                        type="button"
                        aria-label={`Remove ${w.name}`}
                        onClick={() => setConfirmDeleteId(w.id)}
                        className="dewdrop-focus rounded p-1 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`List for ${w.name}`}
                    value={w.listId ?? ""}
                    onChange={(e) =>
                      void callAction("update_widget", {
                        input: { id: w.id, listId: e.target.value || null },
                      })
                    }
                    className="dewdrop-focus min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                  >
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      void callAction("update_widget", {
                        input: { id: w.id, alwaysOnTop: !w.alwaysOnTop },
                      })
                    }
                    className={`dewdrop-focus rounded px-2 py-0.5 text-[10.5px] font-medium ${
                      w.alwaysOnTop
                        ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                        : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {w.alwaysOnTop ? "Pinned" : "Pin"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label={`Theme for ${w.name}`}
                    value={w.themeOverride ?? ""}
                    onChange={(e) =>
                      void callAction("update_widget", {
                        input: e.target.value
                          ? { id: w.id, themeOverride: e.target.value }
                          : { id: w.id, clearThemeOverride: true },
                      })
                    }
                    className="dewdrop-focus rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                  >
                    <option value="">Theme: Global</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                  <select
                    aria-label={`Accent for ${w.name}`}
                    value={w.accentOverride ?? ""}
                    onChange={(e) =>
                      void callAction("update_widget", {
                        input: e.target.value
                          ? { id: w.id, accentOverride: e.target.value }
                          : { id: w.id, clearAccentOverride: true },
                      })
                    }
                    className="dewdrop-focus rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                  >
                    <option value="">Accent: Global</option>
                    <option value="sage">Sage</option>
                    <option value="sky">Sky</option>
                    <option value="sand">Sand</option>
                    <option value="slate">Slate</option>
                  </select>
                  {(w.themeOverride || w.accentOverride || w.opacityOverride !== null) && (
                    <button
                      type="button"
                      onClick={() =>
                        void callAction("update_widget", {
                          input: {
                            id: w.id,
                            clearThemeOverride: true,
                            clearAccentOverride: true,
                            clearOpacityOverride: true,
                          },
                        })
                      }
                      className="dewdrop-focus rounded px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      Reset look
                    </button>
                  )}
                </div>

                {confirmDeleteId === w.id && (
                  <div className="flex items-center justify-between gap-2 rounded bg-[var(--danger-soft)] px-2 py-1.5 text-[11px]">
                    <span className="text-[var(--danger-text)]">
                      Remove this widget? Your list and tasks will be kept.
                    </span>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void callAction("delete_widget", { id: w.id });
                        }}
                        className="dewdrop-focus rounded bg-[var(--danger-text)] px-2 py-0.5 font-semibold text-white"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="dewdrop-focus rounded px-1.5 py-0.5 text-[var(--text-secondary)]"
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
