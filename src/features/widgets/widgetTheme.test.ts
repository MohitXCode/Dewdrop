import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import type { DesktopWidget } from "@/types/widget";
import { resolveEffectivePreferences } from "@/utils/theme";

const baseWidget: DesktopWidget = {
  id: "w-1",
  windowLabel: "widget-abc",
  name: "Work Board",
  listId: "work",
  posX: 100,
  posY: 120,
  logicalWidth: 320,
  logicalHeight: 420,
  alwaysOnTop: true,
  visible: true,
  restoreOnStartup: true,
  themeOverride: null,
  accentOverride: null,
  opacityOverride: null,
  showCompleted: false,
  sortOrder: 1,
  createdAt: 1,
  updatedAt: 1,
};

describe("resolveEffectivePreferences", () => {
  it("inherits global appearance when widget overrides are null", () => {
    const effective = resolveEffectivePreferences(
      { ...DEFAULT_PREFERENCES, theme: "light", accentColor: "sage", opacity: 0.86 },
      baseWidget,
    );
    expect(effective.theme).toBe("light");
    expect(effective.accentColor).toBe("sage");
    expect(effective.opacity).toBe(0.86);
    expect(effective.selectedListId).toBe("work");
    expect(effective.alwaysOnTop).toBe(true);
    expect(effective.showCompleted).toBe(false);
  });

  it("applies independent dark theme, accent preset, custom hex, and opacity overrides", () => {
    const withPreset = resolveEffectivePreferences(
      { ...DEFAULT_PREFERENCES, theme: "light", customAccentColor: "#112233" },
      { ...baseWidget, themeOverride: "dark", accentOverride: "sky", opacityOverride: 0.94 },
    );
    expect(withPreset.theme).toBe("dark");
    expect(withPreset.accentColor).toBe("sky");
    expect(withPreset.customAccentColor).toBeNull();
    expect(withPreset.opacity).toBe(0.94);

    const withHex = resolveEffectivePreferences(DEFAULT_PREFERENCES, {
      ...baseWidget,
      accentOverride: "#3a7bd5",
    });
    expect(withHex.customAccentColor).toBe("#3A7BD5");
  });

  it("keeps distinct widget list selections completely isolated from global preferences", () => {
    const global = { ...DEFAULT_PREFERENCES, selectedListId: "default" };
    const wA = resolveEffectivePreferences(global, { ...baseWidget, id: "a", listId: "work" });
    const wB = resolveEffectivePreferences(global, { ...baseWidget, id: "b", listId: "personal" });
    expect(wA.selectedListId).toBe("work");
    expect(wB.selectedListId).toBe("personal");
    expect(global.selectedListId).toBe("default");
  });
});
