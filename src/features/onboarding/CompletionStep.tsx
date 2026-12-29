import { useCallback, useRef } from "react";
import { BrandMark } from "@/components/ui/BrandMark";
import { OnboardingPreview } from "@/features/onboarding/OnboardingPreview";
import { mountCompletionScene } from "@/features/onboarding/procedural/completionScene";
import type { ProceduralSceneController } from "@/features/onboarding/procedural/useProceduralStage";
import { useProceduralStage } from "@/features/onboarding/procedural/useProceduralStage";
import type { AccentColor, ThemeMode, ThemePreset } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface CompletionStepProps {
  theme: ThemeMode;
  accent: AccentColor;
  preset: ThemePreset;
  isReplay: boolean;
  hasAppearanceChanges: boolean;
  applyAppearanceOnReplay: boolean;
  onToggleApplyOnReplay: (apply: boolean) => void;
  reduceMotion?: boolean;
}

const ACCENT_HEX: Record<AccentColor, { light: string; dark: string }> = {
  sage: { light: "#467a6b", dark: "#92c5b4" },
  sky: { light: "#4b7f9e", dark: "#8dbdd9" },
  sand: { light: "#8c704b", dark: "#d4b489" },
  slate: { light: "#596370", dark: "#a6b0bd" },
};

export function CompletionStep({
  theme,
  accent,
  preset,
  isReplay,
  hasAppearanceChanges,
  applyAppearanceOnReplay,
  onToggleApplyOnReplay,
  reduceMotion = false,
}: CompletionStepProps) {
  const widgetOverlayRef = useRef<HTMLDivElement | null>(null);
  const noteOverlayRef = useRef<HTMLDivElement | null>(null);
  const timerOverlayRef = useRef<HTMLDivElement | null>(null);
  const resolvedTheme = resolveTheme(theme);

  const mountScene = useCallback(
    (canvas: HTMLCanvasElement, w: number, h: number) =>
      mountCompletionScene(canvas, w, h, {
        theme: resolvedTheme,
        accent,
        preset,
        widgetOverlayEl: widgetOverlayRef.current,
        noteOverlayEl: noteOverlayRef.current,
        timerOverlayEl: timerOverlayRef.current,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { stageRef, canvasRef, canUse3D, ready } = useProceduralStage<ProceduralSceneController>({
    reduceMotion,
    theme: resolvedTheme,
    mountScene,
  });

  const isDark = resolvedTheme === "dark";
  const accentHex = isDark ? ACCENT_HEX[accent].dark : ACCENT_HEX[accent].light;

  return (
    <div className="flex w-full max-w-[540px] flex-col items-center gap-2.5 text-center">
      <h1 className="m-0 text-[26px] font-semibold tracking-tight">You&apos;re all set.</h1>
      <p className="m-0 text-[14px]" style={{ color: "var(--text-secondary)" }}>
        Your workspace is ready whenever you are.
      </p>

      <div
        ref={stageRef}
        className="relative grid h-[210px] w-full max-w-[480px] place-items-center overflow-hidden"
        data-testid="completion-3d-stage"
        data-3d-active={canUse3D && ready ? "true" : "false"}
      >
        {canUse3D ? (
          <>
            <canvas
              ref={canvasRef}
              aria-label="Personalized Dewdrop 3D workspace preview"
              className="block h-full w-full bg-transparent"
            />
            {/* Element A live DOM overlay */}
            <div
              ref={widgetOverlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute flex w-[184px] flex-col gap-1.5 p-2.5 text-left"
              style={{ opacity: 0, color: "var(--text-primary)" }}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5">
                  <BrandMark variant={isDark ? "gradient-dark" : "gradient"} size={13} />
                  <span>Inbox</span>
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[9.5px] font-medium"
                  style={{ background: "var(--surface-row)", color: accentHex }}
                >
                  Ready
                </span>
              </div>
              <div
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[10.5px]"
                style={{ background: "var(--surface-row)" }}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full border-2"
                  style={{ borderColor: accentHex }}
                />
                <span>Your inbox is clear.</span>
              </div>
            </div>

            {/* Element B live DOM overlay */}
            <div
              ref={noteOverlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute flex w-[114px] flex-col gap-1 p-2 text-left"
              style={{
                opacity: 0,
                color: isDark ? "#f6ebc9" : "#3a321d",
              }}
            >
              <div className="text-[10px] font-semibold">Quick Note</div>
              <div className="text-[9.5px] opacity-85">• Review weekly goals</div>
            </div>

            {/* Element C live DOM tabular-nums countdown */}
            <div
              ref={timerOverlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute flex flex-col items-center justify-center"
              style={{ opacity: 0, color: "var(--text-primary)" }}
            >
              <span className="text-[12.5px] font-semibold tabular-nums tracking-tight">25:00</span>
              <span className="text-[8.5px] uppercase tracking-wider" style={{ color: accentHex }}>
                Focus
              </span>
            </div>
          </>
        ) : (
          <div className="w-full max-w-[440px]" data-testid="completion-fallback">
            <OnboardingPreview theme={theme} accent={accent} preset={preset} compact showNote />
          </div>
        )}
      </div>

      {isReplay && hasAppearanceChanges && (
        <label
          className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12px]"
          style={{
            background: "var(--surface-row)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <input
            type="checkbox"
            checked={applyAppearanceOnReplay}
            onChange={(e) => onToggleApplyOnReplay(e.target.checked)}
          />
          <span>Apply changed appearance to my workspace</span>
        </label>
      )}

      <p className="m-0 text-[12px]" style={{ color: "var(--text-muted)" }}>
        You can replay this introduction from Settings.
      </p>
    </div>
  );
}
