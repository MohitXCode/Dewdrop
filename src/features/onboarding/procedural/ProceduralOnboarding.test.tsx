import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompletionStep } from "@/features/onboarding/CompletionStep";
import { FirstTaskStep } from "@/features/onboarding/FirstTaskStep";
import { PersonalizationStep } from "@/features/onboarding/PersonalizationStep";
import { QuickCaptureStep } from "@/features/onboarding/QuickCaptureStep";

const mockDispose = vi.fn();
const mockSetTheme = vi.fn();
const mockSetAccent = vi.fn();
const mockSetPreset = vi.fn();
const mockSetCompleted = vi.fn();
const mockReplay = vi.fn();
const mockSetModeAndKeys = vi.fn();

vi.mock("@/features/onboarding/procedural/personalizationScene", () => ({
  mountPersonalizationScene: vi.fn(() => ({
    setTheme: mockSetTheme,
    setAccent: mockSetAccent,
    setPreset: mockSetPreset,
    handlePointerClick: vi.fn(),
    renderAt: vi.fn(),
    resize: vi.fn(),
    dispose: mockDispose,
  })),
}));

vi.mock("@/features/onboarding/procedural/firstTaskScene", () => ({
  mountFirstTaskScene: vi.fn(() => ({
    setTheme: mockSetTheme,
    setCompleted: mockSetCompleted,
    renderAt: vi.fn(),
    resize: vi.fn(),
    dispose: mockDispose,
  })),
}));

vi.mock("@/features/onboarding/procedural/quickCaptureScene", () => ({
  mountQuickCaptureScene: vi.fn(() => ({
    setTheme: mockSetTheme,
    replay: mockReplay,
    setModeAndKeys: mockSetModeAndKeys,
    renderAt: vi.fn(),
    resize: vi.fn(),
    dispose: mockDispose,
  })),
}));

vi.mock("@/features/onboarding/procedural/completionScene", () => ({
  mountCompletionScene: vi.fn(() => ({
    setTheme: mockSetTheme,
    renderAt: vi.fn(),
    resize: vi.fn(),
    dispose: mockDispose,
  })),
}));

describe("Procedural 3D Onboarding Steps 2–5", () => {
  const originalCreateElement = document.createElement.bind(document);
  const originalWebGL = window.WebGLRenderingContext;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "WebGLRenderingContext", {
      configurable: true,
      value: function WebGLRenderingContext() {},
    });
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName === "canvas") {
        vi.spyOn(el as HTMLCanvasElement, "getContext").mockImplementation((id: string) =>
          id === "webgl2" || id === "webgl" ? ({} as WebGLRenderingContext) : null,
        );
      }
      return el;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, "WebGLRenderingContext", {
      configurable: true,
      value: originalWebGL,
    });
  });

  it("mounts Screen 2 Material Studio, forwards accent/preset/theme, and disposes cleanly", async () => {
    const { rerender, unmount } = render(
      <PersonalizationStep
        font="system"
        onChangeFont={vi.fn()}
        theme="light"
        accent="sage"
        preset="dewdrop"
        onChangeTheme={vi.fn()}
        onChangeAccent={vi.fn()}
        onChangePreset={vi.fn()}
      />,
    );

    const stage = screen.getByTestId("personalization-3d-stage");
    await waitFor(() => expect(stage).toHaveAttribute("data-3d-active", "true"));

    rerender(
      <PersonalizationStep
        font="system"
        onChangeFont={vi.fn()}
        theme="dark"
        accent="sky"
        preset="midnight"
        onChangeTheme={vi.fn()}
        onChangeAccent={vi.fn()}
        onChangePreset={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(mockSetTheme).toHaveBeenCalledWith("dark");
      expect(mockSetAccent).toHaveBeenCalledWith("sky");
      expect(mockSetPreset).toHaveBeenCalledWith("midnight");
    });

    unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it("mounts Screen 3 First Task 3D card, forwards completion, and stops auto-demo on input", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender, unmount } = render(
      <FirstTaskStep
        taskInput=""
        onChangeTaskInput={onChange}
        demoTask={{
          title: "Review proposal",
          dueLabel: "Tomorrow",
          priorityLabel: "High",
          priorityColor: "var(--priority-high)",
          tags: ["work"],
          done: false,
        }}
        onSetDemoTask={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("first-task-3d-stage")).toHaveAttribute("data-3d-active", "true"),
    );

    const input = screen.getByLabelText("Demonstration task input");
    await user.type(input, "Call Alex");
    expect(onChange).toHaveBeenCalled();

    rerender(
      <FirstTaskStep
        taskInput="Call Alex"
        onChangeTaskInput={onChange}
        demoTask={{
          title: "Review proposal",
          dueLabel: "Tomorrow",
          priorityLabel: "High",
          priorityColor: "var(--priority-high)",
          tags: ["work"],
          done: true,
        }}
        onSetDemoTask={vi.fn()}
      />,
    );
    await waitFor(() => expect(mockSetCompleted).toHaveBeenCalledWith(true));

    unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it("mounts Screen 4 3D keyboard, supports mode switch and replay, and falls back when WebGL is missing", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <QuickCaptureStep
        quickCaptureEnabled
        quickCaptureShortcut="Ctrl+Shift+A"
        newNoteEnabled
        newNoteShortcut="Ctrl+Shift+N"
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("quick-capture-3d-stage")).toHaveAttribute(
        "data-3d-active",
        "true",
      ),
    );

    await user.click(screen.getByRole("button", { name: /Sticky Note/i }));
    await waitFor(() =>
      expect(mockSetModeAndKeys).toHaveBeenCalledWith("note", ["Ctrl", "Shift", "N"], true),
    );

    await user.click(screen.getByRole("button", { name: /Replay demonstration/i }));
    expect(mockReplay).toHaveBeenCalledTimes(1);
    unmount();

    Object.defineProperty(window, "WebGLRenderingContext", {
      configurable: true,
      value: undefined,
    });
    render(
      <QuickCaptureStep
        quickCaptureEnabled
        quickCaptureShortcut="Ctrl+Shift+A"
        newNoteEnabled
        newNoteShortcut="Ctrl+Shift+N"
      />,
    );
    expect(screen.getByTestId("quick-capture-fallback")).toBeInTheDocument();
  });

  it("handles 20 mount/unmount cycles on Screen 5 without leaking resources and supports reduced-motion fallback", async () => {
    for (let i = 0; i < 20; i++) {
      const { unmount } = render(
        <CompletionStep
          theme="light"
          accent="sage"
          preset="dewdrop"
          isReplay={false}
          hasAppearanceChanges={false}
          applyAppearanceOnReplay={false}
          onToggleApplyOnReplay={vi.fn()}
        />,
      );
      await waitFor(() =>
        expect(screen.getByTestId("completion-3d-stage")).toHaveAttribute("data-3d-active", "true"),
      );
      unmount();
    }
    expect(mockDispose).toHaveBeenCalledTimes(20);

    render(
      <CompletionStep
        theme="dark"
        accent="sky"
        preset="midnight"
        isReplay={false}
        hasAppearanceChanges={false}
        applyAppearanceOnReplay={false}
        onToggleApplyOnReplay={vi.fn()}
        reduceMotion
      />,
    );
    expect(screen.getByTestId("completion-fallback")).toBeInTheDocument();
  });
});
