import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  blendHexOver,
  CURATED_BACKGROUND_PRESETS,
  measureWcagContrast,
  resolveBackgroundSurface,
} from "@/features/appearance/backgroundPresets";
import { BackgroundSettingsSection } from "@/features/appearance/BackgroundSettingsSection";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_PREFERENCES } from "@/types/preferences";

describe("Phase 33A curated presets & contrast", () => {
  it("defines all 12 curated themes with WCAG AA (>= 4.5:1) primary text contrast", () => {
    expect(CURATED_BACKGROUND_PRESETS).toHaveLength(12);
    for (const preset of CURATED_BACKGROUND_PRESETS) {
      const surface = resolveBackgroundSurface(preset.config, preset.tone);
      expect(surface.isCustom).toBe(true);
      const fg = surface.cssVars["--text-primary"] ?? "#161B1D";
      const bgSamples: string[] = [];
      if (preset.config.mode === "gradient" && preset.config.gradientStops) {
        for (const stop of preset.config.gradientStops) {
          bgSamples.push(stop.color);
        }
      } else if (preset.config.mode === "glass") {
        const tint = preset.config.glassTint ?? "#F4F8F6";
        bgSamples.push(blendHexOver(tint, "#FFFFFF", preset.config.opacity));
        bgSamples.push(blendHexOver(tint, "#D8E0E5", preset.config.opacity));
      } else if (preset.config.solidColor) {
        bgSamples.push(preset.config.solidColor);
      }
      for (const bg of bgSamples) {
        const ratio = measureWcagContrast(fg, bg);
        expect(ratio, `${preset.label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("BackgroundSettingsSection", () => {
  it("previews drafts without committing, rolls back on Cancel, and confirms Apply to all", async () => {
    const updatePreferences = vi.fn().mockResolvedValue(undefined);
    const applyBackgroundToAllWidgets = vi.fn().mockResolvedValue(true);
    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES },
      globalPreferences: { ...DEFAULT_PREFERENCES },
      activeWidget: null,
      draftBackgroundPreview: null,
      updatePreferences,
      applyBackgroundToAllWidgets,
    });

    render(<BackgroundSettingsSection />);

    // Select Midnight Sky preset -> live preview updates, no DB write yet
    fireEvent.click(screen.getByRole("button", { name: "Midnight Sky" }));
    expect(appStore.getState().draftBackgroundPreview?.presetId).toBe("midnight-sky");
    expect(updatePreferences).not.toHaveBeenCalled();

    // Cancel discards draft
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(appStore.getState().draftBackgroundPreview).toBeNull();

    // Switch to Solid, test invalid HEX validation, then valid HEX
    fireEvent.click(screen.getByRole("radio", { name: "Solid" }));
    const hexInput = screen.getByLabelText("Solid background HEX color");
    fireEvent.change(hexInput, { target: { value: "bad" } });
    expect(screen.getByText("Use #RRGGBB format.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();

    fireEvent.change(hexInput, { target: { value: "#EAF1EE" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();

    // Switch to Gradient and test Reverse + 3rd stop
    fireEvent.click(screen.getByRole("radio", { name: "Gradient" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Add 3rd color stop" }));
    expect(screen.getByLabelText("Gradient stop 3 color")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reverse" }));

    // Apply to all requires confirmation
    fireEvent.click(screen.getByRole("button", { name: "Apply to all" }));
    expect(
      screen.getByRole("alertdialog", { name: "Apply background to all widgets" }),
    ).toBeInTheDocument();
    expect(applyBackgroundToAllWidgets).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(applyBackgroundToAllWidgets).toHaveBeenCalledTimes(1);
  });
});
