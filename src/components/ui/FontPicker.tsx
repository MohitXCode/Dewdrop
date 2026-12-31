import type { FontFamilyPreset } from "@/types/preferences";

const FONT_OPTIONS: { value: FontFamilyPreset; label: string }[] = [
  { value: "system", label: "System default" },
  { value: "segoeUi", label: "Segoe UI" },
  { value: "segoeUiVariable", label: "Segoe UI Variable" },
  { value: "inter", label: "Inter" },
  { value: "georgia", label: "Georgia" },
  { value: "verdana", label: "Verdana" },
  { value: "mono", label: "Monospace" },
];

interface FontPickerProps {
  value: FontFamilyPreset;
  onChange: (value: FontFamilyPreset) => void;
  disabled?: boolean;
}

export function FontPicker({ value, onChange, disabled }: FontPickerProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <label
        htmlFor="font-family-select"
        className="flex shrink-0 items-center gap-2 text-[12px] text-[var(--text-primary)]"
      >
        <span aria-hidden="true" className="text-base font-semibold text-[var(--accent-primary)]">
          Aa
        </span>
        Font
      </label>
      <select
        id="font-family-select"
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value as FontFamilyPreset)}
        className="dewdrop-focus min-w-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2 py-1 text-[11.5px] text-[var(--text-primary)]"
      >
        {FONT_OPTIONS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
