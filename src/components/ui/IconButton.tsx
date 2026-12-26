import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function IconButton({
  label,
  active = false,
  className = "",
  ref,
  children,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`dewdrop-focus inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-[var(--motion-hover)] ${
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
          : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
      } disabled:pointer-events-none disabled:opacity-35 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
