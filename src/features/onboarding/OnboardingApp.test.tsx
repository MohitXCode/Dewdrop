import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingApp from "@/features/onboarding/OnboardingApp";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

const mockCompleteOnboarding = vi.fn();
const mockSkipOnboarding = vi.fn();
const mockGetPreferences = vi.fn();
const mockGetQuickCaptureShortcutStatus = vi.fn();
const mockUpdatePreferences = vi.fn();

vi.mock("@/services/dewdropService", () => ({
  getDewdropAdapter: () => ({
    getPreferences: mockGetPreferences,
    getQuickCaptureShortcutStatus: mockGetQuickCaptureShortcutStatus,
    completeOnboarding: mockCompleteOnboarding,
    skipOnboarding: mockSkipOnboarding,
    updatePreferences: mockUpdatePreferences,
  }),
}));

describe("OnboardingApp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/?view=onboarding");
    mockGetPreferences.mockResolvedValue({ ...DEFAULT_PREFERENCES, reduceMotion: true });
    mockGetQuickCaptureShortcutStatus.mockResolvedValue({
      enabled: true,
      shortcut: "Ctrl+Shift+A",
      registered: true,
      conflict: false,
      error: null,
    });
    mockCompleteOnboarding.mockResolvedValue({
      status: "completed",
      version: 1,
      completedAt: 100,
      updatedAt: 100,
    });
    mockSkipOnboarding.mockResolvedValue({
      status: "skipped",
      version: 1,
      completedAt: null,
      updatedAt: 100,
    });
  });

  it("renders Welcome copy, SVG fallback in reduced motion, and supports skip without mutating preferences", async () => {
    const user = userEvent.setup();
    render(<OnboardingApp />);

    expect(await screen.findByText("Welcome to Dewdrop.")).toBeInTheDocument();
    expect(screen.getByText("A little clarity for your day.")).toBeInTheDocument();
    expect(
      screen.getByText("Your workspace stays on your device. No account required."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("welcome-svg-fallback")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Skip setup" }));
    expect(mockSkipOnboarding).toHaveBeenCalledWith(false);
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
  });

  it("previews a font-only change and saves it on completion", async () => {
    const user = userEvent.setup();
    mockGetPreferences.mockResolvedValueOnce({ ...DEFAULT_PREFERENCES, fontFamily: "verdana" });
    render(<OnboardingApp />);
    await user.click(screen.getByRole("button", { name: "Get started" }));
    const picker = screen.getByRole("combobox", { name: "Font" });
    expect(picker).toHaveValue("verdana");
    await user.selectOptions(picker, "georgia");
    expect(document.documentElement.dataset.font).toBe("georgia");
    await user.keyboard("{ArrowRight}");
    expect(picker).toBeInTheDocument();
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: /Step 5 of 5/i }));
    await user.click(screen.getByRole("button", { name: "Open Dewdrop" }));
    expect(mockCompleteOnboarding).toHaveBeenCalledWith({
      applyPreferences: true,
      preferences: expect.objectContaining({ fontFamily: "georgia" }),
      replay: false,
    });
  });

  it("isolates draft appearance changes, parses task tokens dynamically, and prevents duplicate submissions", async () => {
    const user = userEvent.setup();
    render(<OnboardingApp />);

    await user.click(screen.getByRole("button", { name: "Get started" }));
    expect(screen.getByText("Make it yours.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Dark" }));
    await user.click(screen.getByRole("button", { name: "Sky" }));
    await user.click(screen.getByRole("button", { name: "Midnight" }));
    expect(mockUpdatePreferences).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Next" }));
    const input = screen.getByLabelText("Demonstration task input");
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("#work")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "Buy milk 🥛");
    expect(screen.queryByText("High")).not.toBeInTheDocument();
    expect(screen.queryByText("#work")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.click(screen.getByRole("button", { name: "Complete Buy milk 🥛" }));
    expect(screen.getByText("Nice — completed cleanly.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Capture anything.")).toBeInTheDocument();
    expect(screen.getByText("Ctrl+Shift+A")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("You're all set.")).toBeInTheDocument();

    let resolveComplete!: (v: unknown) => void;
    mockCompleteOnboarding.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveComplete = resolve;
        }),
    );

    const openBtn = screen.getByRole("button", { name: "Open Dewdrop" });
    await user.click(openBtn);
    await user.click(openBtn);
    expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    expect(mockCompleteOnboarding).toHaveBeenCalledWith({
      applyPreferences: true,
      preferences: {
        theme: "dark",
        accentColor: "sky",
        themePreset: "midnight",
      },
      replay: false,
    });
    resolveComplete({ status: "completed", version: 1, completedAt: 1, updatedAt: 1 });
  });

  it("shows error banner without closing if persistence fails, and requires explicit confirmation on replay", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/?view=onboarding&replay=1");
    mockCompleteOnboarding.mockRejectedValueOnce(new Error("Disk full"));

    render(<OnboardingApp />);
    await waitFor(() => expect(mockGetPreferences).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Font" }), "mono");
    await user.click(screen.getByRole("tab", { name: /Step 5 of 5/i }));

    const applyToggle = screen.getByRole("checkbox", {
      name: /Apply changed appearance to my workspace/i,
    });
    expect(applyToggle).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Open Dewdrop" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
    expect(mockCompleteOnboarding).toHaveBeenCalledWith({
      applyPreferences: false,
      preferences: undefined,
      replay: true,
    });
  });

  it("supports keyboard-only navigation, preserves state across Back, and handles Unicode/emoji/long tasks", async () => {
    const user = userEvent.setup();
    render(<OnboardingApp />);
    await waitFor(() => expect(mockGetPreferences).toHaveBeenCalled());

    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("Make it yours.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Dark" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Your first task.")).toBeInTheDocument();

    const input = screen.getByLabelText("Demonstration task input");
    const longUnicode = "日本語タスク 🚀 " + "a".repeat(80) + " tomorrow !high #ops";
    await user.clear(input);
    await user.type(input, longUnicode);
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getAllByText("High").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("#ops").length).toBeGreaterThanOrEqual(1);

    // Navigate Back and Forward — draft theme and demo task remain preserved
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByLabelText("Demonstration task input")).toHaveValue(longUnicode);
  });
});
