import { useEffect, useRef, useState } from "react";
import { Check, Layers2, MonitorDown, Pin } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import type { WindowMode } from "@/types/widget";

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
  buttonClassName?: string;
}

export function WindowModeMenu({
  mode,
  onChange,
  buttonClassName = "h-6 w-6",
}: WindowModeMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const restoreTriggerFocus = () => {
    window.setTimeout(() => {
      containerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!open) return;
    const focusables =
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    const activeIndex = MODE_OPTIONS.findIndex((o) => o.value === mode);
    focusables?.[activeIndex >= 0 ? activeIndex : 0]?.focus();

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        restoreTriggerFocus();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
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
  }, [open, mode]);

  const currentLabel = MODE_OPTIONS.find((o) => o.value === mode)?.label ?? "Normal";

  return (
    <div ref={containerRef} className="relative">
      <IconButton
        label={`Window mode: ${currentLabel}`}
        title={`Window mode: ${currentLabel}`}
        active={mode !== "normal"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={buttonClassName}
      >
        {renderModeIcon(mode)}
      </IconButton>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Window mode"
          className="dewdrop-panel-enter absolute top-full right-0 z-40 mt-1 w-48 max-w-[calc(100vw-16px)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1 text-[11.5px] text-[var(--text-primary)] shadow-xl backdrop-blur-md"
        >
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
        </div>
      )}
    </div>
  );
}
