import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import {
  mountQuickCaptureScene,
  type CaptureDemoMode,
  type QuickCaptureSceneController,
} from "@/features/onboarding/procedural/quickCaptureScene";
import { useProceduralStage } from "@/features/onboarding/procedural/useProceduralStage";
import type { ThemeMode } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface QuickCaptureStepProps {
  quickCaptureEnabled: boolean;
  quickCaptureShortcut: string;
  newNoteEnabled: boolean;
  newNoteShortcut: string;
  quickCaptureConflict?: boolean;
  reduceMotion?: boolean;
  theme?: ThemeMode;
}

const TASK_DEMO_TEXT = "Draft Q3 roadmap !med #product";
const NOTE_DEMO_TEXT = "• Call supplier before 3pm";

function parseShortcutKeys(shortcut: string): string[] {
  const parts = shortcut
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.slice(0, 4) : ["Ctrl", "Shift", "A"];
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
  const [demoMode, setDemoMode] = useState<CaptureDemoMode>("task");
  const [typedText, setTypedText] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const keyLabelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const resolvedTheme = resolveTheme(theme);

  const activeShortcut = demoMode === "task" ? quickCaptureShortcut : newNoteShortcut;
  const activeEnabled =
    demoMode === "task" ? quickCaptureEnabled && !quickCaptureConflict : newNoteEnabled;
  const parsedKeys = useMemo(() => parseShortcutKeys(activeShortcut), [activeShortcut]);

  const handleTimelineUpdate = useCallback(
    (t: number) => {
      if (!activeEnabled) {
        setTypedText("");
        setConfirmed(false);
        return;
      }
      const target = demoMode === "task" ? TASK_DEMO_TEXT : NOTE_DEMO_TEXT;
      if (t >= 2.5 && t < 4.35) {
        const p = Math.min(1, (t - 2.5) / 1.15);
        setTypedText(target.slice(0, Math.round(p * target.length)));
        setConfirmed(t >= 3.7);
      } else if (t < 2.5) {
        setTypedText("");
        setConfirmed(false);
      } else {
        setTypedText(target);
        setConfirmed(true);
      }
    },
    [activeEnabled, demoMode],
  );

  const handleTimelineRef = useRef(handleTimelineUpdate);
  useEffect(() => {
    handleTimelineRef.current = handleTimelineUpdate;
  }, [handleTimelineUpdate]);

  const mountScene = useCallback(
    (canvas: HTMLCanvasElement, w: number, h: number) =>
      mountQuickCaptureScene(canvas, w, h, {
        theme: resolvedTheme,
        keys: parsedKeys,
        mode: demoMode,
        enabled: activeEnabled,
        keyLabelRefs: keyLabelRefs.current,
        panelEl: panelRef.current,
        onTimelineUpdate: (t) => handleTimelineRef.current(t),
      }),
    // Mode/keys updates are forwarded via controllerRef.current.setModeAndKeys
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { stageRef, canvasRef, controllerRef, canUse3D, ready } =
    useProceduralStage<QuickCaptureSceneController>({
      reduceMotion,
      theme: resolvedTheme,
      mountScene,
    });

  useEffect(() => {
    controllerRef.current?.setModeAndKeys(demoMode, parsedKeys, activeEnabled);
  }, [demoMode, parsedKeys, activeEnabled, controllerRef]);

  const handleReplay = () => {
    setTypedText("");
    setConfirmed(false);
    controllerRef.current?.replay();
  };

  return (
    <div className="flex w-full max-w-[560px] flex-col items-center gap-2 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Capture anything.</h1>
      <p className="m-0 max-w-[450px] text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Jot down a task or pin a quick note from anywhere. Both shortcuts can be customized in
        Settings.
      </p>

      {/* Shortcut summary & mode switcher */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setDemoMode("task")}
          aria-pressed={demoMode === "task"}
          className="inline-flex items-center gap-2 rounded-lg border px-3 py-1 text-[12px] font-medium transition-colors"
          style={{
            background: demoMode === "task" ? "var(--accent-soft)" : "var(--surface-elevated)",
            borderColor: demoMode === "task" ? "var(--accent-primary)" : "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <span>Quick Capture</span>
          {quickCaptureEnabled ? (
            <kbd
              className="rounded border px-1.5 py-0.5 text-[10.5px] font-semibold"
              style={{ background: "var(--surface-row)", borderColor: "var(--border-strong)" }}
            >
              {quickCaptureShortcut}
            </kbd>
          ) : (
            <span className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>
              Disabled in Settings
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setDemoMode("note")}
          aria-pressed={demoMode === "note"}
          className="inline-flex items-center gap-2 rounded-lg border px-3 py-1 text-[12px] font-medium transition-colors"
          style={{
            background: demoMode === "note" ? "var(--accent-soft)" : "var(--surface-elevated)",
            borderColor: demoMode === "note" ? "var(--accent-primary)" : "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <span>Sticky Note</span>
          {newNoteEnabled ? (
            <kbd
              className="rounded border px-1.5 py-0.5 text-[10.5px] font-semibold"
              style={{ background: "var(--surface-row)", borderColor: "var(--border-strong)" }}
            >
              {newNoteShortcut}
            </kbd>
          ) : (
            <span className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>
              Disabled in Settings
            </span>
          )}
        </button>
      </div>

      {/* 3D Mechanical Keycaps + Floating Capture Panel Stage */}
      <div
        ref={stageRef}
        className="relative grid h-[194px] w-full max-w-[500px] place-items-center overflow-hidden"
        data-testid="quick-capture-3d-stage"
        data-3d-active={canUse3D && ready ? "true" : "false"}
      >
        {!activeEnabled && canUse3D && (
          <div className="absolute top-4 text-[13px]" style={{ color: "var(--text-secondary)" }}>
            {demoMode === "task" && quickCaptureConflict
              ? "Shortcut unavailable"
              : "Enable this shortcut in Settings → Keyboard Shortcuts."}
          </div>
        )}
        {canUse3D ? (
          <>
            <canvas
              ref={canvasRef}
              aria-label="3D keyboard shortcut demonstration"
              className="block h-full w-full bg-transparent"
            />
            {/* Crisp Projected Keycap Legends */}
            {parsedKeys.map((label, idx) => (
              <span
                key={`${label}-${idx}`}
                ref={(el) => {
                  keyLabelRefs.current[idx] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute text-[13px] font-semibold tracking-tight"
                style={{ color: "var(--text-primary)", opacity: 0 }}
              >
                {label}
              </span>
            ))}

            {/* Crisp Projected Miniature Quick Capture / Sticky Note UI */}
            <div
              ref={panelRef}
              aria-hidden="true"
              className="pointer-events-none absolute flex w-[220px] flex-col gap-1.5 p-2.5 text-left"
              style={{
                opacity: 0,
                color:
                  demoMode === "note" && resolvedTheme === "light"
                    ? "#3a321d"
                    : "var(--text-primary)",
              }}
            >
              <div className="flex items-center justify-between text-[10.5px] font-semibold">
                <span>{demoMode === "task" ? "Quick Capture" : "Sticky Note"}</span>
                {confirmed && (
                  <span
                    className="dewdrop-chip-pop grid h-4 w-4 place-items-center rounded-full"
                    style={{ background: "var(--accent-primary)" }}
                  >
                    <Check className="h-2.5 w-2.5 text-white" />
                  </span>
                )}
              </div>
              <div
                className="min-h-[28px] rounded-md border px-2 py-1 text-[11px]"
                style={{
                  background: "var(--surface-row)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                {typedText ||
                  (demoMode === "task" ? "+ Add a task from any window..." : "• Quick note...")}
                {!confirmed && (
                  <span
                    className="ml-0.5 inline-block h-3 w-px align-middle"
                    style={{ background: "var(--accent-primary)" }}
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <div
            className="grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2"
            data-testid="quick-capture-fallback"
          >
            <div
              className="rounded-xl border p-3.5"
              style={{ background: "var(--surface-elevated)", borderColor: "var(--border-subtle)" }}
            >
              <div className="mb-1.5 text-[12px] font-semibold">Quick Capture</div>
              <div className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                + Add a task from any window...
              </div>
            </div>
            <div
              className="rounded-xl border p-3.5"
              style={{
                background: "rgba(254, 249, 231, 0.72)",
                borderColor: "rgba(180, 150, 70, 0.25)",
                color: "#3a321d",
              }}
            >
              <div className="mb-1.5 text-[12px] font-semibold">Sticky Note</div>
              <div className="text-[11.5px] opacity-85">• Call supplier before 3pm</div>
            </div>
          </div>
        )}
      </div>

      {quickCaptureConflict && (
        <p className="m-0 text-[11px]" style={{ color: "var(--priority-high)" }}>
          Shortcut conflict detected — adjust in Settings → Keyboard Shortcuts.
        </p>
      )}

      <button
        type="button"
        disabled={!activeEnabled || !canUse3D}
        onClick={handleReplay}
        className="inline-flex items-center gap-1.5 rounded-lg border disabled:opacity-50 px-3 py-1.5 text-[12px] font-medium transition-colors"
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
