import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWPORT_WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920, 2560];
const BACKGROUND_NAMES = [
  "Morning Dew",
  "Forest Mist",
  "Midnight Sky",
  "Lavender Bloom",
  "Ocean Breeze",
  "Rose Quartz",
  "Warm Sand",
  "Arctic Frost",
  "Matcha",
  "Sunset Glow",
  "Graphite",
  "Cloud Glass",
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
  test("desktop navigation, theme toggle, hero environments, subpages, and 404 work cleanly", async ({
    page,
    request,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("./");

    await expect(page).toHaveTitle(/Dewdrop/);
    await expect(page.locator("header .local-nav a")).toHaveCount(5);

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

    // Verify primary Download CTA and v0.5.0 metadata on homepage
    const heroDownload = page.locator(".hero-actions a.btn-primary");
    await expect(heroDownload).toHaveText("Download for Windows");
    await expect(heroDownload).toHaveAttribute(
      "href",
      "https://github.com/MohitXCode/Dewdrop/releases/download/v0.5.0/Dewdrop_0.5.0_x64-setup.exe",
    );
    await expect(page.locator("#whats-new")).toContainText("A closer look.");
    await expect(page.locator(".hero-status")).toContainText("v0.5.0 · Free and open source");
    await expect(page.locator(".hero-status")).not.toContainText(/pre-release/i);

    // Download section links
    await expect(page.locator('#download a[href$="Dewdrop_0.5.0_x64-setup.exe"]')).toBeVisible();
    await expect(page.locator('#download a[href$="Dewdrop_0.5.0_x64_en-US.msi"]')).toBeVisible();
    await expect(page.locator('#download a[href$="checksums.txt"]')).toBeVisible();

    // Navigate to Installation and Privacy pages
    await page.locator('#download a[href$="installation/"]').click();
    await expect(page).toHaveURL(/\/Dewdrop\/installation\/$/);
    await expect(page.locator("h1")).toContainText("Getting Dewdrop on Windows");
    await expect(
      page.locator('.release-actions a[href$="Dewdrop_0.5.0_x64-setup.exe"]'),
    ).toBeVisible();

    await page.locator('footer a[href$="privacy/"]').click();
    await expect(page).toHaveURL(/\/Dewdrop\/privacy\/$/);
    await expect(page.locator("h1")).toContainText("Your tasks never leave your machine");

    const res404 = await page.goto("./404.html");
    expect(res404?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Nothing on this widget yet.");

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
  test("supports add, complete, edit, delete, list switch, theme switch, focus timer, and reset", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#demo");

    const input = page.locator("#demo-task-input");
    const addBtn = page.locator("#demo-composer button[type='submit']");
    const list = page.locator("#demo-task-list");
    const count = page.locator("#demo-remaining-count");

    await expect(count).toHaveText("4 left");
    await expect(list).toContainText("Finish portfolio redesign");

    // Reject empty & whitespace-only submissions
    await addBtn.click();
    await expect(list.locator("li")).toHaveCount(5);
    await input.fill("    ");
    await addBtn.click();
    await expect(list.locator("li")).toHaveCount(5);

    // Add task
    await input.fill("Book train tickets #travel");
    await addBtn.click();
    await expect(list.locator("li").first()).toContainText("Book train tickets");
    await expect(count).toHaveText("5 left");

    // Complete task
    await list.locator("li").first().locator(".dw-check").click();
    await expect(list.locator("li").first()).toHaveClass(/is-done/);
    await expect(count).toHaveText("4 left");

    // Edit task
    await list.locator("li").first().getByRole("button", { name: /^Edit/ }).click();
    const editInput = list.locator(".dw-edit-input");
    await editInput.fill("Book express train tickets");
    await editInput.press("Enter");
    await expect(list.locator("li").first()).toContainText("Book express train tickets");

    // Delete task
    await list
      .locator("li")
      .first()
      .getByRole("button", { name: /^Delete/ })
      .click();
    await expect(list.locator("li")).toHaveCount(5);

    // Switch lists
    await page.locator("#demo-list-select").selectOption("personal");
    await expect(list).toContainText("Pick up fresh coffee beans");
    await expect(count).toHaveText("1 left");

    // Switch demo themes
    await page.locator('[data-demo-theme="ocean"]').click();
    await expect(page.locator("#demo-widget")).toHaveAttribute("data-widget-theme", "ocean");

    // Focus tab
    await page.locator("#demo").getByRole("tab", { name: "Focus", exact: true }).click();
    await expect(page.locator("#demo-focus-clock")).toHaveText("25:00");
    await page.locator("#demo-focus-toggle").click();
    await expect(page.locator("#demo-focus-toggle")).toHaveText("Pause");
    await page.locator("#demo-focus-reset").click();
    await expect(page.locator("#demo-focus-clock")).toHaveText("25:00");
    await page.locator("#demo").getByRole("tab", { name: "Tasks", exact: true }).click();

    // Reset demo
    await page.locator("#demo-reset-btn").click();
    await expect(page.locator("#demo-list-select")).toHaveValue("inbox");
    await expect(list.locator("li")).toHaveCount(5);
    await expect(count).toHaveText("4 left");

    errors.assertClean();
  });
});

test.describe("12-Theme gallery & searchable FAQ", () => {
  test("switches all 12 curated backgrounds and Light/Dark modes", async ({ page }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#themes");

    const options = page.locator("[data-bg-id]");
    await expect(options).toHaveCount(12);

    const label = page.locator("#tp-theme-label");
    for (let i = 0; i < BACKGROUND_NAMES.length; i++) {
      const option = options.nth(i);
      await option.focus();
      await page.keyboard.press("Enter");
      await expect(option).toHaveAttribute("aria-selected", "true");
      await expect(label).toContainText(BACKGROUND_NAMES[i] ?? "");
    }

    await page.locator('[data-preview-mode="dark"]').click();
    await expect(label).toContainText("Dark");
    await page.locator('[data-preview-mode="light"]').click();
    await expect(label).toContainText("Light");

    errors.assertClean();
  });

  test("expands and searches all 14 FAQ items", async ({ page }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("./#faq");

    const items = page.locator("#faq details.faq-item");
    await expect(items).toHaveCount(14);

    await page.locator("#faq-search-input").fill("SmartScreen");
    await expect(items.filter({ hasText: "SmartScreen warning" })).toBeVisible();
    await page.locator("#faq-search-input").fill("");

    for (let i = 0; i < 14; i++) {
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

      await page.locator("#site-theme-toggle").click();
    }
  });

  test("highlights carousel, no-WebGL poster, reduced-motion, and 3D scrubbing work cleanly", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 900 });

    // 1. Reduced motion keeps poster visible without WebGL canvas
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    await expect(page.locator("#hero-poster")).toBeVisible();
    await expect(page.locator("#hero-poster")).not.toHaveClass(/is-enhanced/);

    // 2. ?nowebgl keeps poster visible
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("./?nowebgl=1");
    await expect(page.locator("#hero-poster")).toBeVisible();
    await expect(page.locator("#hero-poster")).not.toHaveClass(/is-enhanced/);

    // 3. Highlights carousel navigation
    await page.locator("#hc-next").click();
    await expect(page.locator('[data-hc-dot="1"]')).toHaveAttribute("aria-selected", "true");
    await page.locator("#highlights-viewport").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator('[data-hc-dot="2"]')).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator('[data-hc-dot="1"]')).toHaveAttribute("aria-selected", "true");

    // 4. Production bundle has no review/debug globals and Replay/Skip work cleanly
    await page.goto("./");
    await expect(page.locator("#hero-poster")).toHaveClass(/is-enhanced/, { timeout: 10000 });
    const hasDebugHook = await page.evaluate(() =>
      Boolean(
        (window as unknown as { d3Motion?: unknown; __hero3dTest?: unknown }).d3Motion ||
        (window as unknown as { __hero3dTest?: unknown }).__hero3dTest,
      ),
    );
    expect(hasDebugHook).toBe(false);

    if (
      await page.locator("#hero-trailer video").evaluate((el: HTMLVideoElement) => !!el.currentSrc)
    ) {
      await page.getByRole("button", { name: "Show widgets" }).click();
    }
    await page.locator("#hero-skip-btn").click();
    await expect(page.locator("#hero-replay-btn")).toBeVisible();
    await page.locator("#hero-replay-btn").click();
    await expect(page.locator("#hero-skip-btn")).toBeVisible();

    errors.assertClean();
  });

  test("settled 3D composition fits all 10 viewports, supports live resize, and switches cleanly on mobile", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    const matrix: [number, number][] = [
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

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("./?d3review=1");
    await expect(page.locator("#hero-poster")).toHaveClass(/is-enhanced/, { timeout: 15000 });

    for (const [w, h] of matrix) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(80);

      // Playback controls must not intersect the canvas
      const stageBox = await page.locator("#hero-stage").boundingBox();
      const ctrlBox = await page.locator("#hero-controls-bar").boundingBox();
      expect(stageBox).not.toBeNull();
      expect(ctrlBox).not.toBeNull();
      if (stageBox && ctrlBox) {
        expect(ctrlBox.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height - 1);
      }

      const ov = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
      }));
      expect(ov.sw, `overflow on live resize ${w}x${h}`).toBeLessThanOrEqual(ov.iw);
    }

    // Mobile switcher transitions cleanly between Tasks -> Focus -> Note
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-mobile-view="focus"]').click();
    await expect(page.locator('[data-mobile-view="focus"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.locator('[data-mobile-view="note"]').click();
    await expect(page.locator('[data-mobile-view="note"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.locator('[data-mobile-view="tasks"]').click();
    await expect(page.locator('[data-mobile-view="tasks"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );

    errors.assertClean();
  });
});

test("coded scenes animate in sync without screenshots or video files", async ({ page }) => {
  await page.goto("./?d3review=1");
  await expect(page.locator("main img,main video[src]")).toHaveCount(0);
  const seek = (t: number) =>
    page.evaluate(
      (t) =>
        (window as unknown as { d3Motion: { renderAt: (n: number) => void } }).d3Motion.renderAt(t),
      t,
    );
  const reel = page.locator("#highlights-viewport article:visible");
  await seek(0);
  await expect(reel.locator("[data-count]")).toHaveText("4");
  await seek(2.5);
  await expect(reel.locator("[data-count]")).toHaveText("3");
  await expect(reel.locator("[data-check]")).toHaveClass(/done/);
  await page.locator("#hc-next").click();
  await seek(5);
  await expect(reel.locator("[data-type]")).toHaveText("More white space.");
  await expect(reel.locator("[data-tick]")).toHaveText("☑");
  await page.locator("#hc-next").click();
  await seek(6.5);
  await expect(reel.locator("[data-time]")).toHaveText("18:06");
  await expect(reel.locator("[data-playing]")).toContainText("Resume");
  await page.locator("#hc-next").click();
  await seek(1);
  const sage = await reel.locator(".sample").evaluate((e) => getComputedStyle(e).backgroundColor);
  await seek(3);
  await expect(reel.locator(".sample")).not.toHaveCSS("background-color", sage);
});

test("focus preview uses a single clock and stays compact in both modes", async ({ page }) => {
  await page.goto("./");
  const section = page.locator(".focus-section");
  const clock = section.locator("#fs-ring-clock");
  for (const width of [1920, 861, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    const height = await section.evaluate((el) => el.clientHeight);
    expect(height).toBeLessThan(width > 860 ? 400 : 450);
    await expect(clock).toHaveText("18:45");
    await section.getByRole("button", { name: "Preview break" }).click();
    await expect(clock).toHaveText("05:00");
    await expect(section.locator("#fs-ring-label")).toHaveText("Short break");
    expect(await section.evaluate((el) => el.clientHeight)).toBe(height);
    await section.getByRole("button", { name: "Back to focus" }).click();
    await expect(clock).toHaveText("18:45");
  }
});

test("download preview rotates through live widgets and supports reduced motion", async ({
  page,
}) => {
  await page.goto("./?d3review=1#download");
  const stage = page.locator("[data-download]");
  await stage.scrollIntoViewIfNeeded();
  const seek = (t: number) =>
    page.evaluate(
      (t) =>
        (window as unknown as { d3Motion: { renderAt: (time: number) => void } }).d3Motion.renderAt(
          t,
        ),
      t,
    );
  const pose = () => stage.locator(".tasks").evaluate((el) => el.getAttribute("style"));
  await seek(0);
  const initial = await pose();
  await seek(2.4);
  await expect(stage.locator("[data-count]")).toHaveText("3");
  await expect(stage.locator("[data-cleared]")).toHaveText("2");
  await seek(9);
  await expect(stage.locator("[data-scene='1']")).toHaveAttribute("aria-pressed", "true");
  await expect(stage.locator("[data-type]")).toHaveText(/^More/);
  await seek(14);
  await expect(stage.locator("[data-time]")).toHaveText("18:10");
  await seek(18);
  expect(await pose()).toBe(initial);
  await seek(0.5);
  await expect(stage.locator("[data-count]")).toHaveText("4");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#download");
  await expect(stage.locator("canvas")).toHaveCount(0);
  await stage.getByRole("button", { name: "Notes", exact: true }).press("Enter");
  await expect(stage.locator("[data-scene='1']")).toHaveAttribute("aria-pressed", "true");
  await stage.getByRole("button", { name: "Play widget preview" }).click();
  await stage.getByRole("button", { name: "Pause widget preview" }).click();
  await expect(stage.getByRole("button", { name: "Play widget preview" })).toBeFocused();
});

test("landscape controls, local photo preview and reduced motion", async ({ page }) => {
  await page.goto("./#themes");
  const scene = page.locator("#themes .scene");
  await page.locator("#motion").click();
  await expect(scene).toHaveClass(/still/);
  await page.locator("#previous").click();
  await expect(page.locator("#palette-name")).toHaveText("Cloud Glass");
  await page.locator("#next").click();
  const selected = page.locator("#themes [aria-selected=true]");
  await selected.focus();
  await page.keyboard.press("ArrowRight");
  await expect(selected).toHaveAccessibleName("Forest Mist");
  await expect(selected).toBeFocused();
  await page.locator('[data-preview-mode="dark"]').click();
  await expect(scene).toHaveClass(/night/);
  await expect(page.locator("#palette-name")).toHaveCSS("color", "rgb(255, 255, 255)");
  const photo = page.locator("#photo");
  await photo.setInputFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("bad"),
  });
  await expect(page.locator("#photo-status")).toContainText("valid PNG");
  await photo.setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: await selected.screenshot(),
  });
  await expect(page.locator("#tp-theme-label")).toContainText("Photo");
  await page.locator("#dim").fill("60");
  await expect(page.locator("#tp-widget")).toHaveCSS("--dim", "0.6");
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.locator("#tp-theme-label")).toHaveText("Forest Mist · Gradient · Dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#motion")).toBeHidden();
  await expect(scene.locator(".boat")).toHaveCSS("animation-name", "none");
});

