import { useMemo } from "react";
import { OnboardingStage } from "@/features/onboarding/motion/OnboardingStage";
import { createCompletionSceneFactory } from "@/features/onboarding/motion/scenes/completionScene";
import { OnboardingPreview } from "@/features/onboarding/OnboardingPreview";
import type { AccentColor, ThemeMode, ThemePreset } from "@/types/preferences";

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
  const sceneFactory = useMemo(
    () => createCompletionSceneFactory(accent, preset),
    [accent, preset],
  );

  return (
    <div className="flex w-full max-w-[520px] flex-col items-center gap-2 text-center">
      <h1 className="m-0 text-[26px] font-semibold tracking-tight">You&apos;re all set.</h1>
      <p className="m-0 text-[14px]" style={{ color: "var(--text-secondary)" }}>
        Your workspace is ready whenever you are.
      </p>

      <OnboardingStage
        width={440}
        height={164}
        reduceMotion={reduceMotion}
        theme={theme}
        ariaLabel="3D Dewdrop workspace composition"
        testId="completion-3d-stage"
        createScene={sceneFactory}
        fallback={
          <div className="w-full max-w-[440px]">
            <OnboardingPreview theme={theme} accent={accent} preset={preset} compact showNote />
          </div>
        }
      />

      {isReplay && hasAppearanceChanges && (
        <label
          className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-[12px]"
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
