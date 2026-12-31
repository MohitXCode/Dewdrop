import { expect, test } from "@playwright/test";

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

test("live widgets and sculpture stay inside the hero through resize and playback", async ({
  page,
}) => {
  await page.goto("./?d3review=1");
  for (const [width, height] of VIEWPORT_MATRIX) {
    await page.setViewportSize({ width, height });
    const mobile = width <= 900;
    for (const kind of mobile ? ["tasks", "note", "focus"] : ["tasks"]) {
      if (mobile) await page.locator('[data-mobile-view="' + kind + '"]').click();
      for (const t of [0, 2, 5, 7]) {
        const boxes = await page.evaluate((t) => {
          (window as unknown as { d3Motion: { renderAt: (n: number) => void } }).d3Motion.renderAt(
            t,
          );
          const hero = document.querySelector(".hero")?.getBoundingClientRect();
          if (!hero) throw new Error("Missing hero");
          return Array.from(document.querySelectorAll("#hero-poster .model, #sculpture"))
            .filter((el) => getComputedStyle(el).opacity !== "0")
            .map((el) => {
              const box = (el.querySelector(".window") ?? el).getBoundingClientRect();
              return {
                name: el.className || el.id,
                left: box.left,
                right: box.right,
                top: box.top - hero.top,
                bottom: hero.bottom - box.bottom,
                center: (box.left + box.right) / 2 / hero.width,
              };
            });
        }, t);
        expect(boxes).toHaveLength(mobile ? 2 : 4);
        for (const box of boxes) {
          expect(
            Math.min(box.left, width - box.right, box.top, box.bottom),
            box.name + " at " + width,
          ).toBeGreaterThanOrEqual(0);
          if (mobile && box.name !== "sculpture")
            expect(Math.abs(box.center - 0.5)).toBeLessThan(0.08);
        }
      }
    }
  }
});
