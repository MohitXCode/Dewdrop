import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/ui/BrandMark";

export interface WelcomeStepProps {
  reduceMotion: boolean;
}

export function WelcomeStep({ reduceMotion }: WelcomeStepProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [show3D, setShow3D] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const prefersReduced =
      reduceMotion ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    if (prefersReduced) {
      return;
    }

    let cancelled = false;
    let disposeFn: (() => void) | null = null;

    void (async () => {
      try {
        const mod = await import("./dewdrop3dLogo");
        if (cancelled || !mod.supportsWebGL() || !canvasRef.current) return;
        const controller = await mod.mountDewdrop3DLogo(canvasRef.current, {
          onSettled: () => {
            if (!cancelled) setSettled(true);
          },
          onContextLost: () => {
            if (!cancelled) setShow3D(false);
          },
        });
        if (cancelled) {
          controller?.dispose();
          return;
        }
        if (controller) {
          disposeFn = controller.dispose;
          setShow3D(true);
        }
      } catch {
        // Keep official SVG fallback visible
      }
    })();

    return () => {
      cancelled = true;
      disposeFn?.();
    };
  }, [reduceMotion]);

  return (
    <div className="flex w-full max-w-[520px] flex-col items-center gap-3 text-center">
      <div
        className="relative grid h-[136px] w-[136px] place-items-center"
        data-testid="welcome-logo-stage"
        data-3d-active={show3D ? "true" : "false"}
        data-3d-settled={settled ? "true" : "false"}
      >
        <canvas
          ref={canvasRef}
          width={136}
          height={136}
          aria-label="Dewdrop logo"
          className={show3D ? "block h-[136px] w-[136px]" : "hidden"}
        />
        {!show3D && (
          <div
            className="grid h-[84px] w-[84px] place-items-center rounded-[22px] shadow-md"
            style={{ background: "var(--surface-row)" }}
            data-testid="welcome-svg-fallback"
          >
            <BrandMark variant="gradient" size={48} />
          </div>
        )}
      </div>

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
        className="m-0 rounded-full px-3.5 py-1 text-[12px]"
        style={{ background: "var(--surface-row)", color: "var(--text-muted)" }}
      >
        Your workspace stays on your device. No account required.
      </p>
    </div>
  );
}
