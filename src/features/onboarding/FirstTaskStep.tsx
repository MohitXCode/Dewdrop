import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import {
  mountFirstTaskScene,
  type FirstTaskSceneController,
} from "@/features/onboarding/procedural/firstTaskScene";
import { useProceduralStage } from "@/features/onboarding/procedural/useProceduralStage";
import type { ThemeMode } from "@/types/preferences";
import { formatDueDateLabel } from "@/utils/dates";
import { parseHashtags } from "@/utils/hashtagParse";
import { PRIORITY_DISPLAY_META } from "@/utils/priorityParse";
import { parseSmartTaskInput } from "@/utils/smartParse";
import { resolveTheme } from "@/utils/theme";

export interface DemoTaskItem {
  title: string;
  dueLabel: string | null;
  priorityLabel: string | null;
  priorityColor: string | null;
  tags: string[];
  done: boolean;
}

export interface FirstTaskStepProps {
  taskInput: string;
  onChangeTaskInput: (value: string) => void;
  demoTask: DemoTaskItem | null;
  onSetDemoTask: (task: DemoTaskItem | null) => void;
  reduceMotion?: boolean;
  theme?: ThemeMode;
}

const demoParts = [
  { text: "Review proposal", start: 0.32, speed: 24 },
  { text: " tomorrow", start: 1.02, speed: 22 },
  { text: " !high", start: 1.6, speed: 21 },
  { text: " #work", start: 2.06, speed: 21 },
];
const DEMO_PHRASE = demoParts.map((part) => part.text).join("");

