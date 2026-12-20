import type { MouseEvent } from "react";
import { Droplets, Minus, Moon, Pin, Settings, Sun } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useAppStore } from "@/stores/useAppStore";
import { resolveTheme } from "@/utils/theme";

export function TitleBar() {
  const tasks = useAppStore((state) => state.tasks);
  const preferences = useAppStore((state) => state.preferences);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const hideWindow = useAppStore((state) => state.hideWindow);
  const startWindowDrag = useAppStore((state) => state.startWindowDrag);

  const openCount = tasks.filter((task) => !task.completed).length;
  const effectiveTheme = resolveTheme(preferences.theme);

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest("button")) {
      return;
    }
    void startWindowDrag();
  };

  const handleToggleTheme = () => {
    const nextTheme = effectiveTheme === "dark" ? "light" : "dark";
    void updatePreferences({ theme: nextTheme });
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleMouseDown}
      className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2 pointer-events-none">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)]">
          <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          Dewdrop
        </h1>
        <span
          aria-label={`${openCount} open tasks`}
          className="rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]"
        >
          {openCount}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <IconButton
          label={preferences.alwaysOnTop ? "Unpin window" : "Pin window on top"}
          active={preferences.alwaysOnTop}
          aria-pressed={preferences.alwaysOnTop}
          onClick={() => void updatePreferences({ alwaysOnTop: !preferences.alwaysOnTop })}
        >
          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton
          label={effectiveTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          onClick={handleToggleTheme}
        >
          {effectiveTheme === "dark" ? (
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </IconButton>

        <IconButton
          label="Toggle settings"
          active={isSettingsOpen}
          aria-expanded={isSettingsOpen}
          onClick={toggleSettings}
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton label="Hide to tray" onClick={() => void hideWindow()}>
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>
      </div>
    </header>
  );
}
