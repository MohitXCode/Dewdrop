import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "@/types/preferences";
import { applyVisualPreferences, deriveCustomAccentTokens, normalizeHexColor } from "@/utils/theme";

function contrastRatio(fgHex: string, bgHex: string): number {
  const lum = (hex: string) => {
    const rgb = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((c) => {
      const s = parseInt(c, 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * (rgb[0] ?? 0) + 0.7152 * (rgb[1] ?? 0) + 0.0722 * (rgb[2] ?? 0);
  };
  const l1 = lum(fgHex);
  const l2 = lum(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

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

  it("meets WCAG 2.2 AA contrast (>= 4.5:1) for light-mode design tokens", () => {
    expect(contrastRatio("#467A6B", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#5C626B", "#FBFBFC")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#5E646D", "#FBFBFC")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#396B8A", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#856129", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#B24336", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);

    for (const sample of ["#467A6B", "#3B66B0", "#7658A6", "#FFE066", "#111111"]) {
      const lightTokens = deriveCustomAccentTokens(sample, "light");
      const darkTokens = deriveCustomAccentTokens(sample, "dark");
      expect(lightTokens).not.toBeNull();
      expect(darkTokens).not.toBeNull();
      if (lightTokens && darkTokens) {
        expect(contrastRatio(lightTokens.contrast, lightTokens.primary)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrastRatio(darkTokens.contrast, darkTokens.primary)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("guarantees >= 4.5:1 contrast across edge-case mid-grays, all 256 grayscales, and sampled RGB", () => {
    const edgeCases = [
      "#7A7A7A",
      "#777777",
      "#808080",
      "#747474",
      "#797979",
      "#FFFFFF",
      "#000000",
      "#638B80",
      "#467A6B",
      "#3B66B0",
      "#7658A6",
      "#25788F",
      "#3F7A54",
      "#A84E68",
      "#8C6B3F",
      "#4C525C",
    ];
    for (let i = 0; i < 256; i++) {
      const hex = i.toString(16).padStart(2, "0").toUpperCase();
      edgeCases.push(`#${hex}${hex}${hex}`);
    }
    const steps = [0, 51, 102, 153, 204, 255];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
          edgeCases.push(hex);
        }
      }
    }

    for (const hex of edgeCases) {
      for (const mode of ["light", "dark"] as const) {
        const tokens = deriveCustomAccentTokens(hex, mode);
        expect(tokens).not.toBeNull();
        if (tokens) {
          expect(contrastRatio(tokens.contrast, tokens.primary)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(tokens.contrast, tokens.hover)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
