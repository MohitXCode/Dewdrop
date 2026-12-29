import { useEffect, useMemo, useRef } from "react";
import { Check } from "lucide-react";
import { OnboardingStage } from "@/features/onboarding/motion/OnboardingStage";
import type { MountedSceneSession } from "@/features/onboarding/motion/sceneController";
import {
  createPersonalizationSceneFactory,
  type PersonalizationSceneHandle,
} from "@/features/onboarding/motion/scenes/personalizationScene";
import { OnboardingPreview } from "@/features/onboarding/OnboardingPreview";
import type { AccentColor, ThemeMode, ThemePreset } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface PersonalizationStepProps {
  theme: ThemeMode;
  accent: AccentColor;
  preset: ThemePreset;
  reduceMotion?: boolean;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeAccent: (accent: AccentColor) => void;
  onChangePreset: (preset: ThemePreset) => void;
}

const MODES: { id: ThemeMode; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

const ACCENTS: { id: AccentColor; label: string; color: string }[] = [
  { id: "sage", label: "Sage", color: "#467a6b" },
  { id: "sky", label: "Sky", color: "#4b7f9e" },
  { id: "sand", label: "Sand", color: "#8c704b" },
  { id: "slate", label: "Slate", color: "#596370" },
];

const PRESETS: { id: ThemePreset; label: string; swatch: string }[] = [
  { id: "dewdrop", label: "Dewdrop", swatch: "#467a6b" },
  { id: "midnight", label: "Midnight", swatch: "#1e293b" },
  { id: "forest", label: "Forest", swatch: "#1f332a" },
  { id: "ocean", label: "Ocean", swatch: "#4b7f9e" },
];

export function PersonalizationStep({
  theme,
  accent,
  preset,
  reduceMotion = false,
  onChangeTheme,
  onChangeAccent,
  onChangePreset,
}: PersonalizationStepProps) {
  const sessionRef = useRef<MountedSceneSession | null>(null);
  const sceneFactory = useMemo(
    () => createPersonalizationSceneFactory(accent, preset),
    // Initial scene creation only; live changes are pushed via setSelection below
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Forward live accent, preset, and theme updates to the 3D Personalization Studio
  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    const resolved = resolveTheme(theme);
    session.setTheme(resolved);
    session.getSceneHandle<PersonalizationSceneHandle>().setSelection(accent, preset, resolved);
  }, [theme, accent, preset]);

  return (
    <div className="flex w-full max-w-[560px] flex-col items-center gap-3 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Make it yours.</h1>
      <p className="m-0 text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Choose an appearance that feels at home on your desktop.
      </p>

      <div className="grid w-full grid-cols-1 items-center gap-4 text-left sm:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-3">
          <div>
            <span
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Appearance
            </span>
            <div
              className="grid grid-cols-3 gap-1.5"
              role="radiogroup"
              aria-label="Appearance mode"
            >
              {MODES.map((m) => {
                const selected = theme === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeTheme(m.id)}
                    className="rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors"
                    style={{
                      background: selected ? "var(--accent-primary)" : "var(--surface-row)",
                      color: selected ? "var(--accent-contrast)" : "var(--text-primary)",
                      borderColor: selected ? "var(--accent-primary)" : "var(--border-subtle)",
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Accent
            </span>
            <div className="flex items-center gap-2" role="group" aria-label="Accent color">
              {ACCENTS.map((a) => {
                const selected = accent === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-label={a.label}
                    aria-pressed={selected}
                    onClick={() => onChangeAccent(a.id)}
                    className="grid h-7 w-7 place-items-center rounded-full border-2 transition-transform"
                    style={{
                      background: a.color,
                      borderColor: selected ? "var(--text-primary)" : "transparent",
                      transform: selected ? "scale(1.06)" : "scale(1)",
                    }}
                  >
                    {selected && <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Preset
            </span>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Theme preset">
              {PRESETS.map((p) => {
                const selected = preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChangePreset(p.id)}
                    className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors"
                    style={{
                      background: selected ? "var(--accent-soft)" : "var(--surface-row)",
                      borderColor: selected ? "var(--accent-primary)" : "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: p.swatch }}
                    />
                    <span className="truncate">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center">
          <OnboardingStage
            width={260}
            height={224}
            reduceMotion={reduceMotion}
            theme={theme}
            ariaLabel="Interactive 3D personalization preview"
            testId="personalization-3d-stage"
            createScene={sceneFactory}
            onSessionReady={(session) => {
              sessionRef.current = session;
            }}
            fallback={<OnboardingPreview theme={theme} accent={accent} preset={preset} />}
          />
        </div>
      </div>
    </div>
  );
}
