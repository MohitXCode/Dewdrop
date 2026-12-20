import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Calendar, Copy, FolderInput, Pencil, Trash2 } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import type { Task, TaskPriority } from "@/types/task";
import { getQuickDueDate } from "@/utils/dates";

interface TaskContextMenuProps {
  task: Task;
  anchorX: number;
  anchorY: number;
  onEdit: () => void;
  onClose: () => void;
}

const PRIORITY_OPTIONS: { value: TaskPriority; label: string; colorVar?: string }[] = [
  { value: "none", label: "None" },
  { value: "low", label: "Low", colorVar: "var(--priority-low)" },
  { value: "medium", label: "Med", colorVar: "var(--priority-medium)" },
  { value: "high", label: "High", colorVar: "var(--priority-high)" },
];

export function TaskContextMenu({ task, anchorX, anchorY, onEdit, onClose }: TaskContextMenuProps) {
  const lists = useAppStore((state) => state.lists);
  const setTaskPriority = useAppStore((state) => state.setTaskPriority);
  const setTaskDueDate = useAppStore((state) => state.setTaskDueDate);
  const duplicateTask = useAppStore((state) => state.duplicateTask);
  const moveTaskToList = useAppStore((state) => state.moveTaskToList);
  const removeTask = useAppStore((state) => state.removeTask);

  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: anchorX, top: anchorY });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    setPosition({
      left: Math.min(Math.max(8, anchorX), maxLeft),
      top: Math.min(Math.max(8, anchorY), maxTop),
    });
  }, [anchorX, anchorY]);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && menuRef.current) {
        const focusables = Array.from(
          menuRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input"),
        );
        if (focusables.length === 0) return;
        const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex =
          currentIndex === -1 ? 0 : (currentIndex + delta + focusables.length) % focusables.length;
        event.preventDefault();
        focusables[nextIndex]?.focus();
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const otherLists = lists.filter((l) => l.id !== task.listId);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${task.title}`}
      style={{ left: position.left, top: position.top }}
      className="dewdrop-panel-enter fixed z-40 w-56 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-toast)] p-2 text-xs text-[var(--text-toast)] shadow-xl backdrop-blur-md"
    >
      <button
        type="button"
        role="menuitem"
        autoFocus
        onClick={() => {
          onEdit();
          onClose();
        }}
        className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
      >
        <Pencil className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
        Edit task
      </button>

      {/* Priority */}
      <div className="mt-1.5 border-t border-white/10 pt-1.5">
        <span className="mb-1 block px-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
          Priority
        </span>
        <div className="grid grid-cols-4 gap-1">
          {PRIORITY_OPTIONS.map((opt) => {
            const active = task.priority === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  void setTaskPriority(task.id, opt.value);
                  onClose();
                }}
                className={`dewdrop-focus flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] transition-colors ${
                  active ? "bg-white/20 font-semibold" : "bg-white/5 hover:bg-white/12"
                }`}
              >
                {opt.colorVar && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: opt.colorVar }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                )}
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Due Date */}
      <div className="mt-1.5 border-t border-white/10 pt-1.5">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            Due date
          </span>
          {task.dueDate && (
            <button
              type="button"
              onClick={() => {
                void setTaskDueDate(task.id, null);
                onClose();
              }}
              className="text-[10.5px] text-red-300 hover:underline"
            >
              Remove
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              ["today", "Today"],
              ["tomorrow", "Tomorrow"],
              ["weekend", "This weekend"],
              ["nextWeek", "Next week"],
            ] as const
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                void setTaskDueDate(task.id, getQuickDueDate(preset));
                onClose();
              }}
              className="dewdrop-focus rounded bg-white/5 px-1.5 py-1 text-left text-[11px] hover:bg-white/12"
            >
              {label}
            </button>
          ))}
        </div>
        <input
          aria-label="Custom due date"
          type="date"
          value={task.dueDate ?? ""}
          onChange={(event) => {
            const val = event.target.value;
            void setTaskDueDate(task.id, val || null);
            onClose();
          }}
          className="dewdrop-focus mt-1.5 w-full rounded bg-white/10 px-2 py-1 text-[11px] text-white outline-none"
        />
      </div>

      {/* Move to list */}
      {otherLists.length > 0 && (
        <div className="mt-1.5 border-t border-white/10 pt-1.5">
          <span className="mb-1 inline-flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
            <FolderInput className="h-3 w-3" aria-hidden="true" />
            Move to list
          </span>
          <div className="max-h-24 space-y-0.5 overflow-y-auto">
            {otherLists.map((list) => (
              <button
                key={list.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  void moveTaskToList(task.id, list.id);
                  onClose();
                }}
                className="dewdrop-focus flex w-full items-center truncate rounded px-2 py-1 text-left text-[11.5px] hover:bg-white/10"
              >
                {list.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Duplicate & Delete */}
      <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            void duplicateTask(task.id);
            onClose();
          }}
          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-white/10"
        >
          <Copy className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          Duplicate task
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            void removeTask(task.id);
            onClose();
          }}
          className="dewdrop-focus flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-red-300 hover:bg-red-500/20"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete task
        </button>
      </div>
    </div>
  );
}
