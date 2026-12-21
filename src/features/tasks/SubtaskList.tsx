import { useState, type DragEvent } from "react";
import { SubtaskComposer } from "@/features/tasks/SubtaskComposer";
import { SubtaskItem } from "@/features/tasks/SubtaskItem";
import { appStore } from "@/stores/useAppStore";
import type { Subtask } from "@/types/subtask";

interface SubtaskListProps {
  taskId: string;
  subtasks: Subtask[];
  searchQuery?: string;
  showComposer: boolean;
  onCloseComposer: () => void;
}

export function SubtaskList({
  taskId,
  subtasks,
  searchQuery = "",
  showComposer,
  onCloseComposer,
}: SubtaskListProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const sorted = [...subtasks].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);

  const handleDragStart = (id: string, event: DragEvent<HTMLLIElement>) => {
    setDraggingId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-dewdrop-subtask", `${taskId}:${id}`);
  };

  const handleDragOver = (id: string, event: DragEvent<HTMLLIElement>) => {
    if (!draggingId || draggingId === id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dropTargetId !== id) {
      setDropTargetId(id);
    }
  };

  const handleDrop = (targetId: string, event: DragEvent<HTMLLIElement>) => {
    event.preventDefault();
    const raw = event.dataTransfer.getData("application/x-dewdrop-subtask");
    const [srcTaskId, srcId] = raw ? raw.split(":") : [taskId, draggingId];
    setDraggingId(null);
    setDropTargetId(null);
    if (srcTaskId !== taskId || !srcId || srcId === targetId) return;

    const fromIdx = sorted.findIndex((s) => s.id === srcId);
    const toIdx = sorted.findIndex((s) => s.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...sorted];
    const [moved] = reordered.splice(fromIdx, 1);
    if (!moved) return;
    reordered.splice(toIdx, 0, moved);
    void appStore.getState().reorderSubtaskIds(
      taskId,
      reordered.map((s) => s.id),
    );
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDropTargetId(null);
  };

  return (
    <div
      className="mt-1.5 ml-[2px] border-l border-[var(--border-subtle)] pl-2 transition-all duration-[var(--motion-standard)]"
      onClick={(e) => e.stopPropagation()}
    >
      {sorted.length > 0 && (
        <ul className="flex flex-col gap-[3px]" aria-label="Subtasks">
          {sorted.map((sub) => (
            <SubtaskItem
              key={sub.id}
              subtask={sub}
              searchQuery={searchQuery}
              isDragging={draggingId === sub.id}
              isDropTarget={dropTargetId === sub.id}
              onDragStartSubtask={handleDragStart}
              onDragOverSubtask={handleDragOver}
              onDropSubtask={handleDrop}
              onDragEndSubtask={handleDragEnd}
            />
          ))}
        </ul>
      )}
      {showComposer && (
        <div className={sorted.length > 0 ? "mt-1" : ""}>
          <SubtaskComposer taskId={taskId} autoFocus onCancel={onCloseComposer} />
        </div>
      )}
    </div>
  );
}
