import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BackgroundLayer } from "@/components/layout/BackgroundLayer";
import {
  evaluateLuminanceSamples,
  evictBackgroundAssetCache,
  getBackgroundAssetCacheSize,
  getCachedBackgroundAssetDataUrl,
  seedBackgroundAssetCache,
} from "@/features/appearance/backgroundAssetCache";
import {
  blendHexOver,
  CURATED_BACKGROUND_PRESETS,
  measureWcagContrast,
  resolveBackgroundSurface,
} from "@/features/appearance/backgroundPresets";
import { BackgroundSettingsSection } from "@/features/appearance/BackgroundSettingsSection";
import { PersonalizationLibrarySubpage } from "@/features/appearance/PersonalizationLibrarySubpage";
import {
  clearAppearanceClipboard,
  copyAppearanceSnapshot,
  readAppearanceClipboard,
  subscribeAppearanceClipboard,
} from "@/features/appearance/appearanceClipboard";
import { createDefaultImageConfig } from "@/features/appearance/backgroundPresets";
import { ImageStudioSubpage } from "@/features/appearance/ImageStudioSubpage";
import { appStore } from "@/stores/useAppStore";
import { DEFAULT_BACKGROUND_CONFIG } from "@/types/background";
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
        expect(ratio, `${preset.label} primary (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
        const secondaryFg = surface.cssVars["--text-secondary"] ?? "#434B52";
        const secondaryRatio = measureWcagContrast(secondaryFg, bg);
        expect(
          secondaryRatio,
          `${preset.label} secondary (${secondaryFg} on ${bg})`,
        ).toBeGreaterThanOrEqual(4.5);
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

  it("preserves individual widget overrides when updating Global, and separates Reset from Apply", async () => {
    const updatePreferences = vi.fn().mockResolvedValue(undefined);
    const setActiveWidgetBackground = vi.fn().mockResolvedValue(true);
    const widgetBg = CURATED_BACKGROUND_PRESETS[2]?.config ?? null;
    const globalBg = CURATED_BACKGROUND_PRESETS[0]?.config ?? null;
    appStore.setState({
      preferences: { ...DEFAULT_PREFERENCES, backgroundConfig: globalBg },
      globalPreferences: { ...DEFAULT_PREFERENCES, backgroundConfig: globalBg },
      activeWidget: {
        id: "main",
        windowLabel: "main",
        name: "Main",
        listId: "default",
        posX: null,
        posY: null,
        logicalWidth: 320,
        logicalHeight: 420,
        alwaysOnTop: false,
        visible: true,
        restoreOnStartup: true,
        themeOverride: null,
        accentOverride: null,
        opacityOverride: null,
        backgroundConfig: widgetBg,
        showCompleted: true,
        sortOrder: 0,
        createdAt: 1,
        updatedAt: 1,
      },
      draftBackgroundPreview: null,
      updatePreferences,
      setActiveWidgetBackground,
    });

    render(<BackgroundSettingsSection onBack={vi.fn()} />);

    // Starts in "This widget" scope because widget has override
    expect(screen.getByText("Custom on Main")).toBeInTheDocument();

    // Reset updates draft & preview first, does NOT write to SQLite until Apply
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(setActiveWidgetBackground).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved")).toBeInTheDocument();

    // Cancel restores Midnight Sky override
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Unsaved")).not.toBeInTheDocument();

    // Switch to Global scope, pick Warm Sand, Apply -> updates globalPreferences ONLY (never clears widget override!)
    fireEvent.click(screen.getByRole("button", { name: "Global" }));
    fireEvent.click(screen.getByRole("button", { name: "Warm Sand" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(updatePreferences).toHaveBeenCalledTimes(1);
    expect(setActiveWidgetBackground).not.toHaveBeenCalled();
  });
});

describe("Phase 33B image backgrounds & readability", () => {
  it("evaluateLuminanceSamples selects dark/light tone, recommended overlay, and flags low contrast", () => {
    const bright = evaluateLuminanceSamples([0.88, 0.92, 0.85, 0.9], 0.25);
    expect(bright.tone).toBe("light");
    expect(bright.lowContrastWarning).toBe(false);
    expect(bright.estimatedMinContrast).toBeGreaterThanOrEqual(4.5);

    const dark = evaluateLuminanceSamples([0.08, 0.12, 0.1, 0.15], 0.25);
    expect(dark.tone).toBe("dark");
    expect(dark.lowContrastWarning).toBe(false);
    expect(dark.estimatedMinContrast).toBeGreaterThanOrEqual(4.5);

    // Mixed bright/dark photo with zero overlay triggers low-contrast warning
    const mixedZero = evaluateLuminanceSamples([0.05, 0.95, 0.85, 0.1], 0);
    expect(mixedZero.lowContrastWarning).toBe(true);
    expect(mixedZero.recommendedOverlay).toBeGreaterThan(0.2);
  });

  it("BackgroundLayer falls back cleanly and invokes onMissingAsset when an image asset is missing", async () => {
    const missingId = "missing-asset-test";
    evictBackgroundAssetCache(missingId);
    const onMissingAsset = vi.fn();
    render(
      <BackgroundLayer
        config={createDefaultImageConfig(missingId)}
        themeMode="light"
        onMissingAsset={onMissingAsset}
      >
        <span>Task content</span>
      </BackgroundLayer>,
    );
    expect(screen.getByText("Task content")).toBeInTheDocument();
    await waitFor(() => {
      expect(onMissingAsset).toHaveBeenCalledWith(missingId);
    });
  });

  it("ImageStudioSubpage supports Framing, Adjustments, Readability tabs and Apply/Cancel/Remove", () => {
    const assetId = "studio-test-asset";
    seedBackgroundAssetCache(
      assetId,
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    );
    const onChangeDraft = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();
    const onRemoveImage = vi.fn();

    render(
      <ImageStudioSubpage
        draft={createDefaultImageConfig(assetId)}
        themeMode="light"
        saving={false}
        onChangeDraft={onChangeDraft}
        onBack={vi.fn()}
        onCancel={onCancel}
        onApply={onApply}
        onRemoveImage={onRemoveImage}
      />,
    );

    expect(screen.getByRole("tab", { name: "Framing" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Contain" }));
    expect(onChangeDraft).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: "Adjustments" }));
    expect(screen.getByLabelText("Background blur")).toBeInTheDocument();
    expect(screen.getByLabelText("Brightness")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Readability" }));
    expect(screen.getByLabelText("Image readability overlay")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    expect(onRemoveImage).toHaveBeenCalledTimes(1);
  });

  it("evaluateLuminanceSamples accounts for tint, opacity, contrast, blur, and base surface", () => {
    // Low-opacity bright image over dark base surface shifts toward dark tone
    const overDark = evaluateLuminanceSamples([0.9, 0.9, 0.9], 0.25, {
      opacity: 0.3,
      baseSurfaceHex: "#181B20",
    });
    expect(overDark.tone).toBe("dark");

    // Heavy dark tint over bright image shifts tone to dark
    const darkTinted = evaluateLuminanceSamples([0.9, 0.9, 0.9], 0.25, {
      tintHex: "#101418",
      tintOpacity: 0.6,
    });
    expect(darkTinted.tone).toBe("dark");

    // Blur smooths extreme local luminance spikes
    const sharpMixed = evaluateLuminanceSamples([0.05, 0.95, 0.5, 0.5], 0.25, { blurPx: 0 });
    const blurredMixed = evaluateLuminanceSamples([0.05, 0.95, 0.5, 0.5], 0.25, { blurPx: 20 });
    expect(blurredMixed.maxLuminance).toBeLessThan(sharpMixed.maxLuminance);
  });

  it("bounds image data URL cache via LRU eviction and applies image fit & positioning", () => {
    for (let i = 0; i < 16; i++) {
      seedBackgroundAssetCache(`lru-test-${i}`, `data:image/png;base64,test${i}`);
    }
    expect(getBackgroundAssetCacheSize()).toBe(12);
    expect(getCachedBackgroundAssetDataUrl("lru-test-0")).toBeNull();
    expect(getCachedBackgroundAssetDataUrl("lru-test-15")).toBe("data:image/png;base64,test15");

    const fitCfg = {
      ...createDefaultImageConfig("lru-test-15"),
      imageFit: "contain" as const,
      imagePosX: 25,
      imagePosY: 75,
      imageZoom: 1.5,
    };
    const { container } = render(
      <BackgroundLayer config={fitCfg} themeMode="dark">
        <span>Positioned</span>
      </BackgroundLayer>,
    );
    const layer = container.querySelector('[data-bg-mode="image"] > div');
    expect(layer).toHaveStyle({
      backgroundSize: "contain",
      backgroundPosition: "25% 75%",
    });
  });
});

describe("Phase 33C Personalization Library & Clipboard", () => {
  it("copies and pastes appearance-only properties without leaking unrelated fields", () => {
    clearAppearanceClipboard();
    const extraSnap = {
      theme: "dark" as const,
      accentColor: "sage" as const,
      customAccentHex: "#467A6B",
      opacity: 0.94,
      backgroundConfig: CURATED_BACKGROUND_PRESETS[1]?.config ?? DEFAULT_BACKGROUND_CONFIG,
      tasks: ["secret-task"],
      windowCoordinates: { x: 100, y: 200 },
    };
    copyAppearanceSnapshot(extraSnap);
    const read = readAppearanceClipboard();
    expect(read).not.toBeNull();
    expect(read?.theme).toBe("dark");
    expect(read?.customAccentHex).toBe("#467A6B");
    expect("tasks" in (read as unknown as Record<string, unknown>)).toBe(false);
    expect("windowCoordinates" in (read as unknown as Record<string, unknown>)).toBe(false);
  });

  it("renders PersonalizationLibrarySubpage tabs, search filtering, and miniature preview cards", () => {
    render(<PersonalizationLibrarySubpage onBack={vi.fn()} onOpenBackgroundEditor={vi.fn()} />);

    expect(screen.getByRole("tab", { name: "All Themes" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Favorites" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Recent" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Workspaces" })).toBeInTheDocument();

    // Miniature cards show sample task content rather than bare color blocks
    expect(screen.getAllByText("Morning check-in").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Search themes"), {
      target: { value: "Midnight Sky" },
    });
    expect(screen.getByText("Midnight Sky")).toBeInTheDocument();
    expect(screen.queryByText("Warm Sand")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Favorites" }));
    expect(screen.getByText(/No favorite themes yet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Recent" }));
    expect(screen.getByText(/No recent appearances recorded yet/i)).toBeInTheDocument();
  });

  it("synchronizes appearance clipboard across windows and rejects invalid clipboard payloads", () => {
    clearAppearanceClipboard();
    const cb = vi.fn();
    const unsub = subscribeAppearanceClipboard(cb);

    copyAppearanceSnapshot({
      theme: "light",
      accentColor: "sage",
      customAccentHex: null,
      opacity: 0.92,
      backgroundConfig: CURATED_BACKGROUND_PRESETS[0]?.config ?? DEFAULT_BACKGROUND_CONFIG,
    });

    // Simulate Widget B writing a newer appearance directly to shared localStorage
    window.localStorage.setItem(
      "dewdrop.appearance.clipboard.v1",
      JSON.stringify({
        theme: "dark",
        accentColor: "sky",
        customAccentHex: "#3B66B0",
        opacity: 0.88,
        backgroundConfig: CURATED_BACKGROUND_PRESETS[2]?.config ?? DEFAULT_BACKGROUND_CONFIG,
      }),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: "dewdrop.appearance.clipboard.v1" }));
    expect(cb).toHaveBeenCalledWith(true);

    const synced = readAppearanceClipboard();
    expect(synced?.theme).toBe("dark");
    expect(synced?.accentColor).toBe("sky");
    expect(synced?.customAccentHex).toBe("#3B66B0");

    // Invalid clipboard payload is rejected safely
    window.localStorage.setItem("dewdrop.appearance.clipboard.v1", JSON.stringify({ opacity: 5 }));
    expect(readAppearanceClipboard()?.theme).toBe("dark");
    unsub();
  });
});
