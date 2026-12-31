import { test, expect } from "@playwright/test";

test("hero loads the trailer only on demand and restores keyboard focus", async ({ page }) => {
  const media: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/trailer-media/")) media.push(request.url());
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
  await expect(page.locator("video")).toHaveCount(0);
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
