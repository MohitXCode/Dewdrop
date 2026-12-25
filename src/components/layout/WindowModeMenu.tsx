import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Layers2, MonitorDown, MousePointerClick, Pin } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import type { WindowMode } from "@/types/widget";

const CONFIRM_KEY = "dewdrop.clickThroughConfirmed";

const MODE_OPTIONS: {
  value: WindowMode;
  label: string;
  description: string;
}[] = [
  {
    value: "normal",
    label: "Normal",
    description: "Standard floating window",
  },
  {
    value: "always_on_top",
    label: "Always on Top",
    description: "Stays above other windows",
  },
  {
    value: "desktop",
    label: "Desktop Mode",
    description: "Sits behind regular windows",
  },
];

function renderModeIcon(mode: WindowMode, className = "h-3.5 w-3.5") {
  switch (mode) {
    case "always_on_top":
      return <Pin className={className} aria-hidden="true" />;
    case "desktop":
      return <MonitorDown className={className} aria-hidden="true" />;
    default:
      return <Layers2 className={className} aria-hidden="true" />;
  }
}

interface WindowModeMenuProps {
  mode: WindowMode;
  onChange: (mode: WindowMode) => void;
  clickThrough?: boolean;
  onToggleClickThrough?: (enabled: boolean) => void;
  recoveryShortcutLabel?: string | null;
  disabledClickThroughReason?: string | null;
  buttonClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function WindowModeMenu({
  mode,
  onChange,
  clickThrough = false,
  onToggleClickThrough,
  recoveryShortcutLabel = null,
  disabledClickThroughReason = null,
  buttonClassName = "h-6 w-6",
  open: controlledOpen,
  onOpenChange,
}: WindowModeMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(open) : next;
      if (controlledOpen === undefined) {
        setUncontrolledOpen(resolved);
      }
      onOpenChange?.(resolved);
    },
    [controlledOpen, onOpenChange, open],
  );
  const [confirming, setConfirming] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const restoreTriggerFocus = () => {
    window.setTimeout(() => {
      containerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!open) return;
    if (!confirming) {
      const focusables =
        menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
      const activeIndex = MODE_OPTIONS.findIndex((o) => o.value === mode);
      focusables?.[activeIndex >= 0 ? activeIndex : 0]?.focus();
    }

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setConfirming(false);
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (confirming) {
          setConfirming(false);
        } else {
          setOpen(false);
          restoreTriggerFocus();
        }
        return;
      }
      if (!confirming && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitemradio"], [role="menuitemcheckbox"]',
          ) ?? [],
        );
        if (items.length === 0) return;
        event.preventDefault();
        const cur = items.indexOf(document.activeElement as HTMLButtonElement);
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const next = cur === -1 ? 0 : (cur + delta + items.length) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, confirming, mode, setOpen]);

  const currentLabel = MODE_OPTIONS.find((o) => o.value === mode)?.label ?? "Normal";

  const handleClickThroughAction = () => {
    if (!onToggleClickThrough) return;
    if (!clickThrough && disabledClickThroughReason) {
      return;
    }
    if (clickThrough) {
      setOpen(false);
      restoreTriggerFocus();
      onToggleClickThrough(false);
      return;
    }
    const confirmed =
      typeof window !== "undefined" && window.localStorage.getItem(CONFIRM_KEY) === "1";
    if (confirmed) {
      setOpen(false);
      restoreTriggerFocus();
      onToggleClickThrough(true);
    } else {
      setConfirming(true);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <IconButton
        label={`Window mode: ${currentLabel}${clickThrough ? " (click-through)" : ""}`}
        title={`Window mode: ${currentLabel}${clickThrough ? " · Click-through on" : ""}`}
        active={mode !== "normal" || clickThrough}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setConfirming(false);
          setOpen((v) => !v);
        }}
        className={buttonClassName}
      >
        {clickThrough ? (
          <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          renderModeIcon(mode)
        )}
      </IconButton>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Window mode"
          className="dewdrop-panel-enter dewdrop-scroll absolute top-full right-0 z-40 mt-1 max-h-[calc(100vh-44px)] w-52 max-w-[calc(100vw-16px)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1 text-[11.5px] text-[var(--text-primary)] shadow-xl backdrop-blur-md"
        >
          {confirming ? (
            <div className="space-y-2 p-2">
              <p className="text-[12px] font-semibold text-[var(--text-primary)]">
                Enable click-through?
              </p>
              <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                Mouse clicks will pass through this window. You can restore interaction from the
                Dewdrop system tray menu
                {recoveryShortcutLabel ? ` or by pressing ${recoveryShortcutLabel}` : ""}.
              </p>
              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="dewdrop-focus rounded-[var(--radius-sm)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.localStorage.setItem(CONFIRM_KEY, "1");
                    } catch {
                      // Ignore storage errors in restricted contexts.
                    }
                    setConfirming(false);
                    setOpen(false);
                    restoreTriggerFocus();
                    onToggleClickThrough?.(true);
                  }}
                  className="dewdrop-focus rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-contrast)] hover:opacity-90"
                >
                  Enable
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Window mode
              </p>
              {MODE_OPTIONS.map((opt) => {
                const active = opt.value === mode;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      setOpen(false);
                      restoreTriggerFocus();
                      if (!active) onChange(opt.value);
                    }}
                    className={`dewdrop-focus flex w-full items-start gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {active ? (
                        <Check
                          className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      ) : (
                        renderModeIcon(opt.value, "h-3 w-3 text-[var(--text-muted)]")
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium leading-tight">{opt.label}</span>
                      <span className="block text-[10px] leading-tight text-[var(--text-muted)]">
                        {opt.description}
                      </span>
                    </span>
                  </button>
                );
              })}

              {onToggleClickThrough && (
                <>
                  <div className="my-1 border-t border-[var(--border-subtle)]" />
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={clickThrough}
                    aria-disabled={!clickThrough && Boolean(disabledClickThroughReason)}
                    disabled={!clickThrough && Boolean(disabledClickThroughReason)}
                    title={
                      !clickThrough && disabledClickThroughReason
                        ? disabledClickThroughReason
                        : undefined
                    }
                    onClick={handleClickThroughAction}
                    className={`dewdrop-focus flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      clickThrough
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <MousePointerClick
                        className={`h-3.5 w-3.5 ${
                          clickThrough ? "text-[var(--accent-primary)]" : "text-[var(--text-muted)]"
                        }`}
                        aria-hidden="true"
                      />
                      <span className="font-medium leading-tight">Click-through</span>
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-medium ${
                        clickThrough
                          ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
                          : "bg-[var(--surface-hover)] text-[var(--text-muted)]"
                      }`}
                    >
                      {clickThrough ? "On" : "Off"}
                    </span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
