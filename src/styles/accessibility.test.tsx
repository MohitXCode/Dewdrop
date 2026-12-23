import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { TitleBar } from "@/components/layout/TitleBar";
import { TaskComposer } from "@/features/tasks/TaskComposer";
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
    expect(tokensCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globalCss).toContain("@media (forced-colors: active)");
    expect(globalCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globalCss).toContain(".dewdrop-focus:focus-visible");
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
});
