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
  expect(app["@type"]).toBe("Product");
  expect(app.offers).toMatchObject({ price: "0", priceCurrency: "USD", url: SITE.storeUrl });
  expect(app.aggregateRating).toBeUndefined();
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

test("the sitemap covers each canonical page and the guide links to the trailer", async ({
  page,
  request,
}) => {
  const index = await request.get("./sitemap-index.xml");
  expect(await (await request.get("./sitemap.xml")).text()).toBe(await index.text());
  expect(await index.text()).toContain(SITE.url + "sitemap-0.xml");
  const sitemap = await (await request.get("./sitemap-0.xml")).text();
  for (const path of ["", "privacy/", "trailer/", "installation/"]) {
    await page.goto("./" + path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", SITE.url + path);
    expect(sitemap).toContain("<loc>" + SITE.url + path + "</loc>");
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description?.length).toBeGreaterThan(100);
  }
  const guide = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
  expect(guide["@type"]).toBe("Article");
  expect(Date.parse(guide.datePublished)).toBeLessThanOrEqual(Date.parse(guide.dateModified));
  await expect(page.locator('main a[href="/Dewdrop/trailer/"]')).toHaveCount(1);
});
