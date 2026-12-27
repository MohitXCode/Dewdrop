/* global console, document, fetch, getComputedStyle, process, setTimeout, window */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const playwrightPath = require.resolve("@playwright/test", {
  paths: [path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../website")],
});
const { chromium } = require(playwrightPath);

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function intersects(a, b) {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const viteBin = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");
  const server = spawn(
    process.execPath,
    [viteBin, "preview", "--host", "127.0.0.1", "--port", String(PORT)],
    {
      cwd: rootDir,
      stdio: "ignore",
    },
  );

  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true, channel: "msedge" });
    const page = await browser.newPage({ viewport: { width: 280, height: 340 } });

    // 1. Main widget at 280, 300, 305, 320, 360 (F-01): single-row header, Inbox not truncated, single Settings route
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector("header h1");
    for (const w of [280, 300, 305, 320, 360]) {
      await page.setViewportSize({ width: w, height: 340 });
      await page.waitForTimeout(80);
      const m = await page.evaluate(() => {
        const header = document.querySelector("header");
        const h1 = header.querySelector("h1");
        const hr = header.getBoundingClientRect();
        const standaloneWrapper = header.querySelector(
          'button[aria-label="Settings"]',
        )?.parentElement;
        const standaloneDisplay = standaloneWrapper
          ? getComputedStyle(standaloneWrapper).display
          : "none";
        return {
          headerHeight: hr.height,
          h1Text: h1.textContent?.trim(),
          h1Truncated: h1.scrollWidth > h1.clientWidth + 1,
          docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
          standaloneDisplay,
        };
      });
      assert.ok(m.headerHeight <= 52, `Header wrapped at ${w}px: ${m.headerHeight}px`);
      assert.equal(m.docOverflowX, false, `${w}px widget has horizontal overflow`);
      assert.equal(m.h1Truncated, false, `Short title '${m.h1Text}' truncated at ${w}px`);
      if (w < 305) {
        assert.equal(m.standaloneDisplay, "none", `Standalone Settings visible at ${w}px`);
      } else {
        assert.notEqual(m.standaloneDisplay, "none", `Standalone Settings hidden at ${w}px`);
      }
    }
    await page.setViewportSize({ width: 280, height: 340 });
    await page.getByRole("button", { name: "More actions" }).click();
    assert.equal(
      await page.getByRole("menuitem", { name: "Quick Settings", exact: true }).isVisible(),
      true,
    );
    assert.equal(
      await page.getByRole("menuitem", { name: "Settings", exact: true }).isVisible(),
      true,
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 320, height: 340 });
    await page.getByRole("button", { name: "More actions" }).click();
    assert.equal(
      await page.getByRole("menuitem", { name: "Quick Settings", exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("menuitem", { name: "Settings", exact: true }).isVisible(),
      true,
    );
    await page.keyboard.press("Escape");

    // 2. TaskItem hover stability, no repetitive title tooltip, & non-overlap at 320x420 (F-02)
    await page.setViewportSize({ width: 320, height: 420 });
    const composer = page.getByPlaceholder("Add a task...");
    await composer.fill("Review Q4 product design proposal and accessibility audit");
    await composer.press("Enter");
    const row = page.locator("li[data-task-id]").first();
    await row.waitFor();
    const titleSpan = row.locator("span.cursor-text").first();
    assert.equal(
      await titleSpan.getAttribute("title"),
      null,
      "Task title still has repetitive title tooltip",
    );
    const beforeRect = await titleSpan.boundingBox();
    await row.hover();
    await page.waitForTimeout(150);
    const afterRect = await titleSpan.boundingBox();
    const actionBtn = row.locator("button[aria-label^='Task actions for']");
    const actionRect = await actionBtn.boundingBox();
    assert.ok(beforeRect && afterRect && actionRect, "Missing bounding boxes for TaskItem");
    assert.equal(
      Math.round(beforeRect.height),
      Math.round(afterRect.height),
      "Task title height jumped on hover",
    );
    assert.equal(
      intersects(
        {
          left: afterRect.x,
          top: afterRect.y,
          right: afterRect.x + afterRect.width,
          bottom: afterRect.y + afterRect.height,
        },
        {
          left: actionRect.x,
          top: actionRect.y,
          right: actionRect.x + actionRect.width,
          bottom: actionRect.y + actionRect.height,
        },
      ),
      false,
      "Task action button overlaps task title on hover",
    );

    // 3. TaskContextMenu viewport clamping & scroll reachability at 320x420 (F-13)
    await actionBtn.click();
    const menu = page.locator("div[role='menu']").last();
    await menu.waitFor();
    const menuBox = await menu.boundingBox();
    assert.ok(menuBox.x >= 0 && menuBox.y >= 0, "Context menu positioned off-screen top/left");
    assert.ok(menuBox.x + menuBox.width <= 320, "Context menu overflows right edge");
    assert.ok(menuBox.y + menuBox.height <= 420, "Context menu overflows bottom edge");
    const deleteItem = menu.getByRole("menuitem", { name: "Delete task" });
    await deleteItem.scrollIntoViewIfNeeded();
    const delBox = await deleteItem.boundingBox();
    assert.ok(delBox && delBox.y + delBox.height <= 420, "Delete task not reachable after scroll");
    await page.keyboard.press("Escape");

    // 4. Settings compact category selector at 320x420 (F-05, F-06)
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
    const catBtn = page.getByRole("button", { name: /Settings category:/ });
    await catBtn.waitFor();
    const catBox = await catBtn.boundingBox();
    assert.ok(
      catBox && catBox.height <= 42,
      `Compact category selector too tall: ${catBox?.height}`,
    );
    await catBtn.click();
    const catList = page.getByRole("listbox", { name: "Settings categories" });
    const listBox = await catList.boundingBox();
    assert.ok(
      listBox && listBox.x + listBox.width <= 320,
      "Settings category popover overflows 320px",
    );
    await page.keyboard.press("Escape");

    // 5. Quick Capture autocomplete & metadata separation at 560x230 (F-04, F-11)
    await page.setViewportSize({ width: 560, height: 230 });
    await page.goto(`${BASE_URL}/?view=quick-capture`, { waitUntil: "networkidle" });
    const qcInput = page.getByLabel("Task title");
    await qcInput.fill("Ship Q4 audit !high tomorrow #q");
    const listbox = page.getByRole("listbox", { name: "Tag suggestions" });
    await listbox.waitFor();
    const lbBox = await listbox.boundingBox();
    const pillBox = await page
      .getByRole("button", { name: /Remove detected priority/ })
      .boundingBox();
    assert.ok(lbBox && pillBox, "Missing Quick Capture listbox or pill bounding box");
    assert.equal(
      intersects(
        {
          left: lbBox.x,
          top: lbBox.y,
          right: lbBox.x + lbBox.width,
          bottom: lbBox.y + lbBox.height,
        },
        {
          left: pillBox.x,
          top: pillBox.y,
          right: pillBox.x + pillBox.width,
          bottom: pillBox.y + pillBox.height,
        },
      ),
      false,
      "TagAutocomplete overlaps metadata pills",
    );

    console.log("ALL BROWSER GEOMETRY CHECKS PASSED (F-01, F-02, F-04, F-05, F-11, F-13)");
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
