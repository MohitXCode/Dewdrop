import { X } from "lucide-react";
import type { TagColor } from "@/types/tag";

const TAG_STYLE: Record<TagColor, { bg: string; fg: string; border: string }> = {
  sage: { bg: "rgba(70, 122, 107, 0.14)", fg: "#335C50", border: "rgba(70, 122, 107, 0.28)" },
  ocean: { bg: "rgba(37, 120, 143, 0.14)", fg: "#1C5E70", border: "rgba(37, 120, 143, 0.28)" },
  lavender: {
    bg: "rgba(118, 88, 166, 0.14)",
    fg: "#563E7C",
    border: "rgba(118, 88, 166, 0.28)",
  },
  rose: { bg: "rgba(181, 77, 108, 0.14)", fg: "#8B364F", border: "rgba(181, 77, 108, 0.28)" },
  amber: { bg: "rgba(154, 107, 34, 0.14)", fg: "#754F15", border: "rgba(154, 107, 34, 0.28)" },
  sky: { bg: "rgba(59, 111, 168, 0.14)", fg: "#2B5481", border: "rgba(59, 111, 168, 0.28)" },
  slate: { bg: "rgba(89, 99, 112, 0.14)", fg: "#3F4752", border: "rgba(89, 99, 112, 0.28)" },
  coral: { bg: "rgba(194, 89, 78, 0.14)", fg: "#964037", border: "rgba(194, 89, 78, 0.28)" },
};

const TAG_STYLE_DARK: Record<TagColor, string> = {
  sage: "#9CD0BF",
  ocean: "#8DD0E3",
  lavender: "#CBB5F0",
  rose: "#F2A0B9",
  amber: "#E5C180",
  sky: "#9CC2EC",
  slate: "#BDC6D3",
  coral: "#F0A29A",
};

interface TagChipProps {
  name: string;
  color: TagColor;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}

export function TagChip({ name, color, onClick, onRemove, className = "" }: TagChipProps) {
  const isDark =
    typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const palette = TAG_STYLE[color];
  const fg = isDark ? TAG_STYLE_DARK[color] : palette.fg;

  const baseClass = `inline-flex max-w-[116px] shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-[1px] text-[10px] font-medium leading-[1.35] transition-opacity ${
    onClick ? "dewdrop-focus cursor-pointer hover:opacity-85" : ""
  } ${className}`;

  if (onClick && !onRemove) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={`Filter by #${name}`}
        aria-label={`Tag ${name}. Click to filter tasks.`}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, color: fg }}
        className={baseClass}
      >
        <span className="truncate">#{name}</span>
      </button>
    );
  }

  return (
    <span
      title={`#${name}`}
      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: fg }}
      className={baseClass}
    >
      <span className="truncate">#{name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove tag ${name}`}
          className="dewdrop-focus ml-0.5 rounded-full opacity-75 hover:opacity-100"
        >
          <X className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
