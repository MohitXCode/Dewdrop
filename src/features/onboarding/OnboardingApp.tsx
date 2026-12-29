import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompletionStep } from "@/features/onboarding/CompletionStep";
import { FirstTaskStep, type DemoTaskItem } from "@/features/onboarding/FirstTaskStep";
import { disposeSharedOnboardingRenderer } from "@/features/onboarding/motion/sceneController";
import { OnboardingProgress } from "@/features/onboarding/OnboardingProgress";
import { PersonalizationStep } from "@/features/onboarding/PersonalizationStep";
import { QuickCaptureStep } from "@/features/onboarding/QuickCaptureStep";
import { WelcomeStep } from "@/features/onboarding/WelcomeStep";
import { getDewdropAdapter } from "@/services/dewdropService";
import {
  DEFAULT_PREFERENCES,
  type AccentColor,
  type AppPreferences,
  type ThemeMode,
  type ThemePreset,
} from "@/types/preferences";
import { applyVisualPreferences } from "@/utils/theme";

const STEP_LABELS = [
  "Welcome",
  "Make it yours",
  "Your first task",
  "Capture anything",
  "Ready",
] as const;

export default function OnboardingApp() {
  const isReplay = useMemo(
    () => new URLSearchParams(window.location.search).get("replay") === "1",
    [],
  );

  const [step, setStep] = useState(0);
  const [basePrefs, setBasePrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [draftTheme, setDraftTheme] = useState<ThemeMode>(DEFAULT_PREFERENCES.theme);
  const [draftAccent, setDraftAccent] = useState<AccentColor>(DEFAULT_PREFERENCES.accentColor);
  const [draftPreset, setDraftPreset] = useState<ThemePreset>(DEFAULT_PREFERENCES.themePreset);
  const [applyOnReplay, setApplyOnReplay] = useState(false);
  const hasEditedDraftRef = useRef(false);

  const [taskInput, setTaskInput] = useState("Review proposal tomorrow !high #work");
  const [demoTask, setDemoTask] = useState<DemoTaskItem | null>(null);
  const [quickCaptureConflict, setQuickCaptureConflict] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [navDirection, setNavDirection] = useState<"forward" | "backward" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      disposeSharedOnboardingRenderer();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [prefs, qcStatus] = await Promise.all([
          getDewdropAdapter().getPreferences(),
          getDewdropAdapter()
            .getQuickCaptureShortcutStatus()
            .catch(() => null),
        ]);
        if (!active) return;
        setBasePrefs(prefs);
        if (!hasEditedDraftRef.current) {
          setDraftTheme(prefs.theme);
          setDraftAccent(prefs.accentColor);
          setDraftPreset(prefs.themePreset);
        }
        if (qcStatus?.conflict) {
          setQuickCaptureConflict(true);
        }
      } catch {
        // Fall back to defaults safely
      } finally {
        if (active) setPrefsLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    const effective = {
      ...basePrefs,
      theme: draftTheme,
      accentColor: draftAccent,
      themePreset: draftPreset,
    };
    applyVisualPreferences(effective);
    if (draftTheme !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyVisualPreferences(effective);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [prefsLoaded, basePrefs, draftTheme, draftAccent, draftPreset]);

  const handleChangeTheme = useCallback((theme: ThemeMode) => {
    hasEditedDraftRef.current = true;
    setDraftTheme(theme);
  }, []);

  const handleChangeAccent = useCallback((accent: AccentColor) => {
    hasEditedDraftRef.current = true;
    setDraftAccent(accent);
  }, []);

  const handleChangePreset = useCallback((preset: ThemePreset) => {
    hasEditedDraftRef.current = true;
    setDraftPreset(preset);
  }, []);

  const hasAppearanceChanges =
    draftTheme !== basePrefs.theme ||
    draftAccent !== basePrefs.accentColor ||
    draftPreset !== basePrefs.themePreset;

  const handleComplete = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setExiting(true);
    setErrorMessage(null);
    try {
      const shouldApply = isReplay ? hasAppearanceChanges && applyOnReplay : hasAppearanceChanges;
      await getDewdropAdapter().completeOnboarding({
        applyPreferences: shouldApply,
        preferences: shouldApply
          ? {
              theme: draftTheme,
              accentColor: draftAccent,
              themePreset: draftPreset,
            }
          : undefined,
        replay: isReplay,
      });
    } catch (err) {
      setExiting(false);
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save onboarding state. Please try again.",
      );
      setSubmitting(false);
    }
  }, [
    submitting,
    isReplay,
    hasAppearanceChanges,
    applyOnReplay,
    draftTheme,
    draftAccent,
    draftPreset,
  ]);

  const handleSkip = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await getDewdropAdapter().skipOnboarding(isReplay);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not skip onboarding. Please try again.",
      );
      setSubmitting(false);
    }
  }, [submitting, isReplay]);

  const goToStep = useCallback(
    (nextStep: number) => {
      const clamped = Math.max(0, Math.min(STEP_LABELS.length - 1, nextStep));
      setNavDirection(clamped > step ? "forward" : clamped < step ? "backward" : null);
      setStep(clamped);
      stageRef.current?.focus();
    },
    [step],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName?.toLowerCase();
      const role = activeEl?.getAttribute?.("role");
      const isEditing =
        tag === "input" ||
        tag === "textarea" ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable) ||
        role === "slider" ||
        role === "radio";

      if (isEditing) return;

      if (event.key === "ArrowRight" && step < STEP_LABELS.length - 1) {
        event.preventDefault();
        goToStep(step + 1);
      } else if (event.key === "ArrowLeft" && step > 0) {
        event.preventDefault();
        goToStep(step - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step, goToStep]);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden select-none"
      style={{
        background: "rgb(var(--surface-canvas-rgb))",
        color: "var(--text-primary)",
      }}
    >
      <main
        ref={stageRef}
        tabIndex={-1}
        aria-live="polite"
        className={`flex flex-1 items-center justify-center overflow-y-auto px-6 py-4 outline-none ${exiting && !basePrefs.reduceMotion ? "dewdrop-onboarding-exit" : ""}`}
      >
        <div
          key={step}
          className={
            !basePrefs.reduceMotion && navDirection === "forward"
              ? "dewdrop-step-forward flex w-full justify-center"
              : !basePrefs.reduceMotion && navDirection === "backward"
                ? "dewdrop-step-backward flex w-full justify-center"
                : "flex w-full justify-center"
          }
        >
          {step === 0 && <WelcomeStep reduceMotion={basePrefs.reduceMotion} theme={draftTheme} />}
          {step === 1 && (
            <PersonalizationStep
              theme={draftTheme}
              accent={draftAccent}
              preset={draftPreset}
              reduceMotion={basePrefs.reduceMotion}
              onChangeTheme={handleChangeTheme}
              onChangeAccent={handleChangeAccent}
              onChangePreset={handleChangePreset}
            />
          )}
          {step === 2 && (
            <FirstTaskStep
              taskInput={taskInput}
              onChangeTaskInput={setTaskInput}
              demoTask={demoTask}
              onSetDemoTask={setDemoTask}
              reduceMotion={basePrefs.reduceMotion}
              theme={draftTheme}
            />
          )}
          {step === 3 && (
            <QuickCaptureStep
              quickCaptureEnabled={basePrefs.quickCaptureEnabled}
              quickCaptureShortcut={basePrefs.quickCaptureShortcut}
              newNoteEnabled={basePrefs.newNoteShortcutEnabled ?? true}
              newNoteShortcut={basePrefs.newNoteShortcut ?? "Ctrl+Shift+N"}
              quickCaptureConflict={quickCaptureConflict}
              reduceMotion={basePrefs.reduceMotion}
              theme={draftTheme}
            />
          )}
          {step === 4 && (
            <CompletionStep
              theme={draftTheme}
              accent={draftAccent}
              preset={draftPreset}
              isReplay={isReplay}
              hasAppearanceChanges={hasAppearanceChanges}
              applyAppearanceOnReplay={applyOnReplay}
              onToggleApplyOnReplay={setApplyOnReplay}
              reduceMotion={basePrefs.reduceMotion}
            />
          )}
        </div>
      </main>

      {errorMessage && (
        <div
          role="alert"
          className="mx-6 mb-2 rounded-lg border px-3 py-2 text-center text-[12px]"
          style={{
            background: "rgba(220, 80, 70, 0.12)",
            borderColor: "rgba(220, 80, 70, 0.35)",
            color: "var(--priority-high)",
          }}
        >
          {errorMessage}
        </div>
      )}

      <footer
        className="flex shrink-0 items-center justify-between border-t px-6 py-3.5"
        style={{
          borderColor: "var(--border-subtle)",
          background: "var(--surface-elevated)",
        }}
      >
        <button
          type="button"
          onClick={() => void handleSkip()}
          disabled={submitting}
          className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors hover:opacity-80 disabled:opacity-50"
          style={{ color: "var(--text-muted)" }}
        >
          Skip setup
        </button>

        <OnboardingProgress steps={STEP_LABELS} currentStep={step} onSelectStep={goToStep} />

        <div className="flex items-center gap-2">
          {step > 0 && (
            <button
              type="button"
              onClick={() => goToStep(step - 1)}
              disabled={submitting}
              className="rounded-lg border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors disabled:opacity-50"
              style={{
                background: "var(--surface-row)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              if (step < STEP_LABELS.length - 1) {
                goToStep(step + 1);
              } else {
                void handleComplete();
              }
            }}
            className="rounded-lg px-4 py-1.5 text-[12.5px] font-medium transition-opacity hover:opacity-95 disabled:opacity-50"
            style={{ background: "var(--accent-primary)", color: "var(--accent-contrast)" }}
          >
            {step === 0 ? "Get started" : step === STEP_LABELS.length - 1 ? "Open Dewdrop" : "Next"}
          </button>
        </div>
      </footer>
    </div>
  );
}
