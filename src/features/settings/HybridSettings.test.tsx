import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TitleBar } from "@/components/layout/TitleBar";
import { SettingsApp } from "@/features/settings/SettingsApp";
import { searchSettings } from "@/features/settings/settingsRegistry";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";

const SAMPLE_WIDGET: DesktopWidget = {
  id: "main",
  windowLabel: "main",
  name: "Main Widget",
  listId: "default",
  posX: 100,
  posY: 100,
  logicalWidth: 320,
  logicalHeight: 420,
  alwaysOnTop: false,
  windowMode: "normal",
  clickThrough: false,
  visible: true,
  restoreOnStartup: true,
  themeOverride: null,
  accentOverride: null,
  opacityOverride: null,
  backgroundConfig: null,
  showCompleted: true,
  sortOrder: 0,
  createdAt: 1,
  updatedAt: 1,
};

describe("Phase 38D Hybrid Settings", () => {
  beforeEach(() => {
    appStore.setState({
      lists: [{ id: "default", name: "Inbox", position: 0, createdAt: 1, updatedAt: 1 }],
      tasks: [],
      tags: [],
      preferences: { ...DEFAULT_PREFERENCES },
      globalPreferences: { ...DEFAULT_PREFERENCES },
      activeWidget: { ...SAMPLE_WIDGET },
      isSettingsOpen: false,
      isQuickSettingsOpen: false,
      settingsSection: "appearance",
      settingsHighlightId: null,
      error: null,
    });
  });

  it("opens Quick Settings from the gear icon, supports Escape dismissal with focus restoration, and updates preferences", async () => {
    const user = userEvent.setup();
    render(<TitleBar />);

    const gearBtn = screen.getByRole("button", { name: "Settings" });
    await user.click(gearBtn);

    const dialog = screen.getByRole("dialog", { name: "Quick Settings" });
    expect(dialog).toBeInTheDocument();
    expect(gearBtn).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("button", { name: "Dark" }));
    await waitFor(() => expect(appStore.getState().preferences.theme).toBe("dark"));

    await user.click(screen.getByRole("button", { name: "Accent Sky" }));
    await waitFor(() => expect(appStore.getState().preferences.accentColor).toBe("sky"));

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quick Settings" })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(gearBtn).toHaveFocus());
  });

  it("supports Global vs This Widget scope and resets widget overrides in Quick Settings", async () => {
    const user = userEvent.setup();
    appStore.setState({
      activeWidget: {
        ...SAMPLE_WIDGET,
        themeOverride: "dark",
        accentOverride: "sky",
        opacityOverride: 0.72,
      },
    });
    render(<TitleBar />);

    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("button", { name: "This Widget" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Reset widget to global" }));
    await waitFor(() => {
      const w = appStore.getState().activeWidget;
      expect(w?.themeOverride).toBeNull();
      expect(w?.accentOverride).toBeNull();
      expect(w?.opacityOverride).toBeNull();
    });
  });

  it("transitions from Quick Settings to Full Settings", async () => {
    const user = userEvent.setup();
    render(<TitleBar />);

    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(screen.getByRole("button", { name: "Open Full Settings" }));

    expect(appStore.getState().isQuickSettingsOpen).toBe(false);
    expect(appStore.getState().isSettingsOpen).toBe(true);
  });

  it("renders grouped navigation, live widget preview, and local Settings search in SettingsApp", async () => {
    const user = userEvent.setup();
    render(<SettingsApp />);

    expect(screen.getByRole("heading", { name: "Dewdrop Settings" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Live widget preview" })).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search settings" });
    await user.type(searchInput, "pomodoro");
    expect(screen.getByRole("option", { name: /Focus & break durations/i })).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(appStore.getState().settingsSection).toBe("focus");
    expect(screen.getByRole("heading", { name: "Focus & Time" })).toBeInTheDocument();
    expect(searchInput).toHaveValue("");

    await user.type(searchInput, "zzzznonexistent");
    expect(screen.getByText(/No settings match/i)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(searchInput).toHaveValue("");
  });

  it("switches to Backgrounds & Themes and Keyboard Shortcuts in SettingsApp", async () => {
    const user = userEvent.setup();
    render(<SettingsApp />);

    await user.click(screen.getByRole("button", { name: "Backgrounds & Themes" }));
    expect(screen.getByRole("tab", { name: /Backgrounds & Image Studio/i })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /Personalization Library & \.dewtheme/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keyboard Shortcuts" }));
    expect(
      screen.getAllByRole("heading", { name: "Keyboard Shortcuts" }).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("searchSettings ranks title matches and handles synonyms", () => {
    const results = searchSettings("dark mode");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.section).toBe("appearance");

    const backupResults = searchSettings("json");
    expect(backupResults.some((r) => r.section === "data")).toBe(true);
    expect(searchSettings("   ")).toEqual([]);
  });

  it("debounces or commits Quick Settings opacity slider without failing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<TitleBar />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const slider = screen.getByLabelText("Background opacity");
    fireEvent.change(slider, { target: { value: "0.75" } });
    fireEvent.pointerUp(slider);
    vi.advanceTimersByTime(250);
    await waitFor(() => expect(appStore.getState().preferences.opacity).toBeCloseTo(0.75, 2));
    vi.useRealTimers();
  });
});
