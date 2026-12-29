import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowUpRight,
  Copy,
  Eye,
  EyeOff,
  LayoutGrid,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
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
  const createList = useAppStore((s) => s.createList);
  const activeWidgetId = useAppStore((s) => s.activeWidget?.id ?? "main");
  const isSettingsOpen = useAppStore((s) => s.isSettingsOpen);
  const globalPreferences = useAppStore((s) => s.globalPreferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const clickThroughShortcutStatus = useAppStore((s) => s.clickThroughShortcutStatus);
  const retryClickThroughShortcut = useAppStore((s) => s.retryClickThroughShortcut);
  const [widgets, setWidgets] = useState<DesktopWidget[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirmWidgetId, setPendingConfirmWidgetId] = useState<string | null>(null);
  const [ctShortcutDraft, setCtShortcutDraft] = useState(
    globalPreferences.clickThroughRecoveryShortcut ?? "Ctrl+Shift+L",
  );
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newListId, setNewListId] = useState<string>("");
  const [newListName, setNewListName] = useState("");
  const [newAccent, setNewAccent] = useState("");
  const [newTheme, setNewTheme] = useState("");
  const [newOpenNow, setNewOpenNow] = useState(true);
  const [newRestore, setNewRestore] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadWidgets = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setIsLoading(true);
    try {
      const data = await invoke<DesktopWidget[]>("list_widgets");
      setWidgets(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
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
      let targetListId: string | null = newListId || lists[0]?.id || null;
      if (newListId === "__new__") {
        const trimmedList = newListName.trim();
        if (!trimmedList) {
          setError("Enter a name for the new list.");
          return;
        }
        const createdList = await createList(trimmedList);
        if (!createdList) return;
        targetListId = createdList.id;
      }
      await invoke("create_widget", {
        input: {
          name: newName.trim(),
          listId: targetListId,
          themeOverride: newTheme || null,
          accentOverride: newAccent || null,
          visible: newOpenNow,
          restoreOnStartup: newRestore,
        },
      });
      setNewName("");
      setNewListName("");
      setNewListId("");
      setNewTheme("");
      setNewAccent("");
      setShowCreate(false);
      await loadWidgets();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const commitRename = async (id: string) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed) return;
    await callAction("update_widget", { input: { id, name: trimmed } });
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
            <option value="__new__">+ Create new list...</option>
          </select>
          {newListId === "__new__" && (
            <input
              type="text"
              aria-label="New list name for widget"
              placeholder="New list name"
              maxLength={40}
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2.5 py-1 text-[11.5px] text-[var(--text-primary)]"
            />
          )}
          <select
            aria-label="New widget theme"
            value={newTheme}
            onChange={(e) => setNewTheme(e.target.value)}
            className="dewdrop-focus w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
          >
            <option value="">Theme: Inherit global</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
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

      {isLoading && widgets.length === 0 && (
        <p className="dewdrop-surface p-3 text-[11.5px] text-[var(--text-muted)]">
          Loading widgets...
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
                    {renamingId === w.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename(w.id);
                        }}
                      >
                        <input
                          type="text"
                          aria-label={`Rename ${w.name}`}
                          autoFocus
                          maxLength={60}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void commitRename(w.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setRenamingId(null);
                          }}
                          className="dewdrop-focus w-full rounded border border-[var(--accent-primary)] bg-[var(--surface-row)] px-1.5 py-0.5 text-[12px] text-[var(--text-primary)]"
                        />
                      </form>
                    ) : (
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
                    )}
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {listName} · {w.visible ? "Visible" : "Hidden"} · {w.logicalWidth}×
                      {w.logicalHeight}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      title={
                        w.windowMode === "desktop"
                          ? "Bring to front and return to Normal mode"
                          : "Bring to front"
                      }
                      aria-label={`Bring ${w.name} to front`}
                      onClick={() =>
                        void callAction(
                          w.windowMode === "desktop" ? "bring_widget_to_front" : "show_widget",
                          { id: w.id },
                        )
                      }
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title="Rename widget"
                      aria-label={`Rename ${w.name}`}
                      onClick={() => {
                        setRenameDraft(w.name);
                        setRenamingId(w.id);
                      }}
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title={w.visible ? "Hide widget" : "Show widget"}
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
                      title="Duplicate widget"
                      aria-label={`Duplicate ${w.name}`}
                      onClick={() => void callAction("duplicate_widget", { id: w.id })}
                      className="dewdrop-focus rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title="Reset window position and size"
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
                </div>

                <div
                  className="flex flex-wrap items-center gap-1"
                  role="group"
                  aria-label={`Window mode for ${w.name}`}
                >
                  {(
                    [
                      ["normal", "Normal", "Standard floating window"],
                      ["always_on_top", "On Top", "Stays above other windows"],
                      ["desktop", "Desktop", "Sits behind regular windows"],
                    ] as const
                  ).map(([val, label, tip]) => {
                    const currentMode =
                      w.windowMode ?? (w.alwaysOnTop ? "always_on_top" : "normal");
                    const active = currentMode === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        title={tip}
                        aria-pressed={active}
                        onClick={() =>
                          void callAction("update_widget", {
                            input: {
                              id: w.id,
                              windowMode: val,
                              alwaysOnTop: val === "always_on_top",
                            },
                          })
                        }
                        className={`dewdrop-focus rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                          active
                            ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                            : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={isSettingsOpen && w.id === activeWidgetId && !w.clickThrough}
                    title={
                      isSettingsOpen && w.id === activeWidgetId && !w.clickThrough
                        ? "Close Settings before enabling click-through on this widget"
                        : "Let mouse clicks pass through this widget (restore from system tray)"
                    }
                    aria-pressed={Boolean(w.clickThrough)}
                    onClick={() => {
                      if (w.clickThrough) {
                        void callAction("update_widget", {
                          input: { id: w.id, clickThrough: false },
                        });
                        return;
                      }
                      if (isSettingsOpen && w.id === activeWidgetId) {
                        setError("Close Settings before enabling click-through on this widget.");
                        return;
                      }
                      const confirmed =
                        typeof window !== "undefined" &&
                        window.localStorage.getItem("dewdrop.clickThroughConfirmed") === "1";
                      if (confirmed) {
                        void callAction("update_widget", {
                          input: { id: w.id, clickThrough: true },
                        });
                      } else {
                        setPendingConfirmWidgetId(w.id);
                      }
                    }}
                    className={`dewdrop-focus ml-auto rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      w.clickThrough
                        ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                        : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {w.clickThrough ? "Click-through: On" : "Click-through"}
                  </button>
                </div>

                {pendingConfirmWidgetId === w.id && (
                  <div
                    role="dialog"
                    aria-label="Enable click-through confirmation"
                    className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-row)] p-2 text-[10.5px]"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">
                      Enable click-through?
                    </p>
                    <p className="text-[var(--text-muted)]">
                      Mouse clicks will pass through {w.name}. Restore interaction from the Dewdrop
                      system tray menu
                      {clickThroughShortcutStatus?.registered
                        ? ` or by pressing ${clickThroughShortcutStatus.shortcut}`
                        : ""}
                      .
                    </p>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPendingConfirmWidgetId(null)}
                        className="dewdrop-focus rounded px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            window.localStorage.setItem("dewdrop.clickThroughConfirmed", "1");
                          } catch {
                            // Ignore restricted storage.
                          }
                          setPendingConfirmWidgetId(null);
                          void callAction("update_widget", {
                            input: { id: w.id, clickThrough: true },
                          });
                        }}
                        className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 font-medium text-[var(--accent-contrast)]"
                      >
                        Enable
                      </button>
                    </div>
                  </div>
                )}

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

                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)]">
                    <label htmlFor={`opacity-${w.id}`}>
                      Opacity:{" "}
                      {w.opacityOverride === null
                        ? "Global"
                        : `${Math.round(w.opacityOverride * 100)}%`}
                    </label>
                    <input
                      id={`opacity-${w.id}`}
                      type="range"
                      min={45}
                      max={100}
                      step={5}
                      value={Math.round((w.opacityOverride ?? 0.94) * 100)}
                      onChange={(e) =>
                        void callAction("update_widget", {
                          input: { id: w.id, opacityOverride: Number(e.target.value) / 100 },
                        })
                      }
                      className="w-24 accent-[var(--accent-primary)]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--text-secondary)]">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={w.showCompleted}
                        onChange={(e) =>
                          void callAction("update_widget", {
                            input: { id: w.id, showCompleted: e.target.checked },
                          })
                        }
                        className="accent-[var(--accent-primary)]"
                      />
                      Show completed
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={w.restoreOnStartup}
                        onChange={(e) =>
                          void callAction("update_widget", {
                            input: { id: w.id, restoreOnStartup: e.target.checked },
                          })
                        }
                        className="accent-[var(--accent-primary)]"
                      />
                      Restore on startup
                    </label>
                  </div>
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

          <div className="dewdrop-surface space-y-2 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-[var(--text-primary)]">
                Click-through startup &amp; recovery
              </span>
              <button
                type="button"
                onClick={() => void callAction("disable_all_click_through")}
                className="dewdrop-focus rounded bg-[var(--surface-hover)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-primary)] hover:opacity-90"
              >
                Disable all
              </button>
            </div>

            <label className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <span>Restore click-through on startup</span>
              <input
                type="checkbox"
                checked={Boolean(globalPreferences.restoreClickThroughOnStartup)}
                onChange={(e) =>
                  void updatePreferences({ restoreClickThroughOnStartup: e.target.checked })
                }
                className="accent-[var(--accent-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <span>Emergency recovery shortcut</span>
              <input
                type="checkbox"
                checked={Boolean(globalPreferences.clickThroughRecoveryShortcutEnabled)}
                onChange={(e) =>
                  void updatePreferences({
                    clickThroughRecoveryShortcutEnabled: e.target.checked,
                  })
                }
                className="accent-[var(--accent-primary)]"
              />
            </label>

            {globalPreferences.clickThroughRecoveryShortcutEnabled && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="Emergency recovery shortcut"
                    value={ctShortcutDraft}
                    onChange={(e) => setCtShortcutDraft(e.target.value)}
                    placeholder="Ctrl+Shift+L"
                    className="dewdrop-focus min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-row)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void updatePreferences({
                        clickThroughRecoveryShortcut: ctShortcutDraft.trim(),
                      })
                    }
                    className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
                  >
                    Apply
                  </button>
                </div>

                {clickThroughShortcutStatus && (
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span
                      className={
                        clickThroughShortcutStatus.registered
                          ? "text-[var(--text-muted)]"
                          : "text-[var(--danger-text)]"
                      }
                    >
                      {clickThroughShortcutStatus.registered
                        ? `Active: ${clickThroughShortcutStatus.shortcut}`
                        : (clickThroughShortcutStatus.error ?? "Shortcut not registered.")}
                    </span>
                    {!clickThroughShortcutStatus.registered && (
                      <button
                        type="button"
                        onClick={() => void retryClickThroughShortcut()}
                        className="dewdrop-focus shrink-0 rounded px-1.5 py-0.5 font-medium underline"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
