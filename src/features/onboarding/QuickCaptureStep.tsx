import { useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { OnboardingStage } from "@/features/onboarding/motion/OnboardingStage";
import type { MountedSceneSession } from "@/features/onboarding/motion/sceneController";
import { createQuickCaptureSceneFactory } from "@/features/onboarding/motion/scenes/quickCaptureScene";
import type { ThemeMode } from "@/types/preferences";

export interface QuickCaptureStepProps {
  quickCaptureEnabled: boolean;
  quickCaptureShortcut: string;
  newNoteEnabled: boolean;
  newNoteShortcut: string;
  quickCaptureConflict?: boolean;
  reduceMotion?: boolean;
  theme?: ThemeMode;
}

export function QuickCaptureStep({
  quickCaptureEnabled,
  quickCaptureShortcut,
  newNoteEnabled,
  newNoteShortcut,
  quickCaptureConflict = false,
  reduceMotion = false,
  theme = "system",
}: QuickCaptureStepProps) {
  const [replayCount, setReplayCount] = useState(0);
  const sessionRef = useRef<MountedSceneSession | null>(null);

  const showNoteOnReplay = newNoteEnabled && (!quickCaptureEnabled || replayCount % 2 === 1);
  const activeShortcut = showNoteOnReplay ? newNoteShortcut : quickCaptureShortcut;
  const activeEnabled = showNoteOnReplay ? newNoteEnabled : quickCaptureEnabled;

  const sceneFactory = useMemo(
    () =>
      createQuickCaptureSceneFactory({
        shortcut: activeShortcut,
        enabled: activeEnabled,
        mode: showNoteOnReplay ? "note" : "task",
      }),
    [activeShortcut, activeEnabled, showNoteOnReplay],
  );

  return (
    <div className="flex w-full max-w-[560px] flex-col items-center gap-2 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Capture anything.</h1>
      <p className="m-0 max-w-[440px] text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Jot down a task or pin a quick note from anywhere. Both shortcuts can be customized in
        Settings.
      </p>

      <OnboardingStage
        key={`${replayCount}-${activeShortcut}-${activeEnabled}`}
        width={480}
        height={152}
        reduceMotion={reduceMotion}
        theme={theme}
        ariaLabel="3D keyboard shortcut demonstration"
        testId="quick-capture-3d-stage"
        createScene={sceneFactory}
        onSessionReady={(session) => {
          sessionRef.current = session;
        }}
        fallback={
          <div
            className="flex items-center gap-2 rounded-xl border px-4 py-3"
            style={{ background: "var(--surface-elevated)", borderColor: "var(--border-subtle)" }}
          >
            {(activeEnabled ? activeShortcut.split("+") : ["Disabled"]).map((k) => (
              <kbd
                key={k}
                className="rounded-md border px-2 py-1 text-[12px] font-semibold"
                style={{ background: "var(--surface-row)", borderColor: "var(--border-strong)" }}
              >
                {k.trim()}
              </kbd>
            ))}
          </div>
        }
      />

      <div className="grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
        <div
          className="rounded-xl border p-3"
          style={{
            background: "var(--surface-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold">Quick Capture</span>
            {quickCaptureEnabled ? (
              <kbd
                className="rounded-md border px-1.5 py-0.5 text-[11px] font-medium"
                style={{
                  background: "var(--surface-row)",
                  borderColor: "var(--border-strong)",
                }}
              >
                {quickCaptureShortcut}
              </kbd>
            ) : (
              <span
                className="rounded-full px-2 py-0.5 text-[10.5px]"
                style={{ background: "var(--surface-row)", color: "var(--text-muted)" }}
              >
                Disabled in Settings
              </span>
            )}
          </div>
          <div
            className="rounded-lg border px-2.5 py-1.5 text-[11.5px]"
            style={{
              background: "var(--surface-row)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-muted)",
            }}
          >
            + Add a task from any window...
          </div>
          {quickCaptureConflict && (
            <p className="mt-1 mb-0 text-[11px]" style={{ color: "var(--priority-high)" }}>
              Shortcut conflict detected — adjust in Settings → Keyboard Shortcuts.
            </p>
          )}
        </div>

        <div
          className="rounded-xl border p-3"
          style={{
            background: "rgba(254, 249, 231, 0.72)",
            borderColor: "rgba(180, 150, 70, 0.25)",
            color: "#3a321d",
          }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold">Sticky Note</span>
            {newNoteEnabled ? (
              <kbd
                className="rounded-md border px-1.5 py-0.5 text-[11px] font-medium"
                style={{
                  background: "rgba(255,255,255,0.7)",
                  borderColor: "rgba(180,150,70,0.3)",
                }}
              >
                {newNoteShortcut}
              </kbd>
            ) : (
              <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10.5px] opacity-75">
                Disabled in Settings
              </span>
            )}
          </div>
          <div className="space-y-0.5 text-[11.5px] opacity-85">
            <div>• Call supplier before 3pm</div>
            <div>• Review Q2 notes</div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setReplayCount((c) => c + 1);
          sessionRef.current?.restart();
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors"
        style={{
          background: "var(--surface-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Replay demonstration
      </button>
    </div>
  );
}
