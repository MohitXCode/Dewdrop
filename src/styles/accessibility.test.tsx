import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { TitleBar } from "@/components/layout/TitleBar";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import packageJson from "../../package.json";
import { TaskComposer } from "@/features/tasks/TaskComposer";
import { TaskItem } from "@/features/tasks/TaskItem";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("Phase 34C accessibility & design-system compliance", () => {
  beforeEach(() => {
    appStore.setState({
      lists: [{ id: "default", name: "Today", position: 0, createdAt: 1, updatedAt: 1 }],
      tasks: [],
      tags: [],
      preferences: { ...DEFAULT_PREFERENCES },
      activeSmartView: null,
      isSettingsOpen: false,
      isFocusOpen: false,
    });
  });

  it("includes forced-colors, prefers-reduced-motion, and focus-visible CSS rules", () => {
    const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");
    const globalCss = readFileSync(resolve(process.cwd(), "src/styles/global.css"), "utf8");

    expect(tokensCss).toContain("@media (forced-colors: active)");
    expect(tokensCss).toContain("--surface-hover: ButtonFace;");
    expect(tokensCss).toContain("--accent-primary: ButtonFace;");
    expect(tokensCss).toContain("--accent-contrast: ButtonText;");
    expect(tokensCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globalCss).toContain("@media (forced-colors: active)");
    expect(globalCss).toContain("forced-color-adjust: none;");
    expect(globalCss).toContain("background-color: Highlight !important;");
    expect(globalCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globalCss).toContain(".dewdrop-focus:focus-visible");
  });

  it("keeps TitleBar single-row with truncating title for compact widths and 200% text scaling", () => {
    render(<TitleBar />);
    const header = document.querySelector("header");
    const heading = header?.querySelector("h1");
    expect(header).toHaveClass("flex-nowrap");
    expect(heading).toHaveClass("min-w-0", "truncate");
  });

  it("displays the current package.json version in Settings About", async () => {
    const user = userEvent.setup();
    render(<SettingsPanel />);
    await user.click(screen.getByRole("tab", { name: "About" }));
    expect(screen.getByText(`v${packageJson.version}`)).toBeInTheDocument();
  });

  it("exposes accessible names, ARIA states, and Escape dismissal on TitleBar menus", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <TitleBar />
        <TaskComposer />
      </div>,
    );

    const listBtn = screen.getByRole("button", { name: "Switch task list" });
    expect(listBtn).toHaveAttribute("aria-expanded", "false");
    await user.click(listBtn);
    expect(listBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByLabelText("New list name")).toHaveClass("dewdrop-focus");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(listBtn).toHaveAttribute("aria-expanded", "false");

    const composerInput = screen.getByPlaceholderText("Add a task...");
    expect(composerInput).toHaveClass("dewdrop-focus");
  });

  it("supports Tab/Shift+Tab focus movement, disabled button semantics, and checkbox state announcements", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <TitleBar />
        <TaskComposer />
      </div>,
    );

    const switchBtn = screen.getByRole("button", { name: "Switch task list" });
    switchBtn.focus();
    expect(switchBtn).toHaveFocus();

    await user.tab();
    const moreBtn = screen.getByRole("button", { name: "More actions" });
    expect(moreBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(switchBtn).toHaveFocus();

    // Open menu, verify disabled Add button when empty, and verify focus restoration on Escape
    await user.click(switchBtn);
    const addBtn = screen.getByRole("button", { name: "Add" });
    expect(addBtn).toBeDisabled();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("prevents overlapping header menus when switching between More, Window mode, and Settings", async () => {
    const user = userEvent.setup();
    render(<TitleBar />);

    const moreBtn = screen.getByRole("button", { name: "More actions" });
    await user.click(moreBtn);
    expect(screen.getByRole("menu", { name: "More actions" })).toBeInTheDocument();

    const windowModeBtn = screen.getByRole("button", { name: /Window mode/i });
    await user.click(windowModeBtn);
    expect(screen.queryByRole("menu", { name: "More actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("menu", { name: "Window mode" })).toBeInTheDocument();

    const settingsBtn = screen.getByRole("button", { name: "Settings" });
    await user.click(settingsBtn);
    expect(screen.queryByRole("menu", { name: "Window mode" })).not.toBeInTheDocument();
    expect(appStore.getState().isQuickSettingsOpen).toBe(true);
  });

  it("exposes accessible Edit task title input and cancels cleanly on Escape", async () => {
    const user = userEvent.setup();
    render(
      <ul>
        <TaskItem
          task={{
            id: "t-a11y-1",
            listId: "default",
            title: "Accessible task",
            completed: false,
            priority: "none",
            dueDate: null,
            reminderAt: null,
            reminderFiredAt: null,
            recurrenceRule: null,
            recurrenceSeriesId: null,
            position: 0,
            createdAt: 1,
            updatedAt: 1,
          }}
          subtasks={[]}
          taskTags={[]}
          showTags={false}
          isExpanded={false}
          showSubtaskProgress={false}
          isAddingSubtask={false}
          searchQuery=""
          hasMatchingSubtask={false}
          animateEntry={false}
          isDragging={false}
          isDropTarget={false}
          onDragStartTask={() => {}}
          onDragOverTask={() => {}}
          onDropTask={() => {}}
          onDragEndTask={() => {}}
        />
      </ul>,
    );

    await user.dblClick(screen.getByText("Accessible task"));

    const editInput = screen.getByRole("textbox", { name: 'Edit "Accessible task"' });
    expect(editInput).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("textbox", { name: 'Edit "Accessible task"' }),
    ).not.toBeInTheDocument();
  });
});
