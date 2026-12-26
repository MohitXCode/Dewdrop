import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings,
  StickyNote,
  Timer,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { WindowModeMenu } from "@/components/layout/WindowModeMenu";
import { BrandMark } from "@/components/ui/BrandMark";
import { IconButton } from "@/components/ui/IconButton";
import { QuickSettingsPopover } from "@/features/settings/QuickSettingsPopover";
import { isTauriRuntime } from "@/services/dewdropService";
import { appStore, useAppStore, type SmartViewId } from "@/stores/useAppStore";
import { formatLocalIsoDate } from "@/utils/dates";

const SMART_VIEW_META: { id: SmartViewId; label: string; description: string }[] = [
  { id: "smart:today", label: "Today", description: "Today — Tasks due today" },
  {
    id: "smart:upcoming",
    label: "Upcoming",
    description: "Upcoming — Tasks scheduled for future dates",
  },
  {
    id: "smart:overdue",
    label: "Overdue",
    description: "Overdue — Incomplete tasks past their due date",
  },
  {
    id: "smart:completed",
    label: "Completed",
    description: "Completed — Finished tasks across lists",
  },
  {
    id: "smart:all",
    label: "All Tasks",
    description: "All Tasks — Incomplete tasks across all lists",
  },
];

function getSmartViewCount(
  tasks: ReturnType<typeof appStore.getState>["tasks"],
  view: SmartViewId,
) {
  const todayIso = formatLocalIsoDate(new Date());
  switch (view) {
    case "smart:all":
      return tasks.filter((t) => !t.completed).length;
    case "smart:today":
      return tasks.filter((t) => !t.completed && t.dueDate === todayIso).length;
    case "smart:upcoming":
      return tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate > todayIso).length;
    case "smart:overdue":
      return tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate < todayIso).length;
    case "smart:completed":
      return tasks.filter((t) => t.completed).length;
  }
}

function renderSmartViewIcon(view: SmartViewId) {
  switch (view) {
    case "smart:all":
      return <Layers className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />;
    case "smart:today":
      return <Calendar className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />;
    case "smart:upcoming":
      return <CalendarDays className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />;
    case "smart:overdue":
      return (
        <AlertCircle className="h-3 w-3 shrink-0 text-[var(--priority-high)]" aria-hidden="true" />
      );
    case "smart:completed":
      return <CheckCircle2 className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />;
  }
}

