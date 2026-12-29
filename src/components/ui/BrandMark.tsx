import { useId } from "react";

interface BrandMarkProps {
  variant?: "gradient" | "gradient-dark" | "flat";
  size?: number;
  className?: string;
}

export function BrandMark({ variant = "gradient", size = 24, className }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `dewdrop-grad-${uid}`;
  const maskId = `dewdrop-mask-${uid}`;
  const isGradient = variant === "gradient" || variant === "gradient-dark";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        {variant === "gradient" && (
          <linearGradient id={gradId} x1="14" y1="6" x2="50" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#76A396" />
            <stop offset="50%" stopColor="#467A6B" />
            <stop offset="100%" stopColor="#29473F" />
          </linearGradient>
        )}
        {variant === "gradient-dark" && (
          <linearGradient id={gradId} x1="14" y1="6" x2="50" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B8D8CC" />
            <stop offset="52%" stopColor="#92C5B4" />
            <stop offset="100%" stopColor="#638B80" />
          </linearGradient>
        )}
        <mask id={maskId}>
          <rect width="64" height="64" fill="white" />
          <path
            d="M21.5 39.5L28.8 46.8L43 32.2"
            stroke="black"
            strokeWidth="5.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <path
        d="M32 4C32 4 54 27 54 40.5C54 51.8 44.15 60 32 60C19.85 60 10 51.8 10 40.5C10 27 32 4 32 4Z"
        fill={isGradient ? `url(#${gradId})` : "currentColor"}
        mask={`url(#${maskId})`}
      />
    </svg>
  );
}
