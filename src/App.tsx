import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import { TitleBar } from "@/components/layout/TitleBar";
import { CompactFocusBar } from "@/features/focus/CompactFocusBar";
import { SearchBar } from "@/features/tasks/SearchBar";
import { TaskComposer } from "@/features/tasks/TaskComposer";
import { TaskList } from "@/features/tasks/TaskList";
import { CompactTrackingBar } from "@/features/time-tracking/CompactTrackingBar";
import { getDewdropAdapter, isTauriRuntime } from "@/services/dewdropService";
import { appStore, useAppStore } from "@/stores/useAppStore";
import type { FocusTimerSnapshot } from "@/types/focus";
import type { GlobalShortcutStatus } from "@/types/preferences";
import type { ActiveStopwatchSnapshot } from "@/types/timeTracking";
import { applyVisualPreferences } from "@/utils/theme";

const SettingsPanel = lazy(() =>
  import("@/features/settings/SettingsPanel").then((m) => ({ default: m.SettingsPanel })),
);
const KeyboardShortcutsPanel = lazy(() =>
  import("@/features/help/KeyboardShortcutsPanel").then((m) => ({
    default: m.KeyboardShortcutsPanel,
  })),
);
const FocusModeView = lazy(() =>
  import("@/features/focus/FocusModeView").then((m) => ({ default: m.FocusModeView })),
);
const TimeHistoryPanel = lazy(() =>
  import("@/features/time-tracking/TimeHistoryPanel").then((m) => ({
    default: m.TimeHistoryPanel,
  })),
);
const TaskAttachmentsPanel = lazy(() =>
  import("@/features/attachments/TaskAttachmentsPanel").then((m) => ({
    default: m.TaskAttachmentsPanel,
  })),
);

interface PanelBoundaryProps {
  onBack: () => void;
  children: ReactNode;
}

interface PanelBoundaryState {
  hasError: boolean;
}

class DeferredPanelBoundary extends Component<PanelBoundaryProps, PanelBoundaryState> {
  state: PanelBoundaryState = { hasError: false };

  static getDerivedStateFromError(): PanelBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-2 p-5 text-center"
        >
          <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
            Could not load this view
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onBack();
              }}
              className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Back to tasks
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function DeferredPanelFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading view"
      className="flex flex-1 items-center justify-center p-5 text-[12px] text-[var(--text-muted)]"
    >
      Loading…
    </div>
  );
}

