import { test, expect } from "@playwright/test";

test("hero loads the full-resolution trailer only on demand and restores keyboard focus", async ({
  page,
}) => {
  const media: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/Dewdrop-15.mp4")) media.push(request.url());
  });
  await page.goto("./");
  expect(media).toHaveLength(0);
  const watch = page.getByRole("link", { name: "Watch trailer" });
  await watch.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const video = dialog.locator("video");
  await expect(video.locator("track[default]")).toHaveAttribute("srclang", "en-US");
  if (
    await video.evaluate(
      (el: HTMLVideoElement) => !!el.canPlayType('video/mp4; codecs="avc1.64002a, mp4a.40.2"'),
    )
  ) {
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
      .toBeGreaterThan(0);
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.textTracks[0]?.cues?.length))
      .toBe(7);
    expect(await video.evaluate((el: HTMLVideoElement) => el.duration)).toBeCloseTo(15, 1);
  }
  await page.keyboard.press("Escape");
  await expect(dialog.locator("video")).toHaveCount(0);
  await expect(watch).toBeFocused();
  await watch.click();
  await dialog.getByRole("button", { name: "Close trailer" }).click();
  await expect(dialog).toBeHidden();
});

test("standalone trailer and captions work without scripts", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto("./");
  await page.getByRole("link", { name: "Watch trailer" }).click();
  await expect(page).toHaveURL(/\/Dewdrop\/trailer\/$/);
  await expect(page.locator("video[controls]")).toBeVisible();
  const track = await page.locator("track").getAttribute("src");
  const response = await page.request.get(new URL(track ?? "", page.url()).href);
  expect(await response.text()).toContain("Too many tabs?");
  await page.close();
});

test("trailer chapters seek and the player fits narrow and landscape screens", async ({ page }) => {
  await page.goto("./");
  await page.locator("#watch-trailer").click();
  const dialog = page.getByRole("dialog");
  const video = dialog.locator("video");
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(dialog).toBeInViewport({ ratio: 0.99 });
    await expect(dialog.getByRole("button", { name: "Close trailer" })).toBeInViewport();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  if (
    await video.evaluate(
      (el: HTMLVideoElement) => !!el.canPlayType('video/mp4; codecs="avc1.64002a, mp4a.40.2"'),
    )
  ) {
    for (const [name, start] of [
      ["Focus", 6.01],
      ["Notes", 4.07],
      ["Intro", 0],
    ] as const) {
      const chapter = dialog.getByRole("button", { name, exact: true });
      await chapter.click();
      await expect(chapter).toHaveAttribute("aria-current", "true");
      const time = await video.evaluate((el: HTMLVideoElement) => el.currentTime);
      expect(time).toBeGreaterThanOrEqual(start - 0.05);
      expect(time).toBeLessThan(start + 1.4);
    }
  }
});

test("hero preview plays once without a click and gives way to the widgets", async ({ page }) => {
  await page.goto("./");
  const preview = page.locator("#hero-trailer video");
  if (
    !(await preview.evaluate(
      (v: HTMLVideoElement) => !!v.canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"'),
    ))
  ) {
    await expect(page.locator("#hero-poster")).toBeVisible();
    return;
  }
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  await expect(preview).toHaveJSProperty("muted", true);
  await expect
    .poll(() => preview.evaluate((v: HTMLVideoElement) => v.textTracks[0].mode))
    .toBe("showing");
  await expect(page.locator("#hero-poster")).toBeHidden();
  await preview.evaluate((v: HTMLVideoElement) => {
    v.currentTime = v.duration - 0.4;
  });
  await expect(preview).toBeHidden();
  await expect(page.locator("#hero-poster")).toBeVisible();
});
test("reduced motion skips the automatic preview", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await expect(page.locator("#hero-trailer video")).not.toHaveAttribute("src", /.+/);
  await expect(page.locator("#hero-poster")).toBeVisible();
});
