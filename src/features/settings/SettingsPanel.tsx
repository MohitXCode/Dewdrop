import { useEffect, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Bell, Check, Download, FileText, RotateCcw, Upload } from "lucide-react";
import type { NotificationPermissionState } from "@/services/dewdropService";
import { useAppStore } from "@/stores/useAppStore";
import type { BackupPreview } from "@/types/backup";
import type { AccentColor, MissedReminderBehavior, ThemeMode } from "@/types/preferences";

function formatKeyCombo(event: KeyboardEvent<HTMLInputElement>): string | null {
  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push("Ctrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (event.metaKey) modifiers.push("Super");

  if (modifiers.length === 0) {
    return null;
  }

  const ignored = new Set(["Control", "Alt", "Shift", "Meta"]);
  if (ignored.has(event.key)) {
    return null;
  }

  const keyName =
    event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key;

  return [...modifiers, keyName].join("+");
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const ACCENT_OPTIONS: { value: AccentColor; label: string; swatch: string }[] = [
  { value: "sage", label: "Sage", swatch: "#638B80" },
  { value: "sky", label: "Sky", swatch: "#4B7F9E" },
  { value: "sand", label: "Sand", swatch: "#8C704B" },
  { value: "slate", label: "Slate", swatch: "#596370" },
];

interface SettingToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SettingToggle({ label, checked, onChange }: SettingToggleProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-[12.5px] text-[var(--text-primary)]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="dewdrop-focus h-4 w-4 rounded accent-[var(--accent-primary)]"
      />
    </label>
  );
}

export function SettingsPanel() {
  const preferences = useAppStore((state) => state.preferences);
  const error = useAppStore((state) => state.error);
  const updatePreferences = useAppStore((state) => state.updatePreferences);
  const toggleSettings = useAppStore((state) => state.toggleSettings);
  const exportBackupJson = useAppStore((state) => state.exportBackupJson);
  const exportBackupMarkdown = useAppStore((state) => state.exportBackupMarkdown);
  const pickAndPreviewBackup = useAppStore((state) => state.pickAndPreviewBackup);
  const importBackup = useAppStore((state) => state.importBackup);
  const getNotificationPermissionState = useAppStore(
    (state) => state.getNotificationPermissionState,
  );
  const sendTestNotification = useAppStore((state) => state.sendTestNotification);

  const [isCapturingShortcut, setIsCapturingShortcut] = useState(false);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [activateImportedReminders, setActivateImportedReminders] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<NotificationPermissionState>("prompt");

  useEffect(() => {
    void getNotificationPermissionState().then(setPermissionState);
  }, [getNotificationPermissionState]);

  const opacityPercent = Math.round(preferences.opacity * 100);

  const handleShortcutKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    if (event.key === "Escape") {
      setIsCapturingShortcut(false);
      return;
    }
    const combo = formatKeyCombo(event);
    if (!combo) {
      return;
    }
    setIsCapturingShortcut(false);
    void updatePreferences({ globalShortcut: combo, globalShortcutEnabled: true });
  };

  return (
    <section
      aria-label="Widget settings"
      className="dewdrop-panel-enter dewdrop-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-1 pb-4"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={toggleSettings}
          className="dewdrop-focus inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--motion-hover)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>
        <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">Settings</h2>
        <span className="w-10" aria-hidden="true" />
      </div>

      {/* Appearance */}
      <div className="space-y-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Appearance
        </h3>
        <div className="dewdrop-surface space-y-3 p-3">
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Theme mode">
            {THEME_OPTIONS.map((option) => {
              const selected = preferences.theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => void updatePreferences({ theme: option.value })}
                  className={`dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1.5 text-[12px] font-medium transition-colors duration-[var(--motion-hover)] ${
                    selected
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[var(--text-primary)]">Accent color</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Accent color">
              {ACCENT_OPTIONS.map((option) => {
                const selected = preferences.accentColor === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={`${option.label} accent`}
                    aria-pressed={selected}
                    onClick={() => void updatePreferences({ accentColor: option.value })}
                    style={{ backgroundColor: option.swatch }}
                    className={`dewdrop-focus flex h-5 w-5 items-center justify-center rounded-full text-white transition-transform duration-[var(--motion-hover)] ${
                      selected
                        ? "scale-105 ring-2 ring-[var(--border-strong)] ring-offset-1 ring-offset-transparent"
                        : ""
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[12.5px]">
              <label htmlFor="opacity-slider" className="text-[var(--text-primary)]">
                Background opacity
              </label>
              <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                {opacityPercent}%
              </span>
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
              className="dewdrop-focus w-full accent-[var(--accent-primary)]"
            />
          </div>
        </div>
      </div>

      {/* Behavior */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Behavior
        </h3>
        <div className="dewdrop-surface space-y-1 p-3">
          <SettingToggle
            label="Always on top"
            checked={preferences.alwaysOnTop}
            onChange={(checked) => void updatePreferences({ alwaysOnTop: checked })}
          />
          <SettingToggle
            label="Launch at startup"
            checked={preferences.launchAtStartup}
            onChange={(checked) => void updatePreferences({ launchAtStartup: checked })}
          />
          <SettingToggle
            label="Remember window position"
            checked={preferences.rememberPosition}
            onChange={(checked) => void updatePreferences({ rememberPosition: checked })}
          />
          <SettingToggle
            label="Remember window size"
            checked={preferences.rememberSize}
            onChange={(checked) => void updatePreferences({ rememberSize: checked })}
          />
          <div className="border-t border-[var(--border-subtle)] pt-2">
            <SettingToggle
              label="Global summon shortcut"
              checked={preferences.globalShortcutEnabled}
              onChange={(checked) => void updatePreferences({ globalShortcutEnabled: checked })}
            />
            {preferences.globalShortcutEnabled && (
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  aria-label="Global keyboard shortcut"
                  type="text"
                  readOnly
                  value={isCapturingShortcut ? "Press shortcut..." : preferences.globalShortcut}
                  onFocus={() => setIsCapturingShortcut(true)}
                  onBlur={() => setIsCapturingShortcut(false)}
                  onKeyDown={handleShortcutKeyDown}
                  className="dewdrop-focus min-w-0 flex-1 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  aria-label="Reset global shortcut"
                  title="Reset to Ctrl+Shift+Space"
                  onClick={() => void updatePreferences({ globalShortcut: "Ctrl+Shift+Space" })}
                  className="dewdrop-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="mt-1 text-[11px] text-[var(--danger-text)]">
                {error}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Tasks */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Tasks
        </h3>
        <div className="dewdrop-surface space-y-1 p-3">
          <SettingToggle
            label="Show completed tasks"
            checked={preferences.showCompleted}
            onChange={(checked) => void updatePreferences({ showCompleted: checked })}
          />
          <SettingToggle
            label="Move completed tasks to bottom"
            checked={preferences.moveCompletedToBottom}
            onChange={(checked) => void updatePreferences({ moveCompletedToBottom: checked })}
          />
          <SettingToggle
            label="Sort tasks by priority"
            checked={preferences.sortByPriority}
            onChange={(checked) => void updatePreferences({ sortByPriority: checked })}
          />
          <SettingToggle
            label="Smart date parsing"
            checked={preferences.smartParsingEnabled}
            onChange={(checked) => void updatePreferences({ smartParsingEnabled: checked })}
          />
        </div>
      </div>

      {/* Reminders */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Reminders
        </h3>
        <div className="dewdrop-surface space-y-2 p-3">
          <SettingToggle
            label="Enable reminders"
            checked={preferences.remindersEnabled}
            onChange={(checked) => void updatePreferences({ remindersEnabled: checked })}
          />

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="default-reminder-time"
              className="text-[12.5px] text-[var(--text-primary)]"
            >
              Default reminder time
            </label>
            <input
              id="default-reminder-time"
              type="time"
              value={preferences.defaultReminderTime}
              onChange={(event) => {
                if (event.target.value) {
                  void updatePreferences({ defaultReminderTime: event.target.value });
                }
              }}
              className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[12px] text-[var(--text-primary)]"
            />
          </div>

          <SettingToggle
            label="Notification sound"
            checked={preferences.reminderSoundEnabled}
            onChange={(checked) => void updatePreferences({ reminderSoundEnabled: checked })}
          />

          <SettingToggle
            label="Quiet hours"
            checked={preferences.quietHoursEnabled}
            onChange={(checked) => void updatePreferences({ quietHoursEnabled: checked })}
          />

          {preferences.quietHoursEnabled && (
            <div className="flex items-center justify-between gap-2 pl-2 text-[11.5px] text-[var(--text-secondary)]">
              <input
                aria-label="Quiet hours start"
                type="time"
                value={preferences.quietHoursStart}
                onChange={(event) => {
                  if (event.target.value) {
                    void updatePreferences({ quietHoursStart: event.target.value });
                  }
                }}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]"
              />
              <span>to</span>
              <input
                aria-label="Quiet hours end"
                type="time"
                value={preferences.quietHoursEnd}
                onChange={(event) => {
                  if (event.target.value) {
                    void updatePreferences({ quietHoursEnd: event.target.value });
                  }
                }}
                className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="missed-reminder-select"
              className="text-[12.5px] text-[var(--text-primary)]"
            >
              Missed reminders
            </label>
            <select
              id="missed-reminder-select"
              value={preferences.missedReminderBehavior}
              onChange={(event) =>
                void updatePreferences({
                  missedReminderBehavior: event.target.value as MissedReminderBehavior,
                })
              }
              className="dewdrop-focus rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
            >
              <option value="notifyOnce">Notify once</option>
              <option value="skip">Skip missed</option>
            </select>
          </div>

          <SettingToggle
            label="Show task titles in notifications"
            checked={preferences.showTaskTitleInNotifications}
            onChange={(checked) =>
              void updatePreferences({ showTaskTitleInNotifications: checked })
            }
          />

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Permission: <span className="font-medium capitalize">{permissionState}</span>
            </span>
            <button
              type="button"
              onClick={async () => {
                await sendTestNotification();
                const next = await getNotificationPermissionState();
                setPermissionState(next);
              }}
              className="dewdrop-focus inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              <Bell className="h-3 w-3" aria-hidden="true" />
              Test notification
            </button>
          </div>
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Backup &amp; Restore
        </h3>
        <div className="dewdrop-surface space-y-2 p-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={async () => {
                setBackupStatus(null);
                const savedPath = await exportBackupJson();
                if (savedPath) setBackupStatus("Saved JSON backup.");
              }}
              className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={async () => {
                setBackupStatus(null);
                const savedPath = await exportBackupMarkdown();
                if (savedPath) setBackupStatus("Saved Markdown export.");
              }}
              className="dewdrop-focus inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-hover)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Markdown
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              setBackupStatus(null);
              setConfirmReplace(false);
              setActivateImportedReminders(false);
              const preview = await pickAndPreviewBackup();
              if (preview) setBackupPreview(preview);
            }}
            className="dewdrop-focus flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Backup...
          </button>

          {backupPreview && (
            <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] p-2.5 text-[11.5px]">
              <p className="font-medium text-[var(--text-primary)]">
                Preview: {backupPreview.listCount} list(s), {backupPreview.taskCount} task(s)
              </p>
              {backupPreview.reminderCount > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={activateImportedReminders}
                    onChange={(event) => setActivateImportedReminders(event.target.checked)}
                    className="dewdrop-focus h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                  />
                  Activate {backupPreview.reminderCount} imported reminder(s)
                </label>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const msg = await importBackup(
                      backupPreview.filePath,
                      "merge",
                      activateImportedReminders,
                    );
                    setBackupPreview(null);
                    setConfirmReplace(false);
                    if (msg) setBackupStatus(msg);
                  }}
                  className="dewdrop-focus flex-1 rounded bg-[var(--accent-primary)] px-2 py-1 text-[11px] font-medium text-[var(--accent-contrast)]"
                >
                  Merge
                </button>
                {confirmReplace ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const msg = await importBackup(
                        backupPreview.filePath,
                        "replace",
                        activateImportedReminders,
                      );
                      setBackupPreview(null);
                      setConfirmReplace(false);
                      if (msg) setBackupStatus(msg);
                    }}
                    className="dewdrop-focus flex-1 rounded bg-[var(--danger-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--danger-text)]"
                  >
                    Confirm Replace
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReplace(true)}
                    className="dewdrop-focus flex-1 rounded border border-[var(--border-strong)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    Replace
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBackupPreview(null);
                    setConfirmReplace(false);
                  }}
                  className="dewdrop-focus rounded px-2 py-1 text-[11px] text-[var(--text-muted)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {backupStatus && (
            <p role="status" className="text-[11px] text-[var(--accent-primary)]">
              {backupStatus}
            </p>
          )}
        </div>
      </div>

      {/* About */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          About
        </h3>
        <div className="dewdrop-surface space-y-1.5 p-3 text-[12px] text-[var(--text-secondary)]">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--text-primary)]">Dewdrop</span>
            <span className="tabular-nums text-[var(--text-muted)]">v0.1.0</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Repository</span>
            <a
              href="https://github.com/MohitXCode/Dewdrop"
              target="_blank"
              rel="noreferrer"
              className="dewdrop-focus rounded text-[var(--accent-primary)] hover:underline"
            >
              MohitXCode/Dewdrop
            </a>
          </div>
          <div className="flex items-center justify-between">
            <span>License</span>
            <span className="text-[var(--text-muted)]">MIT</span>
          </div>
        </div>
      </div>
    </section>
  );
}
