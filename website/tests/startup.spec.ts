import { expect, test } from "@playwright/test";

test("unsupported WebGL keeps the original mark without downloading the renderer", async ({
  page,
}) => {
  const bundles: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/hero3d.")) bundles.push(request.url());
  });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
        if (kind === "webgl2") {
          this.ownerDocument.documentElement.dataset.webglAttempt = "true";
          return null;
        }
        return Reflect.apply(getContext, this, [kind, ...options]);
      },
    });
  });
  await page.goto("./?d3review=1");
  await expect(page.locator("html")).toHaveAttribute("data-webgl-attempt", "true");
  await expect(page.locator("#sculpture span")).toBeVisible();
  expect(bundles).toEqual([]);
});

test("the landscape prepares on approach and keeps its ripple animation", async ({ page }) => {
  await page.goto("./?nowebgl");
  const vista = page.locator("#themes .vista");
  const ripple = vista.locator(".ripples path").first();
  await expect(ripple).toHaveCSS("animation-name", "none");
  await page.locator("#themes").scrollIntoViewIfNeeded();
  await expect(vista).toHaveClass(/prepared/);
  await expect(ripple).not.toHaveCSS("animation-name", "none");
});
