import { FontPicker } from "@/components/ui/FontPicker";
import { useCallback, useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { OnboardingPreview } from "@/features/onboarding/OnboardingPreview";
import {
  mountPersonalizationScene,
  type PersonalizationSceneController,
} from "@/features/onboarding/procedural/personalizationScene";
import { useProceduralStage } from "@/features/onboarding/procedural/useProceduralStage";
import type { AccentColor, FontFamilyPreset, ThemeMode, ThemePreset } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface PersonalizationStepProps {
  theme: ThemeMode;
  accent: AccentColor;
  font: FontFamilyPreset;
  onChangeFont: (font: FontFamilyPreset) => void;
  fontDisabled?: boolean;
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

const ACCENT_HEX: Record<AccentColor, { light: string; dark: string }> = {
  sage: { light: "#467a6b", dark: "#92c5b4" },
  sky: { light: "#4b7f9e", dark: "#8dbdd9" },
  sand: { light: "#8c704b", dark: "#d4b489" },
  slate: { light: "#596370", dark: "#a6b0bd" },
};

const PRESET_SURFACE: Record<
  ThemePreset,
  { lightText: string; darkText: string; lightMuted: string; darkMuted: string }
> = {
  dewdrop: {
    lightText: "#1c211f",
    darkText: "#eef2f0",
    lightMuted: "#5c626b",
    darkMuted: "#9aa0aa",
  },
  midnight: {
    lightText: "#162033",
    darkText: "#f1f5f9",
    lightMuted: "#475569",
    darkMuted: "#94a3b8",
  },
  lavender: {
    lightText: "#231c38",
    darkText: "#f2efff",
    lightMuted: "#5f5578",
    darkMuted: "#b4a8d1",
  },
  ocean: {
    lightText: "#133240",
    darkText: "#e5f2f7",
    lightMuted: "#456878",
    darkMuted: "#8db2c2",
  },
  forest: {
    lightText: "#182b20",
    darkText: "#ecf5f0",
    lightMuted: "#466353",
    darkMuted: "#96b5a2",
  },
  rose: {
    lightText: "#3b1720",
    darkText: "#ffeef0",
    lightMuted: "#73424e",
    darkMuted: "#c99aa5",
  },
  sand: {
    lightText: "#2e2418",
    darkText: "#f7efe4",
    lightMuted: "#6b5a45",
    darkMuted: "#b8a894",
  },
  graphite: {
    lightText: "#1d2024",
    darkText: "#edf0f3",
    lightMuted: "#596069",
    darkMuted: "#9da4ad",
  },
};

export function PersonalizationStep({
  theme,
  accent,
  preset,
  reduceMotion = false,
  onChangeTheme,
  onChangeAccent,
  font,
  onChangeFont,
  fontDisabled,
  onChangePreset,
}: PersonalizationStepProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const resolvedTheme = resolveTheme(theme);
  const onChangeAccentRef = useRef(onChangeAccent);
  useEffect(() => {
    onChangeAccentRef.current = onChangeAccent;
  }, [onChangeAccent]);

  const mountScene = useCallback(
    (canvas: HTMLCanvasElement, w: number, h: number) =>
      mountPersonalizationScene(canvas, w, h, {
        theme: resolvedTheme,
        accent,
        preset,
        overlayEl: overlayRef.current,
        onSelectAccent: (next) => onChangeAccentRef.current(next),
      }),
    // Updates to theme/accent/preset are forwarded via controllerRef methods
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { stageRef, canvasRef, controllerRef, canUse3D, ready } =
    useProceduralStage<PersonalizationSceneController>({
      reduceMotion,
      theme: resolvedTheme,
      mountScene,
    });

  useEffect(() => {
    controllerRef.current?.setAccent(accent);
  }, [accent, controllerRef]);

  useEffect(() => {
    controllerRef.current?.setPreset(preset);
  }, [preset, controllerRef]);

  const isDark = resolvedTheme === "dark";
  const accentHex = isDark ? ACCENT_HEX[accent].dark : ACCENT_HEX[accent].light;
  const palette = PRESET_SURFACE[preset];
  const fg = isDark ? palette.darkText : palette.lightText;
  const muted = isDark ? palette.darkMuted : palette.lightMuted;
  const rowBg = isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(28, 33, 31, 0.045)";
  const chipBg = isDark ? "rgba(255, 255, 255, 0.11)" : "rgba(28, 33, 31, 0.07)";

  return (
    <div className="flex w-full max-w-[600px] flex-col items-center gap-3 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Make it yours.</h1>
      <p className="m-0 text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Choose an appearance that feels at home on your desktop.
      </p>

      <div className="grid w-full grid-cols-1 items-center gap-4 text-left sm:grid-cols-[0.92fr_1.18fr]">
        <div className="flex flex-col gap-2">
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
          <FontPicker value={font} onChange={onChangeFont} disabled={fontDisabled} />{" "}
        </div>

        <div
          ref={stageRef}
          className="relative grid h-[260px] w-full place-items-center"
          data-testid="personalization-3d-stage"
          data-3d-active={canUse3D && ready ? "true" : "false"}
        >
          {canUse3D ? (
            <>
              <canvas
                ref={canvasRef}
                onClick={(e) => controllerRef.current?.handlePointerClick(e.clientX, e.clientY)}
                aria-label="Interactive 3D Dewdrop Material Studio"
                className="block h-full w-full cursor-pointer bg-transparent"
              />
              <div
                ref={overlayRef}
                aria-label="Live Dewdrop workspace preview"
                className="pointer-events-none absolute flex w-[206px] flex-col gap-1.5 p-3 text-left"
                style={{ color: fg, opacity: 0 }}
              >
                <div className="dewdrop-stagger-1 mb-0.5 flex items-center justify-between text-[11.5px] font-semibold">
                  <span className="flex items-center gap-1.5">
                    <BrandMark variant={isDark ? "gradient-dark" : "gradient"} size={14} />
                    <span>Inbox</span>
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors"
                    style={{ background: chipBg, color: accentHex }}
                  >
                    3
                  </span>
                </div>

                <div
                  className="dewdrop-stagger-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition-colors"
                  style={{ background: rowBg }}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border-2 transition-colors"
                    style={{ borderColor: accentHex }}
                  />
                  <span className="min-w-0 flex-1 truncate">Prepare weekly notes</span>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium"
                    style={{ background: chipBg, color: muted }}
                  >
                    Today
                  </span>
                </div>

                <div
                  className="dewdrop-stagger-3 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition-colors"
                  style={{ background: rowBg }}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border-2 transition-colors"
                    style={{ borderColor: accentHex }}
                  />
                  <span className="min-w-0 flex-1 truncate">Review design tokens</span>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium"
                    style={{ background: "rgba(220, 80, 70, 0.14)", color: "var(--priority-high)" }}
                  >
                    High
                  </span>
                </div>

                <div
                  className="dewdrop-stagger-4 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition-colors"
                  style={{ background: rowBg }}
                >
                  <span
                    className="grid h-3 w-3 shrink-0 place-items-center rounded-full transition-colors"
                    style={{ background: accentHex }}
                  >
                    <Check className="h-2 w-2 text-white" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate line-through opacity-55">
                    Water desk plant
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="w-full" data-testid="personalization-fallback">
              <OnboardingPreview theme={theme} accent={accent} preset={preset} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
