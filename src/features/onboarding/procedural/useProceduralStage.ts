import { useEffect, useRef, useState } from "react";
import { supportsWebGL } from "@/features/onboarding/procedural/studioCore";

export interface ProceduralSceneController {
  setTheme?: (theme: "light" | "dark") => void;
  renderAt: (tSeconds: number) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export interface UseProceduralStageOptions<TController extends ProceduralSceneController> {
  reduceMotion: boolean;
  theme: "light" | "dark";
  mountScene: (
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
  ) => Promise<TController | null> | TController | null;
  onFrame?: (tSeconds: number, controller: TController) => void;
}

export function useProceduralStage<TController extends ProceduralSceneController>({
  reduceMotion,
  theme,
  mountScene,
  onFrame,
}: UseProceduralStageOptions<TController>) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<TController | null>(null);
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  const [osReducedMotion, setOsReducedMotion] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [webglAvailable] = useState(supportsWebGL);
  const [contextLost, setContextLost] = useState(false);
  const [ready, setReady] = useState(false);

  const effectiveReducedMotion = reduceMotion || osReducedMotion;
  const canUse3D = !effectiveReducedMotion && webglAvailable && !contextLost;

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setOsReducedMotion(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    controllerRef.current?.setTheme?.(theme);
  }, [theme]);

  useEffect(() => {
    if (!canUse3D) return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let cancelled = false;
    let rafId = 0;
    let startPerf = 0;
    let pausedAtPerf = 0;
    let totalPausedMs = 0;
    let mounted: TController | null = null;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (!cancelled) {
        setReady(false);
        setContextLost(true);
      }
    };

    canvas.addEventListener("webglcontextlost", handleContextLost);

    const rect = stage.getBoundingClientRect();
    const initW = Math.max(180, Math.round(rect.width || 300));
    const initH = Math.max(160, Math.round(rect.height || 240));

    const tick = (now: number) => {
      if (cancelled || document.hidden || !mounted) {
        rafId = 0;
        return;
      }
      if (!startPerf) startPerf = now;
      const elapsed = Math.max(0, (now - startPerf - totalPausedMs) / 1000);
      mounted.renderAt(elapsed);
      onFrameRef.current?.(elapsed, mounted);
      rafId = requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (!mounted) return;
      if (document.hidden) {
        if (!pausedAtPerf && startPerf) pausedAtPerf = performance.now();
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        if (pausedAtPerf && startPerf) {
          totalPausedMs += performance.now() - pausedAtPerf;
          pausedAtPerf = 0;
        }
        if (!rafId) rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !mounted) return;
        const w = Math.max(180, Math.round(entry.contentRect.width));
        const h = Math.max(160, Math.round(entry.contentRect.height));
        mounted.resize(w, h);
      });
      ro.observe(stage);
    }

    void (async () => {
      try {
        const ctrl = await mountScene(canvas, initW, initH);
        if (cancelled) {
          ctrl?.dispose();
          return;
        }
        if (!ctrl) {
          setContextLost(true);
          return;
        }
        mounted = ctrl;
        controllerRef.current = ctrl;
        ctrl.renderAt(0);
        onFrameRef.current?.(0, ctrl);
        setReady(true);
        if (!document.hidden) {
          rafId = requestAnimationFrame(tick);
        }
      } catch {
        if (!cancelled) {
          setReady(false);
          setContextLost(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      ro?.disconnect();
      controllerRef.current = null;
      mounted?.dispose();
    };
    // mountScene is intentionally initialized per mount/canUse3D transition
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUse3D]);

  return {
    stageRef,
    canvasRef,
    controllerRef,
    canUse3D,
    ready,
    effectiveReducedMotion,
  };
}
