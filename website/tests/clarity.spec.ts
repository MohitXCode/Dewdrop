import { test, expect, type Page } from "@playwright/test";
import { SITE } from "../src/data/site";

const tracker = "https://www.clarity.ms/tag/102qls7470h";

async function preview(page: Page, baseURL: string | undefined) {
  if (!baseURL) throw new Error("Missing preview URL");
  const requests: string[] = [];
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(SITE.url)) {
      const local = new URL(url.slice(SITE.url.length), baseURL);
      const response = await page.request.get(local.href);
      return route.fulfill({ response });
    }
    requests.push(url);
    if (url === tracker) return route.fulfill({ contentType: "application/javascript", body: "" });
    return route.abort();
  });
  await page.goto(SITE.url);
  await expect(page.locator("#analytics-choice")).toBeVisible();
  return requests;
}

test("analytics stays off until allowed and sends only named download events", async ({
  page,
  baseURL,
}) => {
  const requests = await preview(page, baseURL);
  expect(requests).toEqual([]);
  await page.locator("#analytics-no").click();
  await page.reload();
  await expect(page.locator("#analytics-settings")).toBeVisible();
  await expect(page.locator("#analytics-choice")).toBeHidden();
  expect(requests).toEqual([]);
  await page.locator("#analytics-settings").click();
  await page.locator("#analytics-yes").click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests).toEqual([tracker]);
  await page.goto(SITE.url + "installation/");
  await expect.poll(() => requests.length).toBe(2);
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault()));
  for (const href of [SITE.storeUrl, SITE.releaseExeUrl, SITE.releaseMsiUrl, SITE.repoUrl]) {
    await page.locator(`a[href="${href}"]`).first().dispatchEvent("click");
  }
  expect(await page.evaluate(() => window.clarity?.q)).toEqual([
    ["consentv2", { ad_Storage: "denied", analytics_Storage: "granted" }],
    ["event", "store_click"],
    ["event", "download_exe"],
    ["event", "download_msi"],
  ]);
  await page.locator("#analytics-settings").click();
  await Promise.all([page.waitForEvent("load"), page.locator("#analytics-no").click()]);
  await expect(page.locator("#analytics-settings")).toBeVisible();
  expect(requests).toEqual([tracker, tracker]);
  expect(await page.evaluate(() => typeof window.clarity)).toBe("undefined");
});

test("editable areas are masked and local previews stay untracked", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#analytics-choice")).toBeHidden();
  await expect(page.locator("#analytics-settings")).toBeHidden();
  await expect(page.locator('script[src*="clarity.ms"]')).toHaveCount(0);
  for (const id of ["demo", "features", "themes", "faq"]) {
    await expect(page.locator("#" + id)).toHaveAttribute("data-clarity-mask", "true");
  }
  await expect(page.locator(".dw-check").first()).toHaveAccessibleName(/Complete .+/);
});
