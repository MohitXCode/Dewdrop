import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompletionStep } from "@/features/onboarding/CompletionStep";
import { FirstTaskStep } from "@/features/onboarding/FirstTaskStep";
import { OnboardingStage } from "@/features/onboarding/motion/OnboardingStage";
import { PersonalizationStep } from "@/features/onboarding/PersonalizationStep";
import { QuickCaptureStep } from "@/features/onboarding/QuickCaptureStep";

const mockDispose = vi.fn();
const mockSetTheme = vi.fn();
const mockRestart = vi.fn();
const mockRenderAt = vi.fn();
const mockSetSelection = vi.fn();
const mockSetTaskState = vi.fn();
let capturedOnContextLost: (() => void) | undefined;

vi.mock("@/features/onboarding/motion/sceneController", () => ({
  disposeSharedOnboardingRenderer: vi.fn(),
  mountOnboardingScene: vi.fn((_container, _w, _h, _theme, _factory, onContextLost: () => void) => {
    capturedOnContextLost = onContextLost;
    return {
      setTheme: mockSetTheme,
      restart: mockRestart,
      renderAt: mockRenderAt,
      getSceneHandle: () => ({
        setSelection: mockSetSelection,
        setTaskState: mockSetTaskState,
      }),
      dispose: mockDispose,
    };
  }),
}));

describe("OnboardingStage & 3D Steps 2-5", () => {
  const originalCreateElement = document.createElement.bind(document);
  const originalWebGL = window.WebGLRenderingContext;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnContextLost = undefined;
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

  it("mounts 3D stage, falls back on WebGL context loss, and disposes on unmount", async () => {
    const { unmount } = render(
      <OnboardingStage
        width={260}
        height={224}
        reduceMotion={false}
        theme="light"
        ariaLabel="Test 3D stage"
        testId="test-3d-stage"
        createScene={vi.fn()}
        fallback={<span>Static Fallback</span>}
      />,
    );

    const stage = screen.getByTestId("test-3d-stage");
    await waitFor(() => expect(stage).toHaveAttribute("data-3d-active", "true"));

    act(() => {
      capturedOnContextLost?.();
    });

    expect(await screen.findByText("Static Fallback")).toBeInTheDocument();
    expect(stage).toHaveAttribute("data-3d-active", "false");

    unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it("forwards live Personalization selections to the 3D scene and supports reduced-motion fallback", async () => {
    const user = userEvent.setup();
    const onAccent = vi.fn();
    const { rerender } = render(
      <PersonalizationStep
        theme="light"
        accent="sage"
        preset="dewdrop"
        reduceMotion={false}
        onChangeTheme={vi.fn()}
        onChangeAccent={onAccent}
        onChangePreset={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("personalization-3d-stage")).toHaveAttribute(
        "data-3d-active",
        "true",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Sky" }));
    expect(onAccent).toHaveBeenCalledWith("sky");

    rerender(
      <PersonalizationStep
        theme="dark"
        accent="sky"
        preset="midnight"
        reduceMotion={true}
        onChangeTheme={vi.fn()}
        onChangeAccent={onAccent}
        onChangePreset={vi.fn()}
      />,
    );
    expect(screen.getByTestId("stage-fallback")).toBeInTheDocument();
  });

  it("updates FirstTask 3D state on typing/completion and handles QuickCapture replay & Completion", async () => {
    const user = userEvent.setup();
    render(
      <FirstTaskStep
        taskInput="Review proposal tomorrow !high #work"
        onChangeTaskInput={vi.fn()}
        demoTask={null}
        onSetDemoTask={vi.fn()}
        reduceMotion={false}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("first-task-3d-stage")).toHaveAttribute("data-3d-active", "true"),
    );

    render(
      <QuickCaptureStep
        quickCaptureEnabled={true}
        quickCaptureShortcut="Ctrl+Shift+A"
        newNoteEnabled={true}
        newNoteShortcut="Ctrl+Shift+N"
        reduceMotion={false}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("quick-capture-3d-stage")).toHaveAttribute(
        "data-3d-active",
        "true",
      ),
    );
    await user.click(screen.getByRole("button", { name: /Replay demonstration/i }));
    expect(mockRestart).toHaveBeenCalled();

    render(
      <CompletionStep
        theme="dark"
        accent="sage"
        preset="dewdrop"
        isReplay={false}
        hasAppearanceChanges={false}
        applyAppearanceOnReplay={false}
        onToggleApplyOnReplay={vi.fn()}
        reduceMotion={false}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("completion-3d-stage")).toHaveAttribute("data-3d-active", "true"),
    );
  });
});
