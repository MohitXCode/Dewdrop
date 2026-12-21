import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWPORT_WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920];
const THEME_NAMES = [
  "Dewdrop",
  "Midnight",
  "Lavender",
  "Ocean",
  "Forest",
  "Rose",
  "Sand",
  "Graphite",
];

function attachErrorListeners(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("404")) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertClean() {
      expect(consoleErrors, "No console.error allowed").toEqual([]);
      expect(pageErrors, "No uncaught pageerror allowed").toEqual([]);
      expect(failedRequests, "No HTTP >= 400 responses allowed").toEqual([]);
    },
  };
}

test.describe("Navigation, pages, and internal links", () => {
  test("desktop navigation, theme toggle, subpages, and 404 work cleanly", async ({
    page,
    request,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("./");

    await expect(page).toHaveTitle(/Dewdrop/);
    await expect(page.locator("header .desktop-nav a")).toHaveCount(5);

    // Verify all internal links and local assets resolve with HTTP 200
    const internalUrls = await page.evaluate(() => {
      const urls = new Set<string>();
      document.querySelectorAll("a[href], img[src]").forEach((el) => {
        const raw = el.getAttribute("href") ?? el.getAttribute("src");
        if (!raw || raw.startsWith("#") || raw.startsWith("http")) return;
        urls.add(new URL(raw, window.location.href).toString());
      });
      return [...urls];
    });
    for (const url of internalUrls) {
      const res = await request.get(url);
      expect(res.status(), `Asset/link ${url} should return 200`).toBe(200);
    }

    // Verify non-download GitHub links have safe external attributes
    const ghLinks = page.locator(
      'a[href*="github.com/MohitXCode/Dewdrop"]:not([href*="/releases/download/"])',
    );
    const ghCount = await ghLinks.count();
    expect(ghCount).toBeGreaterThan(3);
    for (let i = 0; i < ghCount; i++) {
      await expect(ghLinks.nth(i)).toHaveAttribute("target", "_blank");
      await expect(ghLinks.nth(i)).toHaveAttribute("rel", /noopener/);
    }

    // Theme toggle persists across reload
    const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.locator("#site-theme-toggle").click();
    const toggledTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(toggledTheme).not.toBe(initialTheme);
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(toggledTheme);

    // Verify primary Download CTA on homepage
    const heroDownload = page.locator(".hero-actions a.btn-primary");
    await expect(heroDownload).toHaveText("Download for Windows");
    await expect(heroDownload).toHaveAttribute(
      "href",
      "https://github.com/MohitXCode/Dewdrop/releases/download/v0.3.0/Dewdrop_0.3.0_x64-setup.exe",
    );
    await expect(page.locator(".hero-meta")).toContainText("v0.3.0 Beta");
    await expect(page.locator(".hero-meta")).toContainText("2.23 MiB");

    // Verify favicon & Apple touch icon resolve
    for (const iconHref of [
      await page.locator('link[rel="icon"][type="image/png"]').getAttribute("href"),
      await page.locator('link[rel="apple-touch-icon"]').getAttribute("href"),
    ]) {
      expect(iconHref).toBeTruthy();
      const iconRes = await request.get(new URL(iconHref ?? "", page.url()).toString());
      expect(iconRes.status()).toBe(200);
    }

    // Navigate to Installation and Privacy pages
    await page.locator('header .desktop-nav a[href$="installation/"]').click();
    await expect(page).toHaveURL(/\/Dewdrop\/installation\/$/);
    await expect(page.locator("h1")).toContainText("Getting Dewdrop on Windows");
    await expect(page.locator("h2", { hasText: "Download Dewdrop v0.3.0 Beta" })).toBeVisible();
    await expect(
      page.locator('.release-actions a[href$="Dewdrop_0.3.0_x64-setup.exe"]'),
    ).toBeVisible();
    await expect(page.locator('a[href$="Dewdrop_0.3.0_x64_en-US.msi"]')).toBeVisible();
    await expect(page.locator('a[href$="checksums.txt"]')).toBeVisible();

    await page.locator('footer a[href$="privacy/"]').click();
    await expect(page).toHaveURL(/\/Dewdrop\/privacy\/$/);
    await expect(page.locator("h1")).toContainText("Your tasks never leave your machine");

    // 404 page
    const res404 = await page.goto("./404.html");
    expect(res404?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Page not found");

    errors.assertClean();
  });

  test("mobile hamburger menu opens, navigates, and closes with Escape", async ({ page }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("./");

    const menuBtn = page.locator("#mobile-menu-toggle");
    const mobileNav = page.locator("#mobile-nav");
    await expect(menuBtn).toBeVisible();
    await expect(mobileNav).toBeHidden();

    await menuBtn.click();
    await expect(mobileNav).toBeVisible();
    await expect(menuBtn).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Escape");
    await expect(mobileNav).toBeHidden();
    await expect(menuBtn).toHaveAttribute("aria-expanded", "false");

    await menuBtn.click();
    await mobileNav.locator('a[href$="#faq"]').click();
    await expect(mobileNav).toBeHidden();

    errors.assertClean();
  });
});

test.describe("Interactive demo", () => {
  test("supports add, complete, delete, undo, list switch, theme switch, reset, edge cases", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#demo");

    const input = page.locator("#demo-task-input");
    const addBtn = page.locator("#demo-composer button[type='submit']");
    const list = page.locator("#demo-task-list");
    const count = page.locator("#demo-remaining-count");

    // Initial state: 3 left
    await expect(count).toHaveText("3 left");

    // Reject empty & whitespace-only submissions
    await addBtn.click();
    await expect(list.locator("li")).toHaveCount(4);
    await input.fill("    ");
    await addBtn.click();
    await expect(list.locator("li")).toHaveCount(4);

    // Add normal, Unicode + emoji, and max-length (120 char) tasks
    const unicodeTask = "Café ☕ — 日本語テスト 🚀";
    await input.fill(unicodeTask);
    await addBtn.click();
    await expect(list.locator("li").first()).toContainText(unicodeTask);
    await expect(count).toHaveText("4 left");

    const longTask = "A".repeat(120);
    await input.fill(longTask);
    await addBtn.click();
    await expect(list.locator("li").first()).toContainText(longTask);
    await expect(count).toHaveText("5 left");

    // Complete task
    await list.locator("li").first().locator(".dw-check").click();
    await expect(list.locator("li").first()).toHaveClass(/is-done/);
    await expect(count).toHaveText("4 left");

    // Delete task and undo deletion
    await list.locator("li").first().locator(".dw-del").click();
    const undoBanner = page.locator("#demo-undo-banner");
    await expect(undoBanner).toBeVisible();
    await page.locator("#demo-undo-btn").click();
    await expect(undoBanner).toBeHidden();
    await expect(list.locator("li").first()).toContainText(longTask);

    // Switch lists
    await page.locator("#demo-list-select").selectOption("personal");
    await expect(list).toContainText("Water balcony plants");
    await expect(count).toHaveText("2 left");

    // Switch demo themes
    await page.locator('[data-demo-theme="ocean"]').click();
    await expect(page.locator('[data-demo-theme="ocean"]')).toHaveAttribute("aria-pressed", "true");

    // Reset demo
    await page.locator("#demo-reset-btn").click();
    await expect(page.locator("#demo-list-select")).toHaveValue("today");
    await expect(list.locator("li")).toHaveCount(4);
    await expect(count).toHaveText("3 left");

    // Verify Focus, Time, and Insights preview tabs
    await page.getByRole("tab", { name: "Focus" }).click();
    await expect(page.locator("#dw-focus-clock")).toHaveText("25:00");
    await page.locator('[data-focus-kind="break"]').click();
    await expect(page.locator("#dw-focus-clock")).toHaveText("05:00");
    await page.getByRole("tab", { name: "Time" }).click();
    await expect(page.locator("#dw-sw-clock")).toHaveText("00:00:00");
    await page.locator("#dw-manual-mins").fill("10");
    await page.getByRole("button", { name: "Log manual" }).click();
    await expect(page.locator("#dw-est-summary")).toHaveText("35m / 60m");
    await page.getByRole("tab", { name: "Insights" }).click();
    await expect(page.locator("#dw-kpi-time")).toHaveText("11h 40m");
    await page.locator("#dw-ins-range").selectOption("month");
    await expect(page.locator("#dw-kpi-time")).toHaveText("44h 20m");
    await page.getByRole("tab", { name: "Tasks" }).click();
    await expect(list).toBeVisible();

    errors.assertClean();
  });
});

test.describe("Theme showcase & FAQ", () => {
  test("switches all 8 themes and Light/Dark modes without reload", async ({ page }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#themes");

    const label = page.locator("#tp-theme-label");
    for (const name of THEME_NAMES) {
      const id = name.toLowerCase();
      const option = page.locator(`[data-theme-id="${id}"]`);
      await option.focus();
      await page.keyboard.press("Enter");
      await expect(option).toHaveAttribute("aria-selected", "true");
      await expect(label).toContainText(name);
    }

    await page.locator('[data-preview-mode="dark"]').click();
    await expect(page.locator('[data-preview-mode="dark"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(label).toContainText("Dark");

    await page.locator('[data-preview-mode="light"]').click();
    await expect(label).toContainText("Light");

    errors.assertClean();
  });

  test("expands and collapses all 13 FAQ items via click and keyboard", async ({ page }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#faq");

    const items = page.locator("#faq details.faq-item");
    await expect(items).toHaveCount(13);

    for (let i = 0; i < 13; i++) {
      const summary = items.nth(i).locator("summary");
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(items.nth(i)).toHaveAttribute("open", "");
      await summary.click();
      await expect(items.nth(i)).not.toHaveAttribute("open", "");
    }

    errors.assertClean();
  });
});

test.describe("Responsive viewports & accessibility", () => {
  for (const width of VIEWPORT_WIDTHS) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      const height = width < 768 ? 844 : 900;
      await page.setViewportSize({ width, height });
      await page.goto("./");

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `scrollWidth (${overflow.scrollWidth}) must be <= innerWidth (${overflow.innerWidth}) at ${width}px`,
      ).toBeLessThanOrEqual(overflow.innerWidth);

      const qaDir = process.env.CAPTURE_QA_DIR;
      if (qaDir && (width === 375 || width === 390)) {
        await page.screenshot({ path: `${qaDir}/mobile-${width}.png` });
      }
    });
  }

  test("passes axe-core accessibility audit in Light and Dark modes and subpages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });

    for (const path of ["./", "./installation/", "./privacy/"]) {
      await page.goto(path);
      const lightResults = await new AxeBuilder({ page }).analyze();
      expect(lightResults.violations, `Axe violations (light) on ${path}`).toEqual([]);

      await page.locator("#site-theme-toggle").click();
      await page.waitForTimeout(300);
      const darkResults = await new AxeBuilder({ page }).analyze();
      expect(darkResults.violations, `Axe violations (dark) on ${path}`).toEqual([]);

      // Toggle back to light for next page consistency
      await page.locator("#site-theme-toggle").click();
    }
  });
});
