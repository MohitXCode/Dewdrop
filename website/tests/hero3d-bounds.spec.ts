import { expect, test } from "@playwright/test";

type ProjectedBox = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
} | null;

type BoundsSnapshot = {
  tier: "mobile" | "tablet" | "desktop";
  width: number;
  height: number;
  settled: boolean;
  droplet: ProjectedBox;
  main: ProjectedBox;
  focus: ProjectedBox;
  note: ProjectedBox;
};

const VIEWPORT_MATRIX: [number, number][] = [
  [1440, 900],
  [2560, 1440],
  [1920, 1080],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [430, 932],
  [390, 844],
  [360, 800],
  [320, 640],
  [844, 390],
];

function assertInsideCanvas(box: ProjectedBox, label: string, vp: string) {
  expect(box, `${label} must be visible on ${vp}`).not.toBeNull();
  if (!box) return;
  expect(box.minX, `${label}.minX on ${vp}`).toBeGreaterThanOrEqual(-0.01);
  expect(box.maxX, `${label}.maxX on ${vp}`).toBeLessThanOrEqual(1.01);
  expect(box.minY, `${label}.minY on ${vp}`).toBeGreaterThanOrEqual(-0.01);
  expect(box.maxY, `${label}.maxY on ${vp}`).toBeLessThanOrEqual(1.01);
}

test.describe("3D projected-bounds regression (test-only instrumentation)", () => {
  test.skip(
    process.env.HERO3D_BOUNDS_TEST !== "1",
    "Runs only with HERO3D_BOUNDS_TEST=1 against test-instrumented server",
  );

  test("settled 3D logo, widgets, resize composition, and mobile switcher stay within bounds", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("./");
    await expect(page.locator("#hero-poster")).toHaveClass(/is-enhanced/, { timeout: 15000 });

    await page.evaluate(() => {
      const api = (window as unknown as { __hero3dTest?: { skip: () => void } }).__hero3dTest;
      if (!api) throw new Error("__hero3dTest missing in test-instrumented build");
      api.skip();
    });

    for (const [w, h] of VIEWPORT_MATRIX) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(80);
      const vp = `${w}x${h}`;

      const bounds = await page.evaluate(() => {
        const api = (
          window as unknown as { __hero3dTest: { getProjectedBounds: () => BoundsSnapshot } }
        ).__hero3dTest;
        return api.getProjectedBounds();
      });

      assertInsideCanvas(bounds.main, "main", vp);
      assertInsideCanvas(bounds.droplet, "droplet", vp);

      // Final Dewdrop logo settles in the top-left Inbox header emblem slot of mainCard
      if (bounds.main && bounds.droplet) {
        const mainW = bounds.main.maxX - bounds.main.minX;
        const mainH = bounds.main.maxY - bounds.main.minY;
        expect(bounds.droplet.cx, `droplet.cx in main header on ${vp}`).toBeGreaterThan(
          bounds.main.minX,
        );
        expect(bounds.droplet.cx, `droplet.cx in left quarter on ${vp}`).toBeLessThan(
          bounds.main.minX + mainW * 0.25,
        );
        expect(bounds.droplet.cy, `droplet.cy in main header on ${vp}`).toBeGreaterThan(
          bounds.main.minY,
        );
        expect(bounds.droplet.cy, `droplet.cy in top quarter on ${vp}`).toBeLessThan(
          bounds.main.minY + mainH * 0.25,
        );
      }

      if (bounds.tier !== "mobile") {
        assertInsideCanvas(bounds.focus, "focus", vp);
        assertInsideCanvas(bounds.note, "note", vp);
        if (bounds.focus && bounds.main && bounds.note) {
          expect(bounds.focus.cx, `focus left of main on ${vp}`).toBeLessThan(bounds.main.cx);
          expect(bounds.note.cx, `note right of main on ${vp}`).toBeGreaterThan(bounds.main.cx);
        }
      }
    }

    // Mobile widget selection: Tasks -> Focus -> Note
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(80);

    for (const view of ["tasks", "focus", "note"] as const) {
      await page.evaluate((v) => {
        const api = (
          window as unknown as {
            __hero3dTest: { setMobileView: (m: "tasks" | "focus" | "note") => void };
          }
        ).__hero3dTest;
        api.setMobileView(v);
      }, view);

      const b = await page.evaluate(() => {
        const api = (
          window as unknown as { __hero3dTest: { getProjectedBounds: () => BoundsSnapshot } }
        ).__hero3dTest;
        return api.getProjectedBounds();
      });

      const activeBox = view === "tasks" ? b.main : view === "focus" ? b.focus : b.note;
      assertInsideCanvas(activeBox, `mobile-${view}`, "390x844");
      if (activeBox) {
        expect(activeBox.cx, `mobile-${view} centered`).toBeGreaterThan(0.35);
        expect(activeBox.cx, `mobile-${view} centered`).toBeLessThan(0.65);
      }
      if (view === "tasks") {
        assertInsideCanvas(b.droplet, "mobile-tasks-droplet", "390x844");
      } else {
        expect(b.droplet, `droplet hidden on mobile-${view}`).toBeNull();
      }
    }
  });
});
