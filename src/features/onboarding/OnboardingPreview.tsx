import type { AccentColor, ThemeMode, ThemePreset } from "@/types/preferences";
import { resolveTheme } from "@/utils/theme";

export interface OnboardingPreviewProps {
  theme: ThemeMode;
  accent: AccentColor;
  preset: ThemePreset;
  compact?: boolean;
  showNote?: boolean;
}

const PRESET_PREVIEW_STYLES: Record<
  ThemePreset,
  { lightBg: string; darkBg: string; lightText: string; darkText: string }
> = {
  dewdrop: { lightBg: "#ffffff", darkBg: "#1e2421", lightText: "#1c211f", darkText: "#eef2f0" },
  midnight: { lightBg: "#1e293b", darkBg: "#0f172a", lightText: "#f1f5f9", darkText: "#f1f5f9" },
  lavender: { lightBg: "#f5f3ff", darkBg: "#261f3b", lightText: "#231c38", darkText: "#f2efff" },
  ocean: { lightBg: "#e8f3f7", darkBg: "#162a33", lightText: "#133240", darkText: "#e5f2f7" },
  forest: { lightBg: "#1f332a", darkBg: "#16261f", lightText: "#ecf5f0", darkText: "#ecf5f0" },
  rose: { lightBg: "#fff1f2", darkBg: "#331b21", lightText: "#3b1720", darkText: "#ffeef0" },
  sand: { lightBg: "#faf5eb", darkBg: "#2c241b", lightText: "#2e2418", darkText: "#f7efe4" },
  graphite: { lightBg: "#f1f3f5", darkBg: "#202327", lightText: "#1d2024", darkText: "#edf0f3" },
};

const ACCENT_HEX: Record<AccentColor, { light: string; dark: string }> = {
  sage: { light: "#467a6b", dark: "#76a396" },
  sky: { light: "#4b7f9e", dark: "#8dbdd9" },
  sand: { light: "#8c704b", dark: "#d4b489" },
  slate: { light: "#596370", dark: "#a6b0bd" },
};

export function OnboardingPreview({
  theme,
  accent,
  preset,
  compact = false,
  showNote = false,
}: OnboardingPreviewProps) {
  const effectiveTheme = resolveTheme(theme);
  const palette = PRESET_PREVIEW_STYLES[preset];
  const bg = effectiveTheme === "dark" ? palette.darkBg : palette.lightBg;
  const fg = effectiveTheme === "dark" ? palette.darkText : palette.lightText;
  const accentHex = effectiveTheme === "dark" ? ACCENT_HEX[accent].dark : ACCENT_HEX[accent].light;
  const isDarkSurface = effectiveTheme === "dark" || preset === "midnight" || preset === "forest";
  const rowBg = isDarkSurface ? "rgba(255,255,255,0.06)" : "rgba(28,33,31,0.04)";
  const chipBg = isDarkSurface ? "rgba(255,255,255,0.12)" : "rgba(28,33,31,0.08)";

  return (
    <div
      className="flex items-stretch gap-2.5"
      aria-label="Live Dewdrop workspace preview"
      data-preview-theme={effectiveTheme}
      data-preview-preset={preset}
      data-preview-accent={accent}
    >
      <div
        className="flex-1 rounded-2xl border p-3 text-left transition-colors"
        style={{
          background: bg,
          color: fg,
          borderColor: isDarkSurface ? "rgba(255,255,255,0.12)" : "rgba(28,33,31,0.1)",
          boxShadow: "0 10px 26px -14px rgba(15, 25, 20, 0.25)",
        }}
      >
        <div className="mb-2 flex items-center justify-between text-[11.5px] font-semibold">
          <span>Inbox</span>
          <span
            className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
            style={{ background: chipBg, color: accentHex }}
          >
            {compact ? "Ready" : "2"}
          </span>
        </div>

        {compact ? (
          <div
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11.5px]"
            style={{ background: rowBg }}
          >
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-full border-2"
              style={{ borderColor: accentHex }}
            />
            <span>Your inbox is clear.</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px]"
              style={{ background: rowBg }}
            >
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border-2"
                style={{ borderColor: accentHex }}
              />
              <span className="truncate">Prepare weekly notes</span>
              <span
                className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px]"
                style={{ background: chipBg }}
              >
                Today
              </span>
            </div>
            <div
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px]"
              style={{ background: rowBg }}
            >
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border-2"
                style={{ borderColor: accentHex }}
              />
              <span className="truncate">Send design feedback</span>
              <span
                className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                style={{ background: "rgba(220, 80, 70, 0.16)", color: "#dc5046" }}
              >
                High
              </span>
            </div>
          </div>
        )}
      </div>

      {showNote && (
        <div
          className="w-[146px] shrink-0 rounded-2xl border p-3 text-left"
          style={{
            background: isDarkSurface ? "rgba(74, 62, 34, 0.55)" : "#fef9e7",
            color: isDarkSurface ? "#f5ebd1" : "#3a321d",
            borderColor: isDarkSurface ? "rgba(255,255,255,0.12)" : "rgba(180,150,70,0.22)",
          }}
        >
          <div className="mb-1 text-[11px] font-semibold">Quick Note</div>
          <p className="text-[11px] leading-snug opacity-80">Always nearby on your desktop.</p>
        </div>
      )}
    </div>
  );
}
