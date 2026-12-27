// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The phone's bottom bar with *Bottom bar always shown* off (the maintainer,
// 2026-12-26, on his phone: the switch off had made it "never"; ADR 0076
// item 6; app/ui/src/screen/pillScroll.ts): it goes as the page is read on,
// and comes back as the page is scrolled back up a little, or with a tap.
// The finger is Chromium's own (e2e/phone-swipe.spec.mjs), so that the
// browser scrolls and glides as on a phone.

import { expect, test } from "./fixtures.mjs";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.skip(({ browserName }) => browserName !== "chromium", "touch moves need Chromium's DevTools protocol");

const TEXT = `${Array.from({ length: 120 }, (_, i) => `Linha ${i + 1} do texto.`).join("\n\n")}\n\nFim do texto.\n`;
const bar = (page) => page.locator("nav.bottom-bar");
const sheet = (page) => page.locator(".pane.focused .leaf:not([hidden]) .sheet");
const top = (page) => sheet(page).evaluate((e) => e.scrollTop);

/** A finger from the middle of the page, `dy` px in all, and lifted. A drag
 *  up the glass (`dy` < 0) reads on. */
async function drag(page, dy, { x = 200, y = 450, steps = 12 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const at = (py) => [{ x, y: py, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(y) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y + (dy * i) / steps) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function open(app, page, always = false) {
  await page.addInitScript((always) => {
    const raw = localStorage.getItem("verso.settings");
    localStorage.setItem("verso.settings", JSON.stringify({ ...(raw ? JSON.parse(raw) : {}), phoneBottomBar: always }));
  }, always);
  await app.open();
  await app.writeOutside("Longa.md", TEXT);
  await app.writeOutside("Curta.md", "Uma linha.\n");
  await app.folderChanged(["Longa.md", "Curta.md"], true);
  await app.quickOpen("Longa");
  await expect(page.locator(".pane.focused .leaf:not([hidden]) .preview p").first()).toBeVisible();
}

test("read on, the bar goes; scrolled back up a little, it comes, and its buttons work", async ({ app, page }) => {
  await open(app, page);
  await expect(bar(page)).toBeVisible();
  await drag(page, -300);
  await expect(bar(page)).toBeHidden();
  expect(await top(page)).toBeGreaterThan(150);
  // It stays away as the reading goes on.
  await drag(page, -300);
  await expect(bar(page)).toBeHidden();
  const deep = await top(page);
  await drag(page, 60);
  await expect(bar(page)).toBeVisible();
  // From the middle of the note: not only at its top.
  expect(await top(page)).toBeGreaterThan(deep - 150);
  await bar(page).getByRole("button", { name: "Arquivos" }).click();
  await expect(page.locator("body")).toHaveClass(/\bside-open\b/);
});

test("a tap on the page brings it; a link does its own thing", async ({ app, page }) => {
  await open(app, page);
  await drag(page, -300);
  await expect(bar(page)).toBeHidden();
  await page.touchscreen.tap(200, 450);
  await expect(bar(page)).toBeVisible();
});

test("it goes at the end too, and the last line is read clear of it when it comes", async ({ app, page }) => {
  await open(app, page);
  await sheet(page).evaluate((e) => (e.scrollTop = e.scrollHeight - e.clientHeight - 200));
  // A jump that no finger made leaves it as it was.
  await expect(bar(page)).toBeVisible();
  await drag(page, -350);
  await expect(bar(page)).toBeHidden();
  await page.touchscreen.tap(200, 450);
  await expect(bar(page)).toBeVisible();
  const last = await page.locator(".pane.focused .leaf:not([hidden]) .preview p", { hasText: "Fim do texto." }).boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual((await bar(page).boundingBox()).y - 8);
});

test("another note begins with it, and a page with nothing to scroll keeps it", async ({ app, page }) => {
  await open(app, page);
  await drag(page, -300);
  await expect(bar(page)).toBeHidden();
  await app.quickOpen("Curta");
  await expect(bar(page)).toBeVisible();
  await drag(page, -300);
  await drag(page, 100);
  await expect(bar(page)).toBeVisible();
});

test("always shown, no scroll takes it away", async ({ app, page }) => {
  await open(app, page, true);
  await drag(page, -300);
  expect(await top(page)).toBeGreaterThan(150);
  await expect(bar(page)).toBeVisible();
});