export function TitleBar() {
  const lists = useAppStore((state) => state.lists);
  const selectedListId = useAppStore((state) => state.preferences.selectedListId);
  const activeSmartView = useAppStore((state) => state.activeSmartView);
  const alwaysOnTop = useAppStore((state) => state.preferences.alwaysOnTop);
  const activeWidgetMode = useAppStore((state) => state.activeWidget?.windowMode);
  const activeClickThrough = useAppStore((state) => state.activeWidget?.clickThrough ?? false);
  const clickThroughShortcutStatus = useAppStore((state) => state.clickThroughShortcutStatus);
  const windowMode = activeWidgetMode ?? (alwaysOnTop ? "always_on_top" : "normal");
  const registeredRecoveryShortcut =
    clickThroughShortcutStatus?.registered && clickThroughShortcutStatus.shortcut
      ? clickThroughShortcutStatus.shortcut
      : null;
  const lockPosition = useAppStore((state) => state.preferences.lockPosition);
  const showTaskCount = useAppStore((state) => state.preferences.showTaskCount);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const isQuickSettingsOpen = useAppStore((state) => state.isQuickSettingsOpen);
  const quickCaptureEnabled = useAppStore((state) => state.preferences.quickCaptureEnabled);
  const quickCaptureShortcut = useAppStore((state) => state.preferences.quickCaptureShortcut);
  const newNoteShortcutEnabled = useAppStore((state) => state.preferences.newNoteShortcutEnabled);
  const newNoteShortcut = useAppStore((state) => state.preferences.newNoteShortcut);
  const trayCloseExplained = useAppStore((state) => state.preferences.trayCloseExplained);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const [isCreatingNote, setIsCreatingNote] = useState(false);
  const [showTrayNotice, setShowTrayNotice] = useState(false);
  const trayNoticeTimerRef = useRef<number | null>(null);

  const activeList = lists.find((l) => l.id === selectedListId) ?? lists[0];
  const activeListName = activeList?.name ?? "Inbox";
  const activeListId = activeList?.id ?? "default";
  const activeSmartMeta = SMART_VIEW_META.find((v) => v.id === activeSmartView) ?? null;
  const headerTitle = activeSmartMeta ? activeSmartMeta.label : activeListName;

  const openCount = useAppStore((state) =>
    activeSmartView
      ? getSmartViewCount(state.tasks, activeSmartView)
      : state.tasks.reduce(
          (count, task) => (task.listId === activeListId && !task.completed ? count + 1 : count),
          0,
        ),
  );

  const selectList = useAppStore((state) => state.selectList);
  const selectSmartView = useAppStore((state) => state.selectSmartView);
  const openListInNewWidget = useAppStore((state) => state.openListInNewWidget);
  const createList = useAppStore((state) => state.createList);
  const renameList = useAppStore((state) => state.renameList);
  const deleteList = useAppStore((state) => state.deleteList);
  const setWindowMode = useAppStore((state) => state.setWindowMode);
  const setClickThrough = useAppStore((state) => state.setClickThrough);
  const toggleQuickSettings = useAppStore((state) => state.toggleQuickSettings);
  const closeQuickSettings = useAppStore((state) => state.closeQuickSettings);
  const openFullSettings = useAppStore((state) => state.openFullSettings);
  const hideWindow = useAppStore((state) => state.hideWindow);
  const startWindowDrag = useAppStore((state) => state.startWindowDrag);

  const [openMenu, setOpenMenu] = useState<"list" | "more" | "windowMode" | null>(null);
  const isDropdownOpen = openMenu === "list";
  const isMoreOpen = openMenu === "more";
  const isWindowModeOpen = openMenu === "windowMode";
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState(activeListName);
  const [newListName, setNewListName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const lastSyncedTitleRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastSyncedTitleRef.current === headerTitle) return;
    lastSyncedTitleRef.current = headerTitle;
    document.title = `${headerTitle} — Dewdrop`;
    if (isTauriRuntime()) {
      void invoke("sync_window_title", { subject: headerTitle }).catch(() => {});
    }
  }, [headerTitle]);

  useEffect(() => {
    if (!isDropdownOpen && !isMoreOpen) {
      return;
    }
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (
        isDropdownOpen &&
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
        setConfirmDeleteId(null);
      }
      if (isMoreOpen && moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        const wasDropdown = isDropdownOpen;
        const wasMore = isMoreOpen;
        setOpenMenu(null);
        setConfirmDeleteId(null);
        if (wasDropdown) {
          dropdownRef.current
            ?.querySelector<HTMLButtonElement>('button[aria-label="Switch task list"]')
            ?.focus();
        } else if (wasMore) {
          moreRef.current
            ?.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')
            ?.focus();
        }
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isDropdownOpen, isMoreOpen]);

  useEffect(() => {
    if (!showTrayNotice) return;
    const cancelPendingHide = () => {
      if (trayNoticeTimerRef.current !== null) {
        window.clearTimeout(trayNoticeTimerRef.current);
        trayNoticeTimerRef.current = null;
      }
      setShowTrayNotice(false);
    };
    const handleInteract = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[aria-label="Hide widget to tray"]')) return;
      cancelPendingHide();
    };
    document.addEventListener("pointerdown", handleInteract);
    window.addEventListener("focus", cancelPendingHide);
    return () => {
      document.removeEventListener("pointerdown", handleInteract);
      window.removeEventListener("focus", cancelPendingHide);
    };
  }, [showTrayNotice]);

  useEffect(() => {
    return () => {
      if (trayNoticeTimerRef.current !== null) {
        window.clearTimeout(trayNoticeTimerRef.current);
      }
    };
  }, []);

  const handleMoreKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!moreRef.current) return;
    const items = Array.from(
      moreRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'),
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = items[(idx + 1) % items.length];
      next?.focus();
      next?.scrollIntoView?.({ block: "nearest" });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = items[(idx - 1 + items.length) % items.length];
      prev?.focus();
      prev?.scrollIntoView?.({ block: "nearest" });
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleCreateStickyNote = async () => {
    if (isCreatingNote) return;
    setOpenMenu(null);
    if (!isTauriRuntime()) return;
    setIsCreatingNote(true);
    try {
      await invoke("create_note", { input: { visible: true } });
      appStore.setState({ error: null });
    } catch (err) {
      appStore.setState({
        error: err instanceof Error ? err.message : "Could not create Sticky Note.",
      });
    } finally {
      setIsCreatingNote(false);
    }
  };

  const handleOpenTimeHistory = () => {
    setOpenMenu(null);
    const state = appStore.getState();
    const targetId =
      state.stopwatchState.taskId ??
      state.focusState.taskId ??
      state.tasks.find((t) => t.listId === activeListId && !t.completed)?.id ??
      state.tasks[0]?.id;
    if (targetId) {
      void state.openTimeHistory(targetId);
    } else if (isTauriRuntime()) {
      void invoke("open_insights_window");
    }
  };

  const handleCloseToTray = () => {
    if (!trayCloseExplained && !showTrayNotice) {
      setShowTrayNotice(true);
      void updatePreferences({ trayCloseExplained: true });
      trayNoticeTimerRef.current = window.setTimeout(() => {
        setShowTrayNotice(false);
        void hideWindow();
      }, 1800);
      return;
    }
    if (trayNoticeTimerRef.current !== null) {
      window.clearTimeout(trayNoticeTimerRef.current);
      trayNoticeTimerRef.current = null;
    }
    setShowTrayNotice(false);
    void hideWindow();
  };

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || editingListId !== null || lockPosition) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest("button, input")) {
      return;
    }
    void startWindowDrag();
  };

  const beginEditTitle = (id: string, currentName: string) => {
    setDraftTitle(currentName);
    setEditingListId(id);
  };

  const commitTitle = async () => {
    const targetId = editingListId;
    if (!targetId) return;
    const trimmed = draftTitle.trim();
    if (trimmed) {
      await renameList(targetId, trimmed);
    }
    setEditingListId(null);
  };

  const handleTitleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void commitTitle();
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setEditingListId(null);
    }
  };

  const handleCreateList = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const created = await createList(newListName);
    if (created) {
      setNewListName("");
      setOpenMenu(null);
    }
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleMouseDown}
      className="relative flex flex-nowrap items-center justify-between gap-1 px-2.5 pt-3 pb-2"
    >
      <div className="relative flex min-w-0 flex-1 items-center gap-1" ref={dropdownRef}>
        <span
          className="pointer-events-none flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
          aria-hidden="true"
        >
          <BrandMark variant="flat" size={13} />
        </span>

        {editingListId === activeListId && !isDropdownOpen ? (
          <form onSubmit={handleTitleSubmit} className="min-w-0">
            <input
              aria-label="Edit list title"
              type="text"
              autoFocus
              maxLength={40}
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={handleTitleKeyDown}
              className="w-32 rounded-[var(--radius-sm)] bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[14px] font-semibold tracking-tight text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
            />
          </form>
        ) : (
          <div className="flex min-w-0 items-center gap-1">
            {activeSmartMeta && (
              <span className="inline-flex shrink-0 items-center text-[var(--accent-primary)]">
                {renderSmartViewIcon(activeSmartMeta.id)}
              </span>
            )}
            <h1
              onDoubleClick={() => {
                if (!activeSmartMeta) {
                  beginEditTitle(activeListId, activeListName);
                }
              }}
              title={
                activeSmartMeta
                  ? `${headerTitle} — ${activeSmartMeta.description}`
                  : activeListId === "default"
                    ? `${headerTitle} — Your default task list (double-click to rename)`
                    : `${headerTitle} — Double-click to rename list`
              }
              className="min-w-0 truncate text-[14px] font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {headerTitle}
            </h1>
            <button
              type="button"
              aria-label="Switch task list"
              aria-expanded={isDropdownOpen}
              aria-haspopup="menu"
              onClick={() => {
                setOpenMenu((prev) => (prev === "list" ? null : "list"));
                setConfirmDeleteId(null);
              }}
              className="dewdrop-focus inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--motion-hover)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {showTaskCount && (
          <span
            aria-label={`${openCount} remaining tasks`}
            className="pointer-events-none shrink-0 rounded-full bg-[var(--surface-hover)] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-[var(--text-secondary)]"
          >
            {openCount}
          </span>
        )}

        {isDropdownOpen && (
          <div
            role="menu"
            aria-label="Task lists and smart views"
            className="dewdrop-panel-enter dewdrop-scroll absolute top-8 left-0 z-30 max-h-[calc(100vh-56px)] w-60 max-w-[calc(100vw-24px)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-1.5 text-[var(--text-toast)] shadow-xl backdrop-blur-md"
          >
            <div className="mb-1 px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider opacity-55">
              Smart views
            </div>
            <div className="mb-1.5 space-y-0.5 border-b border-white/10 pb-1.5">
              {SMART_VIEW_META.map((view) => {
                const isSelected = activeSmartView === view.id;
                const count = getSmartViewCount(appStore.getState().tasks, view.id);
                return (
                  <button
                    key={view.id}
                    type="button"
                    role="menuitem"
                    title={view.description}
                    onClick={() => {
                      selectSmartView(view.id);
                      setOpenMenu(null);
                    }}
                    className={`dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left text-xs transition-colors ${
                      isSelected ? "bg-white/15 font-medium" : "hover:bg-white/8"
                    }`}
                  >
                    {renderSmartViewIcon(view.id)}
                    <span className="truncate">{view.label}</span>
                    <span className="ml-auto tabular-nums text-[11px] opacity-65">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider opacity-55">
              Lists
            </div>
            <div className="dewdrop-scroll max-h-40 space-y-0.5 overflow-y-auto">
              {lists.map((list) => {
                const listOpenCount = appStore
                  .getState()
                  .tasks.reduce((c, t) => (t.listId === list.id && !t.completed ? c + 1 : c), 0);
                const isSelected = !activeSmartView && list.id === activeListId;
                const isConfirmingDelete = confirmDeleteId === list.id;

                if (editingListId === list.id) {
                  return (
                    <form key={list.id} onSubmit={handleTitleSubmit} className="px-1 py-0.5">
                      <input
                        aria-label={`Rename ${list.name}`}
                        type="text"
                        autoFocus
                        maxLength={40}
                        value={draftTitle}
                        onChange={(event) => setDraftTitle(event.target.value)}
                        onBlur={() => void commitTitle()}
                        onKeyDown={handleTitleKeyDown}
                        className="dewdrop-focus w-full rounded bg-[var(--surface-elevated)] px-2 py-1 text-xs text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]"
                      />
                    </form>
                  );
                }

                return (
                  <div
                    key={list.id}
                    className={`group flex items-center justify-between gap-1 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs transition-colors ${
                      isSelected ? "bg-white/12 font-medium" : "hover:bg-white/8"
                    }`}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      title={
                        list.id === "default"
                          ? "Inbox — Your default task list"
                          : `Switch to ${list.name}`
                      }
                      onClick={() => {
                        void selectList(list.id);
                        setOpenMenu(null);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {list.id === "default" ? (
                        <Inbox
                          className={`h-3 w-3 shrink-0 ${
                            isSelected ? "text-[var(--accent-primary)]" : "opacity-70"
                          }`}
                          aria-hidden="true"
                        />
                      ) : (
                        <List
                          className={`h-3 w-3 shrink-0 ${
                            isSelected ? "text-[var(--accent-primary)]" : "opacity-70"
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{list.name}</span>
                      {isSelected && (
                        <Check
                          className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="ml-auto tabular-nums text-[11px] opacity-65">
                        {listOpenCount}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            void deleteList(list.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded bg-red-500/25 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-200 hover:bg-red-500/40"
                        >
                          Delete?
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            title="Open in new widget"
                            aria-label={`Open "${list.name}" in new widget`}
                            onClick={() => {
                              void openListInNewWidget(list.id);
                              setOpenMenu(null);
                            }}
                            className="dewdrop-focus rounded p-1 opacity-60 hover:bg-white/10 hover:opacity-100"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename list "${list.name}"`}
                            onClick={() => beginEditTitle(list.id, list.name)}
                            className="dewdrop-focus rounded p-1 opacity-60 hover:bg-white/10 hover:opacity-100"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          {lists.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Delete list "${list.name}"`}
                              onClick={() => setConfirmDeleteId(list.id)}
                              className="dewdrop-focus rounded p-1 opacity-60 hover:bg-red-500/25 hover:text-red-200 hover:opacity-100"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={(event) => void handleCreateList(event)}
              className="mt-1.5 flex items-center gap-1 border-t border-[var(--border-subtle)] pt-1.5"
            >
              <Plus className="ml-1 h-3.5 w-3.5 shrink-0 opacity-65" aria-hidden="true" />
              <input
                aria-label="New list name"
                type="text"
                maxLength={40}
                value={newListName}
                onChange={(event) => setNewListName(event.target.value)}
                placeholder="New list..."
                className="dewdrop-focus min-w-0 flex-1 rounded bg-transparent px-1 py-1 text-xs text-[var(--text-toast)] placeholder:text-[var(--text-muted)]"
              />
              <button
                type="submit"
                disabled={!newListName.trim()}
                className="dewdrop-focus rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-35"
              >
                Add
              </button>
            </form>
          </div>
        )}
      </div>

      <div className="relative flex shrink-0 items-center gap-0.5">
        <div className="relative" ref={moreRef}>
          <IconButton
            label="More actions"
            active={isMoreOpen}
            aria-expanded={isMoreOpen}
            aria-haspopup="menu"
            onClick={() => setOpenMenu((prev) => (prev === "more" ? null : "more"))}
          >
            <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>

          {isMoreOpen && (
            <div
              role="menu"
              aria-label="More actions"
              onKeyDown={handleMoreKeyDown}
              className="dewdrop-panel-enter dewdrop-scroll absolute top-8 right-0 z-30 max-h-[calc(100vh-52px)] w-56 max-w-[calc(100vw-16px)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-1.5 text-[var(--text-toast)] shadow-xl backdrop-blur-md max-[310px]:-right-11"
            >
              <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-wider opacity-55">
                Capture &amp; Search
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  appStore.getState().openSearch();
                }}
                className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span>Search tasks</span>
                </span>
                <kbd className="text-[10px] opacity-60">Ctrl+F</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                title={
                  quickCaptureEnabled
                    ? `Open Quick Capture (${quickCaptureShortcut})`
                    : "Quick Capture shortcut is disabled in Settings"
                }
                onClick={() => {
                  setOpenMenu(null);
                  void appStore.getState().openQuickCapture();
                }}
                className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span>Quick Capture</span>
                </span>
                <kbd className="text-[10px] opacity-60">
                  {quickCaptureEnabled ? quickCaptureShortcut : "Off"}
                </kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={isCreatingNote}
                onClick={() => void handleCreateStickyNote()}
                className="dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10 disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <StickyNote className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span>New Sticky Note</span>
                </span>
                {newNoteShortcutEnabled && newNoteShortcut && (
                  <kbd className="text-[10px] opacity-60">{newNoteShortcut}</kbd>
                )}
              </button>

              <div className="my-1 border-t border-white/10" role="separator" />
              <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-wider opacity-55">
                Productivity
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  const state = appStore.getState();
                  if (state.isFocusOpen) state.closeFocus();
                  else state.openFocus();
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <Timer className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Focus Mode</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenTimeHistory}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Time History</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  if (isTauriRuntime()) {
                    void invoke("open_insights_window");
                  }
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <BarChart3 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Productivity Insights</span>
              </button>

              <div className="my-1 border-t border-white/10" role="separator" />
              <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-wider opacity-55">
                Workspace
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void openFullSettings("widgets");
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Manage Widgets</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void openFullSettings("notes");
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <StickyNote className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Manage Notes</span>
              </button>
              <div className="min-[305px]:hidden">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    toggleQuickSettings();
                  }}
                  className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
                >
                  <Settings className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span>Quick Settings</span>
                </button>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void openFullSettings();
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Settings</span>
              </button>

              <div className="my-1 border-t border-white/10" role="separator" />
              <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-wider opacity-55">
                Help
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  appStore.getState().openShortcuts();
                }}
                className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs hover:bg-white/10"
              >
                <Keyboard className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>Keyboard Shortcuts</span>
              </button>
            </div>
          )}
        </div>

        <WindowModeMenu
          mode={windowMode}
          open={isWindowModeOpen}
          onOpenChange={(next) => {
            if (next) closeQuickSettings();
            setOpenMenu(next ? "windowMode" : null);
          }}
          onChange={(m) => void setWindowMode(m)}
          clickThrough={activeClickThrough}
          onToggleClickThrough={(enabled) => void setClickThrough(enabled)}
          recoveryShortcutLabel={registeredRecoveryShortcut}
          disabledClickThroughReason={
            isSettingsOpen ? "Close Settings before enabling click-through." : null
          }
        />

        <span className="hidden min-[305px]:inline-flex">
          <IconButton
            ref={settingsButtonRef}
            label="Settings"
            active={isQuickSettingsOpen}
            aria-expanded={isQuickSettingsOpen}
            onClick={() => {
              setOpenMenu(null);
              toggleQuickSettings();
            }}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
        </span>

        <IconButton
          label="Close widget to tray"
          onClick={handleCloseToTray}
          className="hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>
      </div>
      {showTrayNotice && (
        <div
          role="status"
          aria-live="polite"
          className="dewdrop-panel-enter absolute top-11 right-2.5 z-40 max-w-[240px] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] px-2.5 py-2 text-[11px] leading-snug text-[var(--text-toast)] shadow-xl"
        >
          Dewdrop stays in the system tray. Right-click the tray icon to reopen or quit.
        </div>
      )}
      <QuickSettingsPopover triggerRef={settingsButtonRef} />
    </header>
  );
}
