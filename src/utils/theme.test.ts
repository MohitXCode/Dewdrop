import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import { applyVisualPreferences, deriveCustomAccentTokens, normalizeHexColor } from "@/utils/theme";

describe("theme utilities", () => {
  it("normalizes and validates hex accent colors", () => {
    expect(normalizeHexColor(" #3b66b0 ")).toBe("#3B66B0");
    expect(normalizeHexColor("#FFF")).toBeNull();
    expect(normalizeHexColor("not-a-color")).toBeNull();
  });

  it("derives readable contrast foregrounds for custom accents", () => {
    const darkOnBright = deriveCustomAccentTokens("#FFE066", "dark");
    expect(darkOnBright?.contrast).toBe("#16181D");

    const whiteOnDeep = deriveCustomAccentTokens("#1E3A8A", "light");
    expect(whiteOnDeep?.contrast).toBe("#FFFFFF");
  });

  it("applies preset, material, typography, density, and custom accent to root", () => {
    applyVisualPreferences({
      ...DEFAULT_PREFERENCES,
      theme: "dark",
      themePreset: "lavender",
      backgroundMaterial: "solid",
      cornerRadius: "pill",
      fontFamily: "mono",
      fontSize: "large",
      taskDensity: "spacious",
      reduceMotion: true,
      customAccentColor: "#7C3AED",
    });

    const root = document.documentElement;
    expect(root.dataset.theme).toBe("dark");
    expect(root.dataset.preset).toBe("lavender");
    expect(root.dataset.material).toBe("solid");
    expect(root.dataset.radius).toBe("pill");
    expect(root.dataset.font).toBe("mono");
    expect(root.dataset.fontSize).toBe("large");
    expect(root.dataset.density).toBe("spacious");
    expect(root.dataset.motion).toBe("reduced");
    expect(root.style.getPropertyValue("--accent-primary")).toBe("#7C3AED");

    applyVisualPreferences(DEFAULT_PREFERENCES);
    expect(root.style.getPropertyValue("--accent-primary")).toBe("");
  });
});
