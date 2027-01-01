import { expect, test } from "@playwright/test";
import { SITE } from "../src/data/site";

test.use({ javaScriptEnabled: false });
test("crawlers can identify Dewdrop and reach its public resources without JavaScript", async ({
  page,
  request,
}) => {
  await page.goto("./");
  const app = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? "",
  );
  expect(app["@type"]).toBe("SoftwareApplication");
  expect(app.url).toBe(SITE.url);
  expect(app.sameAs).toEqual([SITE.storeUrl, SITE.repoUrl]);
  await expect(page.locator('link[rel="sitemap"]')).toHaveAttribute(
    "href",
    SITE.url + "sitemap-index.xml",
  );
  const guide = await request.get("./llms.txt");
  expect(guide.ok()).toBeTruthy();
  expect(await guide.text()).toContain(SITE.storeUrl);
  const verification = await request.get("./google57d7f4a231bb8c85.html");
  expect(await verification.text()).toBe("google-site-verification: google57d7f4a231bb8c85.html");
});
