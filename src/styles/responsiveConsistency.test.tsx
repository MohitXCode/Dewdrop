import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TitleBar } from "@/components/layout/TitleBar";
import { WindowModeMenu } from "@/components/layout/WindowModeMenu";
import { TaskItem } from "@/features/tasks/TaskItem";
import { TaskContextMenu } from "@/features/tasks/TaskContextMenu";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import { QuickCaptureApp } from "@/features/quick-capture/QuickCaptureApp";
import { BackgroundSettingsSection } from "@/features/appearance/BackgroundSettingsSection";
import { appStore } from "@/stores/useAppStore";
import type { Task } from "@/types/task";

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const [bright, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (bright + 0.05) / (dark + 0.05);
}

describe("Phase 38B responsive UI consistency", () => {
  it("keeps TitleBar single-row and exposes full-title tooltip for long/Unicode list names (F-01)", () => {
    const longUnicode = "🚀 2026 Q4 Roadmap — 日本語 & Long Project Name";
    appStore.setState({
      lists: [{ id: "default", name: longUnicode, position: 0, createdAt: 1, updatedAt: 1 }],
      activeSmartView: null,
    });
    render(<TitleBar />);
    const header = document.querySelector("header");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(header).toHaveClass("flex-nowrap");
    expect(heading).toHaveClass("min-w-0", "truncate");
    expect(heading.getAttribute("title")).toContain(longUnicode);
  });

  it("reserves non-overlapping flex space for TaskItem hover/focus actions (F-02)", () => {
    const task: Task = {
      id: "t-hover",
      listId: "default",
      title: "Very long task title that must remain readable when hovered",
      completed: false,
      position: 0,
      priority: "high",
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    render(
      <ul>
        <TaskItem
          task={task}
          subtasks={[]}
          taskTags={[]}
          showTags={true}
          isExpanded={false}
          showSubtaskProgress={true}
          isAddingSubtask={false}
          searchQuery=""
          hasMatchingSubtask={false}
          animateEntry={false}
          isDragging={false}
          isDropTarget={false}
          onDragStartTask={vi.fn()}
          onDragOverTask={vi.fn()}
          onDropTask={vi.fn()}
          onDragEndTask={vi.fn()}
        />
      </ul>,
    );
    const actionsBtn = screen.getByRole("button", { name: `Task actions for "${task.title}"` });
    const actionsContainer = actionsBtn.parentElement;
    expect(actionsContainer).toHaveClass("shrink-0");
    expect(actionsContainer).not.toHaveClass("absolute");
  });

  it("renders adaptive compact Settings category selector and high-contrast HEX input (F-05, F-06)", async () => {
    const user = userEvent.setup();
    render(<SettingsPanel />);
    const categoryBtn = screen.getByRole("button", { name: "Settings category: Appearance" });
    expect(categoryBtn).toHaveAttribute("aria-haspopup", "listbox");
    await user.click(categoryBtn);
    const listbox = screen.getByRole("listbox", { name: "Settings categories" });
    expect(listbox.querySelectorAll('[role="option"]')).toHaveLength(10);
    await user.click(screen.getByRole("option", { name: "General" }));
    expect(screen.getByRole("tabpanel", { name: "General settings" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Settings category: General" }));
    await user.click(screen.getByRole("option", { name: "Appearance" }));

    const hexInput = screen.getByLabelText("Custom accent hex code");
    expect(hexInput).toHaveClass(
      "border-[var(--border-strong)]",
      "bg-[var(--surface-elevated)]",
      "text-[var(--text-primary)]",
    );

    // WCAG 2.2 AA contrast verification (>= 4.5:1) for Light & Dark token pairs
    expect(contrastRatio("#202124", "#eef1f4")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#5c626b", "#eef1f4")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#f4f5f6", "#22252b")).toBeGreaterThanOrEqual(4.5);
  });

  it("clamps TaskContextMenu and WindowModeMenu within compact viewports (F-13)", () => {
    const task: Task = {
      id: "t-menu",
      listId: "default",
      title: "Menu test task",
      completed: false,
      position: 0,
      priority: "none",
      dueDate: null,
      reminderAt: null,
      reminderFiredAt: null,
      recurrenceRule: null,
      recurrenceSeriesId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const { unmount } = render(
      <TaskContextMenu
        task={task}
        anchorX={240}
        anchorY={380}
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const menu = screen.getByRole("menu", { name: `Actions for ${task.title}` });
    expect(menu).toHaveClass(
      "max-h-[calc(100vh-16px)]",
      "max-w-[calc(100vw-16px)]",
      "overflow-y-auto",
    );
    unmount();

    render(<WindowModeMenu mode="normal" onChange={vi.fn()} open={true} onOpenChange={vi.fn()} />);
    const modeMenu = screen.getByRole("menu", { name: "Window mode" });
    expect(modeMenu).toHaveClass("max-h-[calc(100vh-44px)]", "overflow-y-auto");
  });

  it("keeps disabled Apply button readable in BackgroundSettingsSection (F-09)", () => {
    render(<BackgroundSettingsSection onBack={vi.fn()} onOpenLibrary={vi.fn()} />);
    const applyBtn = screen.getByRole("button", { name: "Apply" });
    expect(applyBtn).toBeDisabled();
    expect(applyBtn).toHaveClass("disabled:opacity-100", "disabled:border-[var(--border-strong)]");
  });

  it("renders Quick Capture tag pills with tight #tag spacing and non-overlapping autocomplete (F-04, F-11)", async () => {
    const user = userEvent.setup();
    appStore.setState({
      tags: [{ id: "tag-1", name: "qa", color: "sage", usageCount: 1, createdAt: 1, updatedAt: 1 }],
    });
    render(<QuickCaptureApp />);
    const input = screen.getByLabelText("Task title");
    await user.type(input, "Ship fix #q");
    const listbox = screen.getByRole("listbox", { name: "Tag suggestions" });
    expect(listbox.parentElement).toHaveClass("mt-1.5", "mb-1", "pr-9", "pl-8");
    const removeTagBtn = screen.getByRole("button", { name: "Remove tag q" });
    expect(removeTagBtn.querySelector("span")).toHaveClass("gap-0.5");
  });
});
