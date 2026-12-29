import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { OnboardingStage } from "@/features/onboarding/motion/OnboardingStage";
import type { MountedSceneSession } from "@/features/onboarding/motion/sceneController";
import {
  createFirstTaskSceneFactory,
  type FirstTaskSceneHandle,
} from "@/features/onboarding/motion/scenes/firstTaskScene";
import type { ThemeMode } from "@/types/preferences";
import { formatDueDateLabel } from "@/utils/dates";
import { parseHashtags } from "@/utils/hashtagParse";
import { PRIORITY_DISPLAY_META } from "@/utils/priorityParse";
import { parseSmartTaskInput } from "@/utils/smartParse";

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
  const sessionRef = useRef<MountedSceneSession | null>(null);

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

  const visualState = useMemo(
    () => ({
      title: demoTask?.title ?? parsed.title,
      dueLabel: demoTask ? demoTask.dueLabel : parsed.dueLabel,
      priorityLabel: demoTask ? demoTask.priorityLabel : parsed.priorityLabel,
      tags: demoTask ? demoTask.tags : parsed.tags,
      done: demoTask?.done ?? false,
      userInteracted: userInteracted || demoTask !== null,
    }),
    [demoTask, parsed, userInteracted],
  );

  const sceneFactory = useMemo(
    () => createFirstTaskSceneFactory(visualState),
    // Initial factory only; live updates are pushed via scene handle
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    sessionRef.current?.getSceneHandle<FirstTaskSceneHandle>().setTaskState(visualState);
  }, [visualState]);

  const handleCommit = () => {
    setUserInteracted(true);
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

  return (
    <div className="flex w-full max-w-[520px] flex-col items-center gap-2 text-center">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Your first task.</h1>
      <p className="m-0 text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
        Type natural dates, priorities like <code>!high</code>, or <code>#tags</code>.
      </p>

      <OnboardingStage
        width={440}
        height={108}
        reduceMotion={reduceMotion}
        theme={theme}
        ariaLabel="3D task card demonstration"
        testId="first-task-3d-stage"
        createScene={sceneFactory}
        onSessionReady={(session) => {
          sessionRef.current = session;
        }}
        fallback={
          <div
            className="flex w-full max-w-[420px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left"
            style={{
              background: "var(--surface-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <span
              className="grid h-4 w-4 shrink-0 place-items-center rounded-full border-2"
              style={{
                borderColor: "var(--accent-primary)",
                background: visualState.done ? "var(--accent-primary)" : "transparent",
              }}
            >
              {visualState.done && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
            </span>
            <span className="truncate text-[13px] font-medium">{visualState.title}</span>
          </div>
        }
      />

      <div
        className="flex w-full max-w-[460px] flex-col gap-2 rounded-2xl border p-3 text-left"
        style={{
          background: "var(--surface-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Demonstration task input"
            value={taskInput}
            onFocus={() => setUserInteracted(true)}
            onChange={(e) => {
              setUserInteracted(true);
              setValidationHint(null);
              onChangeTaskInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCommit();
              }
            }}
            placeholder="Try: Review proposal tomorrow !high #work"
            className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-[13px] outline-none"
            style={{
              background: "var(--surface-row)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          />
          <button
            type="button"
            onClick={handleCommit}
            className="shrink-0 rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-opacity hover:opacity-95"
            style={{ background: "var(--accent-primary)", color: "var(--accent-contrast)" }}
          >
            Add
          </button>
        </div>

        <div
          className="flex min-h-[22px] flex-wrap items-center gap-1.5"
          aria-label="Recognized attributes"
        >
          {parsed.dueLabel && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ background: "var(--surface-row)", color: "var(--text-primary)" }}
            >
              {parsed.dueLabel}
            </span>
          )}
          {parsed.priorityLabel && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                background: "rgba(220, 80, 70, 0.14)",
                color: parsed.priorityColor ?? "var(--priority-high)",
              }}
            >
              {parsed.priorityLabel}
            </span>
          )}
          {parsed.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ background: "var(--accent-soft)", color: "var(--accent-primary)" }}
            >
              #{tag}
            </span>
          ))}
          {!parsed.dueLabel && !parsed.priorityLabel && parsed.tags.length === 0 && (
            <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
              No date, priority, or tag tokens detected
            </span>
          )}
        </div>

        {validationHint && (
          <p className="m-0 text-[11.5px]" style={{ color: "var(--priority-high)" }}>
            {validationHint}
          </p>
        )}

        {demoTask && (
          <div className="space-y-1 border-t pt-2" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center gap-2.5 text-[13px]">
              <button
                type="button"
                aria-label={`Complete ${demoTask.title}`}
                aria-pressed={demoTask.done}
                onClick={() => {
                  setUserInteracted(true);
                  onSetDemoTask({ ...demoTask, done: !demoTask.done });
                }}
                className="grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 transition-colors"
                style={{
                  borderColor: "var(--accent-primary)",
                  background: demoTask.done ? "var(--accent-primary)" : "transparent",
                }}
              >
                {demoTask.done && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
              </button>
              <span
                className="min-w-0 flex-1 truncate"
                style={{
                  textDecoration: demoTask.done ? "line-through" : "none",
                  opacity: demoTask.done ? 0.6 : 1,
                }}
              >
                {demoTask.title}
              </span>
              {demoTask.dueLabel && (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px]"
                  style={{ background: "var(--surface-row)" }}
                >
                  {demoTask.dueLabel}
                </span>
              )}
              {demoTask.priorityLabel && (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                  style={{
                    background: "rgba(220, 80, 70, 0.14)",
                    color: demoTask.priorityColor ?? "var(--priority-high)",
                  }}
                >
                  {demoTask.priorityLabel}
                </span>
              )}
            </div>
            {demoTask.done && (
              <p
                className="m-0 text-[11.5px] font-medium"
                style={{ color: "var(--accent-primary)" }}
              >
                Nice — completed cleanly.
              </p>
            )}
          </div>
        )}
      </div>

      <p className="m-0 text-[11.5px]" style={{ color: "var(--text-muted)" }}>
        Example only — temporary and not saved to your task list.
      </p>
    </div>
  );
}
