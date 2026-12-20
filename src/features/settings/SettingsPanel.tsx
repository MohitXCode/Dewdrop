import { useAppStore } from "@/stores/useAppStore";
import type { ThemeMode } from "@/types/preferences";

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsPanel() {
  const preferences = useAppStore((state) => state.preferences);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);

  const opacityPercent = Math.round(preferences.opacity * 100);

  return (
    <section
      aria-label="Widget settings"
      className="dewdrop-scroll flex flex-1 flex-col justify-between gap-4 overflow-y-auto px-4 py-3.5"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Preferences</h2>
          <button
            type="button"
            onClick={toggleSettings}
            className="dewdrop-focus rounded-md px-2 py-1 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
          >
            Done
          </button>
        </div>

        <div className="dewdrop-surface space-y-3 p-3">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Appearance
            </span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Theme mode">
              {THEME_OPTIONS.map((option) => {
                const selected = preferences.theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => void updatePreferences({ theme: option.value })}
                    className={`dewdrop-focus rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                        : "bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="opacity-slider" className="font-medium text-[var(--text-secondary)]">
                Background opacity
              </label>
              <span className="tabular-nums text-[var(--text-muted)]">{opacityPercent}%</span>
            </div>
            <input
              id="opacity-slider"
              type="range"
              min={45}
              max={100}
              step={1}
              value={opacityPercent}
              onChange={(event) => {
                const next = Number(event.target.value) / 100;
                void updatePreferences({ opacity: next });
              }}
              className="w-full accent-[var(--accent-primary)]"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Keep window always on top
            </span>
            <input
              type="checkbox"
              checked={preferences.alwaysOnTop}
              onChange={(event) => void updatePreferences({ alwaysOnTop: event.target.checked })}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
          </label>
        </div>

        <div className="dewdrop-surface space-y-1.5 p-3 text-xs text-[var(--text-muted)]">
          <p className="font-medium text-[var(--text-secondary)]">Keyboard shortcuts</p>
          <div className="flex justify-between">
            <span>Focus new task input</span>
            <kbd className="rounded bg-[var(--surface-hover)] px-1.5 py-0.5 font-mono text-[11px]">
              Ctrl+N
            </kbd>
          </div>
          <div className="flex justify-between">
            <span>Toggle settings</span>
            <kbd className="rounded bg-[var(--surface-hover)] px-1.5 py-0.5 font-mono text-[11px]">
              Ctrl+,
            </kbd>
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] text-[var(--text-muted)]">
        Stored locally on this device. No cloud sync or telemetry.
      </p>
    </section>
  );
}
