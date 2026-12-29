import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WelcomeStep } from "@/features/onboarding/WelcomeStep";

const mockDispose = vi.fn();
const mockSetTheme = vi.fn();
const mockRenderAt = vi.fn();
const mockSetPaused = vi.fn();
let capturedOnContextLost: (() => void) | undefined;

vi.mock("@/features/onboarding/dewdrop3dLogo", () => ({
  supportsWebGL: () => true,
  mountDewdrop3DLogo: vi.fn(async (_canvas, opts) => {
    capturedOnContextLost = opts?.onContextLost;
    opts?.onReady?.();
    return {
      setTheme: mockSetTheme,
      setPaused: mockSetPaused,
      renderAt: mockRenderAt,
      dispose: mockDispose,
    };
  }),
}));

describe("WelcomeStep 3D & fallback lifecycle", () => {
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

  it("mounts 3D canvas when WebGL is available, forwards theme changes, and disposes on unmount", async () => {
    const { rerender, unmount } = render(<WelcomeStep reduceMotion={false} theme="light" />);

    const stage = screen.getByTestId("welcome-logo-stage");
    await waitFor(() => expect(stage).toHaveAttribute("data-3d-active", "true"));
    expect(screen.queryByTestId("welcome-svg-fallback")).not.toBeInTheDocument();

    rerender(<WelcomeStep reduceMotion={false} theme="dark" />);
    await waitFor(() => expect(mockSetTheme).toHaveBeenCalledWith("dark"));

    unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it("falls back to clean transparent SVG when WebGL context is lost", async () => {
    render(<WelcomeStep reduceMotion={false} theme="light" />);
    const stage = screen.getByTestId("welcome-logo-stage");
    await waitFor(() => expect(stage).toHaveAttribute("data-3d-active", "true"));

    act(() => {
      capturedOnContextLost?.();
    });

    expect(await screen.findByTestId("welcome-svg-fallback")).toBeInTheDocument();
    expect(stage).toHaveAttribute("data-3d-active", "false");
  });

  it("renders transparent SVG fallback when WebGL is unavailable", () => {
    Object.defineProperty(window, "WebGLRenderingContext", {
      configurable: true,
      value: undefined,
    });

    render(<WelcomeStep reduceMotion={false} theme="dark" />);
    expect(screen.getByTestId("welcome-svg-fallback")).toBeInTheDocument();
    expect(screen.getByTestId("welcome-logo-stage")).toHaveAttribute("data-3d-active", "false");
  });
});
