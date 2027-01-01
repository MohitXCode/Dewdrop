import { test, expect } from "@playwright/test";

test("the scroll tour moves through four scenes and releases the page for editing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./?nowebgl");
  const grid = page.locator("#demo .demo-grid");
  for (const [i, mode] of ["tasks", "note", "focus", "tasks"].entries()) {
    await page.locator("#demo").evaluate((section, index) => {
      const rect = section.getBoundingClientRect();
      window.scrollTo({
        top: scrollY + rect.top - 80 + (rect.height - innerHeight + 80) * (0.1 + index * 0.25),
        behavior: "instant",
      });
    }, i);
    await expect(grid).toHaveAttribute("data-hour", String(i));
    await expect(grid.locator('[data-demo-mode="' + mode + '"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }
  await page.locator('button[data-hour="1"]').click();
  await page.locator("#demo-note-area").fill("Keep this");
  await expect(page.locator("#tour-control")).toHaveText("Resume tour");
  await page.locator("#features").scrollIntoViewIfNeeded();
  await expect(page.locator("#demo-note-area")).toHaveValue("Keep this");
  await expect(grid).toHaveAttribute("data-hour", "1");
});

test("playground preserves sticky notes and supports dragging, arranging and escape", async ({
  page,
}) => {
  await page.goto("./?nowebgl");
  const start = page.locator("#enter-desk");
  await start.click();
  const dialog = page.locator("#playground");
  await expect(dialog).toBeVisible();
  await dialog.locator(".desk-bar [data-pin]").click();
  await dialog.locator(".memo textarea").fill("Storyboard");
  const grip = dialog.locator(".memo-grip");
  const pos = await grip.boundingBox();
  if (!pos) throw new Error("Missing sticky note");
  await page.mouse.move(pos.x + 20, pos.y + 15);
  await page.mouse.down();
  await page.mouse.move(pos.x + 135, pos.y + 90, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await grip.boundingBox())?.x).toBeGreaterThan(pos.x + 90);
  await page.locator("#tidy").click();
  await dialog.locator(".desk-grip").press("ArrowLeft");
  await expect(dialog.locator(".demo-stage")).toHaveAttribute("data-x", "-20");
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await expect(page.locator(".cinema .memo textarea")).toHaveValue("Storyboard");
});

test("compact dock, sound opt-in and reduced motion work on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#demo");
  await expect(page.locator("#tour-control")).toBeHidden();
  await page.locator(".unfold").click();
  const ear = page.locator("#ear");
  await expect(ear).toHaveAttribute("aria-pressed", "false");
  await ear.click();
  await expect(ear).toHaveAttribute("aria-pressed", "true");
  await ear.click();
  await page.locator('#chapter-dock a[href="#themes"]').click();
  await expect(page.locator("#chapter-dock")).toBeHidden();
  await expect(page.locator("#themes-title")).toBeInViewport();
  await page.locator("#open-desk").click();
  await expect(page.locator("#playground .demo-widget")).toBeVisible();
  await page.locator("#leave").click();
  await expect(page.locator("#open-desk")).toBeFocused();
});

test("chapter controls move forward and back without losing the interactive panels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#features");
  const rail = page.locator(".reel-nav");
  for (const id of ["privacy", "workspace", "themes", "features"]) {
    const stop = rail.locator('a[href="#' + id + '"]');
    await stop.click();
    await expect(stop).toHaveAttribute("aria-current", "step");
    await expect(page.locator("#" + id)).toBeInViewport({ ratio: 0.9 });
  }
  await page.locator("#qc-try").click();
  await expect(page.locator("#qc-live-input")).toBeFocused();
  await page.locator("#closing a").click();
  await expect(page.locator("#main-heading")).toBeInViewport();
});

test("the water wordmark animates, pauses and respects reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 });
  await page.goto("./#closing");
  const pool = page.locator("#water-word");
  const play = page.locator("#water-play");
  const snapshot = () => pool.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await expect(pool).toBeInViewport();
  const initial = await snapshot();
  await expect.poll(async () => (await snapshot()) !== initial).toBe(true);
  await play.click();
  await expect(play).toHaveAccessibleName("Play water animation");
  const paused = await snapshot();
  await pool.click();
  expect((await snapshot()) === paused).toBe(true);
  await play.click();
  await pool.click();
  await expect.poll(async () => (await snapshot()) !== paused).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(play).toBeHidden();
  await expect(play).toHaveJSProperty("hidden", true);
  const still = await snapshot();
  await pool.click();
  expect((await snapshot()) === still).toBe(true);
});
