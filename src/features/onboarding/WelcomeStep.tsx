import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/ui/BrandMark";
import type { Dewdrop3DLogoController } from "@/features/onboarding/dewdrop3dLogo";
import type { ThemeMode } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface WelcomeStepProps {
  reduceMotion: boolean;
  theme?: ThemeMode;
}

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

function prefersOsReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

export function WelcomeStep({ reduceMotion, theme = "system" }: WelcomeStepProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Dewdrop3DLogoController | null>(null);

  const [osReducedMotion, setOsReducedMotion] = useState(prefersOsReducedMotion);
  const [osDark, setOsDark] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );
  const [webglAvailable] = useState(isWebGLSupported);
  const [contextLost, setContextLost] = useState(false);
  const [ready3D, setReady3D] = useState(false);

  const resolvedTheme: "light" | "dark" =
    theme === "light" || theme === "dark" ? theme : osDark ? "dark" : "light";
  const effectiveReducedMotion = reduceMotion || osReducedMotion;
  const shouldUse3D = !effectiveReducedMotion && webglAvailable && !contextLost;

  // Listen for OS color-scheme changes when theme is "system"
  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => setOsDark(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  // Listen for OS prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => setOsReducedMotion(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  // Forward theme changes to an active 3D controller without remounting WebGL
  useEffect(() => {
    controllerRef.current?.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  // Lazy-load Three.js and mount the 3D Dewdrop logo
  useEffect(() => {
    if (!shouldUse3D) {
      return;
    }

    let cancelled = false;
    let mountedController: Dewdrop3DLogoController | null = null;

    void (async () => {
      try {
        const mod = await import("./dewdrop3dLogo");
        if (cancelled || !mod.supportsWebGL() || !canvasRef.current) {
          if (!cancelled) setContextLost(true);
          return;
        }
        const controller = await mod.mountDewdrop3DLogo(canvasRef.current, {
          theme: resolveTheme(theme),
          shadowEl: shadowRef.current,
          onReady: () => {
            if (!cancelled) setReady3D(true);
          },
          onContextLost: () => {
            if (!cancelled) {
              setReady3D(false);
              setContextLost(true);
            }
          },
        });
        if (cancelled) {
          controller?.dispose();
          return;
        }
        if (controller) {
          mountedController = controller;
          controllerRef.current = controller;
        } else {
          setContextLost(true);
        }
      } catch {
        if (!cancelled) {
          setReady3D(false);
          setContextLost(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      controllerRef.current = null;
      mountedController?.dispose();
    };
    // Theme updates are forwarded via controllerRef.current.setTheme() above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldUse3D]);

  const shadowGradient =
    resolvedTheme === "dark"
      ? "radial-gradient(ellipse at center, rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0.18) 48%, rgba(0, 0, 0, 0) 74%)"
      : "radial-gradient(ellipse at center, rgba(22, 42, 35, 0.22) 0%, rgba(22, 42, 35, 0.08) 48%, rgba(22, 42, 35, 0) 74%)";

  return (
    <div className="flex w-full max-w-[520px] flex-col items-center text-center">
      <div
        className="relative mb-3 flex flex-col items-center"
        data-testid="welcome-logo-stage"
        data-3d-active={shouldUse3D && ready3D ? "true" : "false"}
      >
        <div className="relative grid h-[176px] w-[176px] place-items-center">
          {shouldUse3D ? (
            <canvas
              ref={canvasRef}
              width={176}
              height={176}
              aria-label="Dewdrop logo"
              className="block h-[176px] w-[176px] bg-transparent"
              style={{ opacity: 0 }}
            />
          ) : (
            <div className="grid place-items-center" data-testid="welcome-svg-fallback">
              <BrandMark
                variant={resolvedTheme === "dark" ? "gradient-dark" : "gradient"}
                size={122}
              />
            </div>
          )}
        </div>
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none -mt-3 h-[16px] w-[96px] rounded-full"
          style={{
            background: shadowGradient,
            opacity: shouldUse3D ? 0 : 0.8,
          }}
        />
      </div>

      <div
        className={
          effectiveReducedMotion
            ? "flex flex-col items-center gap-2.5"
            : "dewdrop-welcome-text-enter flex flex-col items-center gap-2.5"
        }
      >
        <h1 className="m-0 text-[26px] font-semibold tracking-tight leading-tight">
          Welcome to Dewdrop.
        </h1>
        <p
          className="m-0 max-w-[420px] text-[14.5px] leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          A little clarity for your day.
        </p>
        <p
          className="m-0 mt-0.5 rounded-full px-3.5 py-1 text-[12px]"
          style={{ background: "var(--surface-row)", color: "var(--text-muted)" }}
        >
          Your workspace stays on your device. No account required.
        </p>
      </div>
    </div>
  );
}