export function FirstTaskStep({
  taskInput,
  onChangeTaskInput,
  demoTask,
  onSetDemoTask,
  reduceMotion = false,
  theme = "system",
}: FirstTaskStepProps) {
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [userInteracted, setUserInteracted] = useState(false);
  const [typedLen, setTypedLen] = useState(0);

  const resolvedTheme = resolveTheme(theme);
  const userInteractedRef = useRef(false);

  const stopAutoDemo = useCallback(() => {
    if (!userInteractedRef.current) {
      userInteractedRef.current = true;
      setUserInteracted(true);
    }
  }, []);

  const mountScene = useCallback(
    (canvas: HTMLCanvasElement, w: number, h: number) =>
      mountFirstTaskScene(canvas, w, h, {
        theme: resolvedTheme,
        completed: Boolean(demoTask?.done),
      }),
    // Updates are forwarded via controllerRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { stageRef, canvasRef, controllerRef, canUse3D, ready, effectiveReducedMotion } =
    useProceduralStage<FirstTaskSceneController>({
      reduceMotion,
      theme: resolvedTheme,
      mountScene,
    });

  useEffect(() => {
    controllerRef.current?.setCompleted(Boolean(demoTask?.done));
  }, [demoTask?.done, controllerRef]);

  useEffect(() => {
    if (effectiveReducedMotion || userInteracted || taskInput !== DEMO_PHRASE || demoTask) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (userInteractedRef.current) return;
      const t = (now - start) / 1000;
      // Pause at token boundaries so the preview follows the typing rhythm.
      const length = demoParts.reduce(
        (sum, part) =>
          sum + Math.min(part.text.length, Math.floor(Math.max(0, t - part.start) * part.speed)),
        0,
      );
      setTypedLen(length);
      if (length < DEMO_PHRASE.length) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [effectiveReducedMotion, userInteracted, taskInput, demoTask]);

  const activeText =
    !demoTask && !userInteracted && !effectiveReducedMotion && taskInput === DEMO_PHRASE
      ? DEMO_PHRASE.slice(0, typedLen)
      : taskInput;

  const parsed = useMemo(() => {
    const smart = parseSmartTaskInput(taskInput);
    const hash = parseHashtags(smart.cleanTitle || taskInput);
    const title = hash.cleanTitle.trim() || smart.cleanTitle.trim() || taskInput.trim();
    const dueLabel = smart.dueDate ? (formatDueDateLabel(smart.dueDate)?.label ?? null) : null;
    const priorityMeta = smart.priority ? PRIORITY_DISPLAY_META[smart.priority] : null;
    return {
      title,
      dueLabel,
      priorityLabel: priorityMeta?.label ?? null,
      priorityColor: priorityMeta?.colorVar ?? null,
      tags: hash.tags,
    };
  }, [taskInput]);

  const handleCommit = () => {
    stopAutoDemo();
    if (!taskInput.trim()) {
      setValidationHint("Type a task title to try the example.");
      return;
    }
    setValidationHint(null);
    onSetDemoTask({
      title: parsed.title,
      dueLabel: parsed.dueLabel,
      priorityLabel: parsed.priorityLabel,
      priorityColor: parsed.priorityColor,
      tags: parsed.tags,
      done: false,
    });
  };

  const showChips = activeText === taskInput;
  const showDate = showChips || activeText.includes(" tomorrow");

  return (
    <div className="flex w-full max-w-[540px] flex-col items-center gap-3 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Your first task.</h1>
      <p className="m-0 text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Type natural dates, priorities like <code>!high</code>, or <code>#tags</code>.
      </p>

      <div
        ref={stageRef}
        className="relative grid w-full max-w-[474px] place-items-center p-3"
        data-testid="first-task-3d-stage"
        data-3d-active={canUse3D && ready ? "true" : "false"}
      >
        {canUse3D && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full bg-transparent"
          />
        )}

        <div
          className="relative z-10 flex w-full min-w-0 max-w-[450px] flex-col gap-2.5 rounded-2xl border p-3.5 text-left transition-transform"
          style={{
            background: "var(--surface-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Demonstration task input"
              value={activeText}

              onFocus={stopAutoDemo}
              onChange={(e) => {
                stopAutoDemo();
                setValidationHint(null);
                onChangeTaskInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCommit();
                }
              }}
              placeholder={
                userInteracted ? "Try: Review proposal tomorrow !high #work" : "Add a task…"
              }
              className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-[13px] outline-none"
              style={{
                background: "var(--surface-row)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />
            <button
              type="button"
              onClick={handleCommit}
              className="shrink-0 rounded-lg px-3.5 py-2 text-[12.5px] font-medium transition-transform active:scale-95"
              style={{ background: "var(--accent-primary)", color: "var(--accent-contrast)" }}
            >
              Add
            </button>
          </div>

          <div
            className="flex min-h-[24px] flex-wrap items-center gap-1.5"
            aria-label="Recognized attributes"
          >
            {showDate && parsed.dueLabel && (
              <span
                className="dewdrop-chip-pop rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{ background: "var(--surface-row)", color: "var(--text-primary)" }}
              >
                {parsed.dueLabel}
              </span>
            )}
            {(showChips || activeText.includes(" !high")) && parsed.priorityLabel && (
              <span
                className="dewdrop-chip-pop rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  background: "rgba(220, 80, 70, 0.14)",
                  color: parsed.priorityColor ?? "var(--priority-high)",
                }}
              >
                {parsed.priorityLabel}
              </span>
            )}
            {showChips &&
              parsed.tags.map((tag) => (
                <span
                  key={tag}
                  className="dewdrop-chip-pop rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{ background: "var(--accent-soft)", color: "var(--accent-primary)" }}
                >
                  #{tag}
                </span>
              ))}
            {(!showDate ||
              (!parsed.dueLabel && !parsed.priorityLabel && parsed.tags.length === 0)) && (
              <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                {!showChips
                  ? "Detecting date, priority & tags..."
                  : "No date, priority, or tag tokens detected"}
              </span>
            )}
          </div>

          {validationHint && (
            <p className="m-0 text-[11.5px]" style={{ color: "var(--priority-high)" }}>
              {validationHint}
            </p>
          )}

          {demoTask && (
            <div
              className={
                effectiveReducedMotion
                  ? "space-y-1.5 border-t pt-2.5"
                  : "dewdrop-step-enter space-y-1.5 border-t pt-2.5"
              }
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2.5 text-[13px]">
                <button
                  type="button"
                  aria-label={`Complete ${demoTask.title}`}
                  aria-pressed={demoTask.done}
                  onClick={() => {
                    stopAutoDemo();
                    onSetDemoTask({ ...demoTask, done: !demoTask.done });
                  }}
                  className="grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 transition-transform active:scale-90"
                  style={{
                    borderColor: "var(--accent-primary)",
                    background: demoTask.done ? "var(--accent-primary)" : "transparent",
                  }}
                >
                  {demoTask.done && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                </button>
                <span className="relative min-w-0 truncate">
                  <span style={{ opacity: demoTask.done ? 0.58 : 1 }}>{demoTask.title}</span>
                  {demoTask.done && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] w-full -translate-y-1/2"
                    >
                      <line
                        x1="0"
                        y1="2"
                        x2="100"
                        y2="2"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="dewdrop-strike-draw"
                      />
                    </svg>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pl-6.5">
                {demoTask.dueLabel && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px]"
                    style={{ background: "var(--surface-row)", color: "var(--text-secondary)" }}
                  >
                    {demoTask.dueLabel}
                  </span>
                )}
                {demoTask.priorityLabel && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px]"
                    style={{
                      background: "rgba(220, 80, 70, 0.14)",
                      color: demoTask.priorityColor ?? "var(--priority-high)",
                    }}
                  >
                    {demoTask.priorityLabel}
                  </span>
                )}
                {demoTask.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full px-2 py-0.5 text-[10.5px]"
                    style={{ background: "var(--accent-soft)", color: "var(--accent-primary)" }}
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              {demoTask.done && (
                <p className="m-0 pl-6.5 text-[11.5px]" style={{ color: "var(--accent-primary)" }}>
                  Nice — completed cleanly.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