test("theme tour yields to manual selection and widget dragging", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./#themes");
  const scene = page.locator("#themes .scene");
  await expect(scene).toHaveAttribute("data-weather", "forest-mist", { timeout: 10500 });
  await page.locator('[data-bg-id="midnight-sky"]').click();
  await expect(scene.locator(".meteor")).toHaveCSS("display", "block");
  await page.locator('[data-bg-id="arctic-frost"]').click();
  await expect(scene.locator(".snow")).toBeVisible();
  const handle = page.locator("#grip");
  await page.waitForTimeout(950);
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x - 56, box.y + 28, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await handle.boundingBox())!.x).toBeLessThan(box.x - 80);
  await handle.press("Enter");
  await expect.poll(async () => (await handle.boundingBox())!.x).toBeGreaterThan(box.x - 10);
  await page.waitForTimeout(6100);
  await expect(scene).toHaveAttribute("data-weather", "arctic-frost");
});

test("focus countdown plays and pauses, and each data topic has its own illustration", async ({
  page,
}) => {
  await page.goto("./#ch-focus-title");
  const play = page.locator("#play-focus");
  await play.click();
  await expect(page.locator("#fs-ring-clock")).toHaveText("18:44");
  await play.click();
  await expect(play).toHaveAccessibleName("Start preview timer");
  const panel = page.locator(".features-pair .privacy");
  const mark = panel.locator(".symbol > span");
  await expect(mark).toBeVisible();
  for (const [i, word] of ["analytics", "Markdown", "MIT"].entries()) {
    await panel
      .locator(".options button")
      .nth(i + 1)
      .click();
    await expect(mark).toBeHidden();
    await expect(panel.locator(".symbol > svg > path").nth(i)).toBeVisible();
    await expect(panel.locator("p:visible")).toContainText(word);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  const rows = await panel
    .locator(".options button")
    .evaluateAll((buttons) => new Set(buttons.map((b) => (b as HTMLElement).offsetTop)).size);
  expect(rows).toBe(1);
});

test("privacy tour loops in order, pauses and respects reduced motion", async ({ page }) => {
  await page.goto("./#ch-privacy-title");
  const panel = page.locator(".features-pair .privacy");
  await expect(panel).toHaveClass(/in-view/);
  const active = panel.locator('.options [aria-pressed="true"]');
  for (const topic of ["Offline", "Backups", "Code", "Storage"]) {
    await active.locator(".progress").evaluate((el) => el.getAnimations()[0]!.finish());
    await expect(active).toHaveText(topic);
  }
  await page.getByRole("button", { name: "Pause privacy tour" }).click();
  await panel.getByRole("button", { name: "Code" }).click();
  const running = () => active.locator(".progress").evaluate((el) => el.getAnimations().length);
  expect(await running()).toBe(0);
  await page.getByRole("button", { name: "Resume privacy tour" }).click();
  expect(await running()).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#privacy-play")).toBeHidden();
  expect(await running()).toBe(0);
});

test("workspace tours tasks, notes and checklists, with manual and reduced motion controls", async ({
  page,
}) => {
  await page.goto("./#workspace");
  const panel = page.locator("#workspace");
  await panel.scrollIntoViewIfNeeded();
  await expect(panel.locator("[data-count]")).toHaveText("3");
  await expect(panel).toHaveAttribute("data-scene", "1", { timeout: 7500 });
  await expect(panel.locator("[data-type]")).toHaveText("More white space.");
  await expect(panel).toHaveAttribute("data-scene", "2");
  await expect(panel.locator("[data-tick]")).toHaveText("☑");
  await expect(panel).toHaveAttribute("data-scene", "0");
  await panel.getByRole("button", { name: "Pause workspace tour" }).click();
  await expect(panel).not.toHaveClass(/running/);
  await panel.getByRole("button", { name: "Notes" }).click();
  await expect(panel.locator(".pane[data-slot='0'] .note")).toBeVisible();
  await panel.getByRole("button", { name: "Stack windows" }).click();
  await expect(panel).toHaveClass(/stacked/);
  await panel.getByRole("button", { name: "Separate windows" }).click();
  await expect(panel).not.toHaveClass(/stacked/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(panel.locator("#ws-pause")).toBeHidden();
  await panel.getByRole("button", { name: "Lists" }).click();
  await expect(panel.locator("[data-tick]")).toHaveText("☑");
});

test("Quick Capture types, parses and previews without overwriting manual input", async ({
  page,
}) => {
  await page.goto("./#features");
  const stage = page.locator("#features");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage.locator("kbd")).toHaveText(["Ctrl", "Shift", "A"]);
  await expect(stage.locator(".receipt strong")).toHaveText("Send invoice", { timeout: 10000 });
  await page.locator("#qc-try").click();
  const input = page.locator("#qc-live-input");
  await expect(input).toBeFocused();
  await input.fill("Buy paper tomorrow 1pm #studio !med");
  await expect(stage).not.toHaveClass(/running/);
  await expect(stage.locator("#qc-chips span")).toHaveText(["Tomorrow · 1pm", "#studio", "Medium"]);
  await input.press("Enter");
  await expect(stage.locator(".receipt strong")).toHaveText("Buy paper");
  await page.locator("#qc-save").click();
  await expect(input).toHaveValue("Buy paper tomorrow 1pm #studio !med");
  await page.locator("#qc-try").click();
  await page.locator("#qc-play").click();
  await expect(stage).not.toHaveClass(/running/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#qc-play")).toBeHidden();
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(input).toHaveValue("Send invoice tomorrow 9am #work !high");
  expect(await input.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
});
test("demo preserves notes and a running session across all eight palettes", async ({ page }) => {
  await page.goto("./#demo");
  await page.locator('[data-demo-mode="tasks"]').focus();
  await page.keyboard.press("ArrowRight");
  const note = page.locator("#demo-note-area");
  await note.fill("Collect the print samples");
  await page.locator('[data-demo-mode="focus"]').click();
  await page.locator("#demo-focus-toggle").click();
  const colors = new Set<string>();
  const swatches = page.locator("[data-demo-theme]");
  await expect(swatches).toHaveCount(8);
  for (const swatch of await swatches.all()) {
    await swatch.click();
    await expect(swatch).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#theme-name")).toHaveText((await swatch.getAttribute("title"))!);
    colors.add(
      await page
        .locator("#demo [data-widget-theme]")
        .evaluate((el) => getComputedStyle(el).getPropertyValue("--dw-accent")),
    );
  }
  expect(colors.size).toBe(8);
  await page.locator('[data-demo-mode="note"]').click();
  await expect(note).toHaveValue("Collect the print samples");
  await page.locator('[data-demo-mode="focus"]').click();
  await expect(page.locator("#demo-focus-clock")).toHaveText(/^24:/);
});
