import { useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { Droplet, Pin, Settings, X } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useAppStore } from "@/stores/useAppStore";

export function TitleBar() {
  const openCount = useAppStore((state) =>
    state.tasks.reduce((count, task) => (task.completed ? count : count + 1), 0),
  );
  const preferences = useAppStore((state) => state.preferences);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const hideWindow = useAppStore((state) => state.hideWindow);
  const startWindowDrag = useAppStore((state) => state.startWindowDrag);

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(preferences.listTitle);

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isEditingTitle) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest("button, input")) {
      return;
    }
    void startWindowDrag();
  };

  const beginEditTitle = () => {
    setDraftTitle(preferences.listTitle);
    setIsEditingTitle(true);
  };

  const commitTitle = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(preferences.listTitle);
      setIsEditingTitle(false);
      return;
    }
    if (trimmed !== preferences.listTitle) {
      await updatePreferences({ listTitle: trimmed });
    }
    setIsEditingTitle(false);
  };

  const handleTitleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void commitTitle();
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setDraftTitle(preferences.listTitle);
      setIsEditingTitle(false);
    }
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleMouseDown}
      className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="pointer-events-none flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
          aria-hidden="true"
        >
          <Droplet className="h-3.5 w-3.5" strokeWidth={2.2} />
        </span>

        {isEditingTitle ? (
          <form onSubmit={handleTitleSubmit} className="min-w-0">
            <input
              aria-label="Edit list title"
              type="text"
              autoFocus
              maxLength={40}
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={handleTitleKeyDown}
              className="w-32 rounded-[var(--radius-sm)] bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[14px] font-semibold tracking-tight text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-primary)]"
            />
          </form>
        ) : (
          <h1
            onDoubleClick={beginEditTitle}
            title="Double-click to rename list"
            className="truncate text-[14px] font-semibold tracking-tight text-[var(--text-primary)]"
          >
            {preferences.listTitle}
          </h1>
        )}

        <span
          aria-label={`${openCount} remaining tasks`}
          className="pointer-events-none shrink-0 rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-secondary)]"
        >
          {openCount}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton
          label={preferences.alwaysOnTop ? "Unpin window" : "Pin window on top"}
          active={preferences.alwaysOnTop}
          aria-pressed={preferences.alwaysOnTop}
          onClick={() => void updatePreferences({ alwaysOnTop: !preferences.alwaysOnTop })}
        >
          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton
          label="Settings"
          active={isSettingsOpen}
          aria-expanded={isSettingsOpen}
          onClick={toggleSettings}
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>

        <IconButton
          label="Close widget to tray"
          onClick={() => void hideWindow()}
          className="hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>
      </div>
    </header>
  );
}