export function App() {
  const initialize = useAppStore((state) => state.initialize);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const isFocusOpen = useAppStore((state) => state.isFocusOpen);
  const isShortcutsOpen = useAppStore((state) => state.isShortcutsOpen);
  const timeHistoryTaskId = useAppStore((state) => state.timeHistoryTaskId);
  const attachmentsTaskId = useAppStore((state) => state.attachmentsTaskId);
  const preferences = useAppStore((state) => state.preferences);
  const globalPreferences = useAppStore((state) => state.globalPreferences);
  const activeWidget = useAppStore((state) => state.activeWidget);
  const draftBackgroundPreview = useAppStore((state) => state.draftBackgroundPreview);
  const activeBackgroundConfig =
    draftBackgroundPreview ??
    activeWidget?.backgroundConfig ??
    globalPreferences.backgroundConfig ??
    null;
  const shortcutStatus = useAppStore((state) => state.shortcutStatus);
  const retryGlobalShortcut = useAppStore((state) => state.retryGlobalShortcut);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const widgetHydrationError = useAppStore((state) => state.widgetHydrationError);
  const hideWindow = useAppStore((state) => state.hideWindow);
  const [flushWarning, setFlushWarning] = useState<string | null>(null);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (preferences.theme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyVisualPreferences(preferences);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [preferences]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        event.preventDefault();
        void appStore.getState().openFullSettings();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let cancelled = false;
    const unlisteners: (() => void)[] = [];
    const track = (promise: Promise<() => void>) => {
      void promise.then((unlisten) => {
        if (cancelled) {
          unlisten();
        } else {
          unlisteners.push(unlisten);
        }
      });
    };

    track(
      listen("dewdrop://focus-composer", () => {
        if (cancelled) return;
        const state = appStore.getState();
        if (state.isSettingsOpen) {
          appStore.setState({ isSettingsOpen: false });
        }
        if (state.preferences.autoFocusComposer) {
          window.setTimeout(() => {
            document.getElementById("new-task-input")?.focus();
          }, 20);
        }
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ shortcutStatus: event.payload });
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://quick-capture-shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ quickCaptureShortcutStatus: event.payload });
      }),
    );
    track(
      listen<GlobalShortcutStatus>("dewdrop://click-through-shortcut-status", (event) => {
        if (!cancelled) appStore.setState({ clickThroughShortcutStatus: event.payload });
      }),
    );
    track(
      listen<string>("dewdrop://click-through-recovery-error", (event) => {
        if (!cancelled && event.payload) {
          appStore.setState({ error: event.payload });
        }
      }),
    );
    const pendingScopes = new Set<string>();
    let coalesceTimer: number | null = null;
    let maxWaitTimer: number | null = null;
    const clearPendingTimers = () => {
      if (coalesceTimer !== null) {
        window.clearTimeout(coalesceTimer);
        coalesceTimer = null;
      }
      if (maxWaitTimer !== null) {
        window.clearTimeout(maxWaitTimer);
        maxWaitTimer = null;
      }
    };
    const flushExternalScopes = (force = false) => {
      clearPendingTimers();
      if (cancelled || pendingScopes.size === 0 || (!force && document.hidden)) return;
      const mergedScope = Array.from(pendingScopes).join("+");
      pendingScopes.clear();
      void appStore.getState().refreshFromExternalEvent(mergedScope);
    };
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        flushExternalScopes();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    track(
      listen<{ wasSuspended?: boolean }>("dewdrop://main-restored", (event) => {
        if (cancelled) return;
        if (event.payload?.wasSuspended) {
          clearPendingTimers();
          pendingScopes.clear();
          void appStore.getState().refreshFromExternalEvent("tasks+lists+tags+preferences+time");
          void appStore.getState().refreshActiveWidget();
          const adapter = getDewdropAdapter();
          void adapter
            .getFocusState()
            .then((snap) => {
              if (!cancelled) appStore.getState().receiveFocusEvent(snap);
            })
            .catch(() => {});
          void adapter
            .getStopwatchState()
            .then((snap) => {
              if (!cancelled) appStore.getState().receiveStopwatchEvent(snap);
            })
            .catch(() => {});
        } else {
          flushExternalScopes(true);
        }
      }),
    );
    track(
      listen<{ scope: string }>("dewdrop://data-changed", (event) => {
        if (cancelled) return;
        for (const part of event.payload.scope.split(/[+,\s]+/)) {
          if (part) pendingScopes.add(part);
        }
        if (document.hidden) return;
        if (coalesceTimer !== null) {
          window.clearTimeout(coalesceTimer);
        }
        coalesceTimer = window.setTimeout(flushExternalScopes, 50);
        if (maxWaitTimer === null) {
          maxWaitTimer = window.setTimeout(flushExternalScopes, 150);
        }
      }),
    );
    track(
      listen("dewdrop://widgets-changed", () => {
        if (!cancelled) void appStore.getState().refreshActiveWidget();
      }),
    );
    track(
      listen<FocusTimerSnapshot>("dewdrop://focus-state", (event) => {
        if (!cancelled) appStore.getState().receiveFocusEvent(event.payload);
      }),
    );
    track(
      listen<ActiveStopwatchSnapshot>("dewdrop://stopwatch-state", (event) => {
        if (!cancelled) appStore.getState().receiveStopwatchEvent(event.payload);
      }),
    );
    track(
      listen<{ taskId: string }>("dewdrop://open-time-history", (event) => {
        if (!cancelled && event.payload.taskId) {
          void appStore.getState().openTimeHistory(event.payload.taskId);
        }
      }),
    );
    track(
      listen<{ taskId: string; listId: string }>("dewdrop://navigate-to-task", (event) => {
        if (!cancelled && event.payload?.taskId) {
          void appStore.getState().navigateToTask(event.payload.taskId, event.payload.listId);
        }
      }),
    );
    track(
      listen<{ section: string }>("dewdrop://open-settings-section", (event) => {
        if (!cancelled && event.payload.section) {
          appStore.setState({
            isSettingsOpen: true,
            isFocusOpen: false,
            settingsSection: event.payload.section as
              | "appearance"
              | "general"
              | "widgets"
              | "notes"
              | "tasks"
              | "reminders"
              | "focus"
              | "time"
              | "data"
              | "about",
          });
        }
      }),
    );
    track(
      listen<{ unresponsiveLabels?: string[] }>("dewdrop://note-flush-timeout", (event) => {
        if (cancelled) return;
        const count = event.payload.unresponsiveLabels?.length ?? 1;
        setFlushWarning(
          `Quit cancelled: ${count} open note${count === 1 ? "" : "s"} did not finish saving in time. Please check your note${count === 1 ? "" : "s"} and try again.`,
        );
      }),
    );
    return () => {
      cancelled = true;
      if (coalesceTimer !== null) {
        window.clearTimeout(coalesceTimer);
      }
      if (maxWaitTimer !== null) {
        window.clearTimeout(maxWaitTimer);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, []);

  const showShortcutWarning =
    shortcutStatus !== null &&
    shortcutStatus.enabled &&
    !shortcutStatus.registered &&
    shortcutStatus.error !== null;

  if (widgetHydrationError) {
    return (
      <main className="dewdrop-shell flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden p-5 text-center">
        <p role="alert" className="text-[12.5px] font-medium text-[var(--text-primary)]">
          Widget unavailable
        </p>
        <p className="max-w-[240px] text-[11.5px] leading-relaxed text-[var(--text-muted)]">
          {widgetHydrationError}
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void initialize()}
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => void hideWindow()}
            className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Close
          </button>
        </div>
      </main>
    );
  }

  return (
    <BackgroundLayer
      config={activeBackgroundConfig}
      themeMode={preferences.theme}
      className="dewdrop-shell h-full w-full"
    >
      <main className="flex h-full w-full flex-col overflow-hidden">
        <TitleBar />
        {isSettingsOpen ||
        isShortcutsOpen ||
        isFocusOpen ||
        timeHistoryTaskId ||
        attachmentsTaskId ? (
          <DeferredPanelBoundary
            onBack={() =>
              appStore.setState({
                isSettingsOpen: false,
                isShortcutsOpen: false,
                isFocusOpen: false,
                timeHistoryTaskId: null,
                attachmentsTaskId: null,
              })
            }
          >
            <Suspense fallback={<DeferredPanelFallback />}>
              {isSettingsOpen ? (
                <SettingsPanel />
              ) : isShortcutsOpen ? (
                <KeyboardShortcutsPanel />
              ) : isFocusOpen ? (
                <FocusModeView />
              ) : timeHistoryTaskId ? (
                <TimeHistoryPanel />
              ) : (
                <TaskAttachmentsPanel />
              )}
            </Suspense>
          </DeferredPanelBoundary>
        ) : (
          <>
            {flushWarning && (
              <div
                role="alert"
                className="mx-4 mt-2 flex items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--danger-text)]"
              >
                <span className="leading-snug">{flushWarning}</span>
                <button
                  type="button"
                  onClick={() => setFlushWarning(null)}
                  className="shrink-0 font-medium underline"
                >
                  Dismiss
                </button>
              </div>
            )}
            {showShortcutWarning && (
              <div
                role="status"
                className="mx-4 mt-2 flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--danger-text)]"
              >
                <span className="min-w-0 flex-1 leading-snug">{shortcutStatus.error}</span>
                <div className="flex shrink-0 items-center gap-1.5 font-medium">
                  <button
                    type="button"
                    onClick={() =>
                      appStore.setState({ isSettingsOpen: true, settingsSection: "general" })
                    }
                    className="dewdrop-focus rounded px-1.5 py-0.5 underline hover:bg-[var(--surface-hover)]"
                  >
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => void retryGlobalShortcut()}
                    className="dewdrop-focus rounded px-1.5 py-0.5 hover:bg-[var(--surface-hover)]"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => void updatePreferences({ globalShortcutEnabled: false })}
                    className="dewdrop-focus rounded px-1.5 py-0.5 hover:bg-[var(--surface-hover)]"
                  >
                    Disable
                  </button>
                </div>
              </div>
            )}
            <CompactFocusBar />
            <CompactTrackingBar />
            <SearchBar />
            <TaskComposer />
            <TaskList />
          </>
        )}
      </main>
    </BackgroundLayer>
  );
}

export default App;
