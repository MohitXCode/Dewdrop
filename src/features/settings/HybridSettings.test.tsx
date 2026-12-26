import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TitleBar } from "@/components/layout/TitleBar";
import { LiveWidgetPreview } from "@/features/settings/LiveWidgetPreview";
import { SettingsApp } from "@/features/settings/SettingsApp";
import { SETTINGS_SEARCH_ITEMS, searchSettings } from "@/features/settings/settingsRegistry";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";
import { resolveEffectivePreferences } from "@/utils/theme";

function makeWidget(overrides: Partial<DesktopWidget> = {}): DesktopWidget {
  return {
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
    ...overrides,
  };
}

describe("Phase 38D Hybrid Settings", () => {
  beforeEach(() => {
    appStore.setState({
      lists: [{ id: "default", name: "Inbox", position: 0, createdAt: 1, updatedAt: 1 }],
      tasks: [],
      tags: [],
      preferences: { ...DEFAULT_PREFERENCES, theme: "light", opacity: 0.85, accentColor: "sage" },
      globalPreferences: {
        ...DEFAULT_PREFERENCES,
        theme: "light",
        opacity: 0.85,
        accentColor: "sage",
      },
      activeWidget: makeWidget(),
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

  it("strictly isolates Global vs This Widget values across Widget A, B, and C", async () => {
    const user = userEvent.setup();
    const widgetA = makeWidget({
      id: "widget-a",
      name: "Widget A",
      themeOverride: "dark",
      opacityOverride: 0.6,
      accentOverride: "sky",
    });
    const widgetB = makeWidget({
      id: "widget-b",
      name: "Widget B",
      themeOverride: "light",
      opacityOverride: 0.95,
      accentOverride: "sand",
    });
    const widgetC = makeWidget({
      id: "widget-c",
      name: "Widget C",
    });

    appStore.getState().setActiveWidgetContext(widgetA);
    render(<TitleBar />);

    await user.click(screen.getByRole("button", { name: "Settings" }));

    // In This Widget mode, displays Widget A's overrides (Dark, 60%, Sky)
    expect(screen.getByRole("button", { name: "This Widget" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Accent Sky" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("Background opacity")).toHaveValue("0.6");

    // Switching to Global displays actual Global defaults (Light, 85%, Sage), NOT Widget A overrides!
    await user.click(screen.getByRole("button", { name: "Global" }));
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Accent Sage" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("Background opacity")).toHaveValue("0.85");

    // Editing Global updates Widget C (inheriting) while preserving Widget A and B explicit overrides
    await user.click(screen.getByRole("button", { name: "Dark" }));
    await waitFor(() => expect(appStore.getState().globalPreferences.theme).toBe("dark"));
    expect(appStore.getState().activeWidget?.themeOverride).toBe("dark");
    expect(resolveEffectivePreferences(appStore.getState().globalPreferences, widgetB).theme).toBe(
      "light",
    );
    expect(resolveEffectivePreferences(appStore.getState().globalPreferences, widgetC).theme).toBe(
      "dark",
    );

    // Resetting Widget A restores global values
    await user.click(screen.getByRole("button", { name: "Reset widget to global" }));
    await waitFor(() => {
      const w = appStore.getState().activeWidget;
      expect(w?.themeOverride).toBeNull();
      expect(w?.accentOverride).toBeNull();
      expect(w?.opacityOverride).toBeNull();
    });
  });

  it("flushes pending opacity changes on immediate Escape, outside click, and scope switch", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <TitleBar />
      </div>,
    );

    // 1. Immediate Escape after slider change commits value instead of dropping it
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const slider = screen.getByLabelText("Background opacity");
    fireEvent.change(slider, { target: { value: "0.71" } });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(appStore.getState().globalPreferences.opacity).toBeCloseTo(0.71, 2));

    // 2. Immediate outside click after slider change commits value
    await user.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Background opacity"), { target: { value: "0.64" } });
    fireEvent.mouseDown(screen.getByTestId("outside"));
    await waitFor(() => expect(appStore.getState().globalPreferences.opacity).toBeCloseTo(0.64, 2));

    // 3. Scope switch during pending adjustment commits to original scope before switching
    await user.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Background opacity"), { target: { value: "0.58" } });
    await user.click(screen.getByRole("button", { name: "This Widget" }));
    await waitFor(() => expect(appStore.getState().globalPreferences.opacity).toBeCloseTo(0.58, 2));
    expect(appStore.getState().activeWidget?.opacityOverride).toBeNull();

    vi.useRealTimers();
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

  it("returns relevant results for all required Settings search terms", () => {
    const terms = [
      "dark mode",
      "opacity",
      "font",
      "startup",
      "notifications",
      "reminder",
      "sound",
      "shortcut",
      "backup",
      "export",
      "import",
      "widget",
      "sticky note",
      "focus",
      "background",
      "image",
      "reset",
    ];
    for (const term of terms) {
      const results = searchSettings(term);
      expect(results.length, `Expected search results for "${term}"`).toBeGreaterThan(0);
    }
    expect(SETTINGS_SEARCH_ITEMS.every((item) => item.anchorId.startsWith("setting-"))).toBe(true);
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

  it("LiveWidgetPreview reflects overrides without mutating global preferences", () => {
    appStore.setState({
      activeWidget: makeWidget({
        id: "w2",
        name: "Work Widget",
        themeOverride: "dark",
        opacityOverride: 0.68,
      }),
    });
    render(<LiveWidgetPreview />);
    expect(screen.getByText("Widget Override")).toBeInTheDocument();
    expect(screen.getByText(/dark mode, 68% opacity/i)).toBeInTheDocument();
    expect(appStore.getState().globalPreferences.theme).toBe("light");
    expect(appStore.getState().globalPreferences.opacity).toBe(0.85);
  });
});
