import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ThemeMode } from "@/types/preferences";
import { prefersOsReducedMotion, supportsWebGL } from "./motionTokens";
import type { MountedSceneSession, OnboardingSceneFactory } from "./sceneController";
import type { StudioTheme } from "./studioLighting";

export interface OnboardingStageProps {
  width: number;
  height: number;
  reduceMotion: boolean;
  theme: ThemeMode;
  ariaLabel: string;
  testId?: string;
  createScene: OnboardingSceneFactory;
  fallback: ReactNode;
  onSessionReady?: (session: MountedSceneSession) => void;
  className?: string;
}

export function OnboardingStage({
  width,
  height,
  reduceMotion,
  theme,
  ariaLabel,
  testId,
  createScene,
  fallback,
  onSessionReady,
  className = "",
}: OnboardingStageProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef<MountedSceneSession | null>(null);
  const createSceneRef = useRef(createScene);
  const onSessionReadyRef = useRef(onSessionReady);

  useEffect(() => {
    createSceneRef.current = createScene;
    onSessionReadyRef.current = onSessionReady;
  });

  const [osReducedMotion, setOsReducedMotion] = useState(prefersOsReducedMotion);
  const [osDark, setOsDark] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );
  const [webglAvailable] = useState(supportsWebGL);
  const [contextLost, setContextLost] = useState(false);
  const [ready3D, setReady3D] = useState(false);

  const resolvedTheme: StudioTheme =
    theme === "light" || theme === "dark" ? theme : osDark ? "dark" : "light";
  const effectiveReducedMotion = reduceMotion || osReducedMotion;
  const shouldUse3D = !effectiveReducedMotion && webglAvailable && !contextLost;

  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => setOsDark(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => setOsReducedMotion(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    sessionRef.current?.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (!shouldUse3D) {
      return;
    }

    let cancelled = false;
    let mountedSession: MountedSceneSession | null = null;

    void (async () => {
      try {
        const mod = await import("./sceneController");
        if (cancelled || !slotRef.current) return;
        const session = mod.mountOnboardingScene(
          slotRef.current,
          width,
          height,
          resolvedTheme,
          createSceneRef.current,
          () => {
            if (!cancelled) {
              setReady3D(false);
              setContextLost(true);
            }
          },
        );
        if (cancelled) {
          session?.dispose();
          return;
        }
        if (session) {
          mountedSession = session;
          sessionRef.current = session;
          setReady3D(true);
          onSessionReadyRef.current?.(session);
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
      sessionRef.current = null;
      mountedSession?.dispose();
    };
    // Theme updates are forwarded via sessionRef.current.setTheme()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldUse3D, width, height]);

  return (
    <div
      className={`relative flex items-center justify-center ${className}`}
      style={{ width: `${width}px`, height: `${height}px`, maxWidth: "100%" }}
      data-testid={testId}
      data-3d-active={shouldUse3D && ready3D ? "true" : "false"}
    >
      {shouldUse3D ? (
        <div
          ref={slotRef}
          role="img"
          aria-label={ariaLabel}
          className="h-full w-full bg-transparent"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center"
          data-testid="stage-fallback"
        >
          {fallback}
        </div>
      )}
    </div>
  );
}
