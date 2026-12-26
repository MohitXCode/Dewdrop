import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TitleBar } from "@/components/layout/TitleBar";
import { KeyboardShortcutsPanel } from "@/features/help/KeyboardShortcutsPanel";
import { TaskComposer } from "@/features/tasks/TaskComposer";
import { TaskList } from "@/features/tasks/TaskList";
import { FocusModeView } from "@/features/focus/FocusModeView";
import { SettingsPanel } from "@/features/settings/SettingsPanel";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("Phase 38C.5 UX & feature discoverability", () => {
  it("renders organized More actions launcher with dynamic shortcut hints", async () => {
    const user = userEvent.setup();
    appStore.setState({
      preferences: {
        ...DEFAULT_PREFERENCES,
        quickCaptureEnabled: true,
        quickCaptureShortcut: "Ctrl+Alt+Q",
      },
    });
    render(<TitleBar />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    const menu = screen.getByRole("menu", { name: "More actions" });
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Search tasks/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Quick Capture/i })).toHaveTextContent(
      "Ctrl+Alt+Q",
    );
    expect(screen.getByRole("menuitem", { name: /New Sticky Note/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Focus Mode/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Time History/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Productivity Insights/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Manage Widgets/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Manage Notes/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Keyboard Shortcuts/i })).toBeInTheDocument();
  });

  it("renders KeyboardShortcutsPanel with all 8 categories, dynamic shortcuts, and filter", async () => {
    const user = userEvent.setup();
    appStore.setState({
      preferences: {
        ...DEFAULT_PREFERENCES,
        globalShortcut: "Alt+Space",
        quickCaptureShortcut: "Ctrl+Alt+Q",
      },
    });
    render(<KeyboardShortcutsPanel />);
    for (const heading of [
      "General",
      "Task management",
      "Search and filtering",
      "Quick Capture",
      "Sticky Notes",
      "Focus and time tracking",
      "Window management",
      "Click-through recovery",
    ]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText("Space")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Filter keyboard shortcuts"), "Sticky");
    expect(screen.getByText("Create new Sticky Note")).toBeInTheDocument();
    expect(screen.queryByText("Search tasks & #tags")).not.toBeInTheDocument();
  });

  it("shows dismissible Quick tips in empty Inbox and persists dismissal", async () => {
    const user = userEvent.setup();
    const updatePreferences = vi.fn().mockResolvedValue(undefined);
    appStore.setState({
      tasks: [],
      isLoading: false,
      activeSmartView: null,
      preferences: {
        ...DEFAULT_PREFERENCES,
        selectedListId: "default",
        emptyGuidanceDismissed: false,
      },
      updatePreferences,
    });
    render(<TaskList />);
    expect(screen.getByText("Quick tips")).toBeInTheDocument();
    expect(screen.getByText("Review proposal tomorrow !high #work")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(updatePreferences).toHaveBeenCalledWith({ emptyGuidanceDismissed: true });
  });

  it("exposes explicit accessible name on TaskComposer and idle task selector in FocusModeView", () => {
    appStore.setState({
      tasks: [
        {
          id: "t-open",
          listId: "default",
          title: "Write architecture notes",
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
        },
      ],
    });
    render(
      <>
        <TaskComposer />
        <FocusModeView />
      </>,
    );
    expect(screen.getByLabelText("New task title")).toBeInTheDocument();
    expect(screen.getByLabelText("Link focus session to task")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Write architecture notes" })).toBeInTheDocument();
  });

  it("explains attachment path-reference backups in Settings Data and one-time close-to-tray", async () => {
    const user = userEvent.setup();
    const updatePreferences = vi.fn().mockResolvedValue(undefined);
    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES, trayCloseExplained: false },
      updatePreferences,
    });
    const { unmount } = render(<TitleBar />);
    await user.click(screen.getByRole("button", { name: "Close widget to tray" }));
    expect(screen.getByText(/Dewdrop stays in the system tray/i)).toBeInTheDocument();
    expect(updatePreferences).toHaveBeenCalledWith({ trayCloseExplained: true });
    unmount();

    appStore.setState({ settingsSection: "data" });
    render(<SettingsPanel />);
    expect(screen.getByText(/stored as path references only/i)).toBeInTheDocument();
  });

  it("hides Focus Mode task selector during break sessions", () => {
    const prevFocus = appStore.getState().focusState;
    appStore.setState({
      tasks: [
        {
          id: "t1",
          listId: "default",
          title: "Write architecture notes",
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
        },
      ],
      focusState: {
        ...prevFocus,
        status: "idle",
        sessionType: "longBreak",
      },
    });
    render(<FocusModeView />);
    expect(screen.queryByLabelText("Link focus session to task")).not.toBeInTheDocument();
    expect(screen.getByText(/Long break · not tracked to tasks/i)).toBeInTheDocument();
  });

  it("cancels pending tray hide if user refocuses during the 1.8s delay", () => {
    vi.useFakeTimers();
    try {
      const hideWindow = vi.fn().mockResolvedValue(undefined);
      const updatePreferences = vi.fn().mockResolvedValue(undefined);
      appStore.setState({
        preferences: { ...DEFAULT_PREFERENCES, trayCloseExplained: false },
        hideWindow,
        updatePreferences,
      });
      render(<TitleBar />);
      const closeBtn = screen.getByRole("button", { name: "Close widget to tray" });
      fireEvent.click(closeBtn);
      expect(hideWindow).not.toHaveBeenCalled();

      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(2000);
      expect(hideWindow).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
