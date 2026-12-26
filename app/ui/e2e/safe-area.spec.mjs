// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// On a phone and on a tablet the page is drawn under the system's own bar
// (the clock, the camera's cut-out) and round the notch: what is there takes
// no finger. The maintainer's iPad, 2026-12-23: the file list's toggle and
// the arrows lay under the clock, and the drawer's icons under the arrows.
// Playwright gives a page such edges in Chromium alone.

import { expect, test } from "./fixtures.mjs";

const SCREENS = {
  "a tablet standing": { size: { width: 970, height: 1389 }, insets: { top: 32, bottom: 20 } },
  "a tablet lying": { size: { width: 1389, height: 970 }, insets: { top: 32, bottom: 20 } },
  "a phone standing": { size: { width: 393, height: 852 }, insets: { top: 59, bottom: 34 } },
  "a phone lying": { size: { width: 852, height: 393 }, insets: { left: 59, right: 59, bottom: 21 } },
};

/** What can be pressed and is drawn, whole or in part, where the system's
 *  bar or the notch is: only what a finger there would really hit. */
const covered = (page, insets) =>
  page.evaluate(({ top = 0, left = 0, right = 0 }) => {
    const out = new Set();
    for (const e of document.querySelectorAll("button, a[href], input, select, textarea, [role=button], [role=tab], [role=menuitem], [role=treeitem]")) {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cx = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2;
      const cy = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2;
      const spots = [];
      if (r.top < top - 1) spots.push([cx, Math.min(r.bottom, top) - 1]);
      if (r.left < left - 1) spots.push([Math.min(r.right, left) - 1, cy]);
      if (r.right > innerWidth - right + 1) spots.push([Math.max(r.left, innerWidth - right) + 1, cy]);
      for (const [x, y] of spots) {
        const hit = document.elementFromPoint(x, y);
        if (hit && (hit === e || e.contains(hit))) out.add(`${(e.getAttribute("aria-label") || e.textContent || e.className).trim().slice(0, 40)} at ${Math.round(r.left)},${Math.round(r.top)}`);
      }
    }
    return [...out];
  }, insets);

for (const [name, { size, insets }] of Object.entries(SCREENS)) {
  test.describe(name, () => {
    test.use({ viewport: size, hasTouch: true, isMobile: true });

    test("nothing to press lies under the system's bar", async ({ app, page, browserName }) => {
      test.skip(browserName !== "chromium", "only Chromium gives a page the system's edges");
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      // The fixture measures the work against the whole window; here the system takes its part.
      app.expected.push(/^layout: the work area is \d+ px tall/);
      await app.open("?vault=demo");
      const clear = async (where) => {
        await page.waitForTimeout(350);
        expect(await covered(page, insets), where).toEqual([]);
      };
      const escape = async () => {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
      };
      await clear("the window as it opens");
      await app.quickOpen("01 - Guia");
      await clear("a note");
      for (const [panel, cls] of [["side", "side-open"], ["right", "right-open"]]) {
        await page.evaluate((id) => document.querySelector(`#toggle-${id}, [data-toggle="${id}"]`)?.click(), panel);
        await clear(`the ${cls} drawer`);
        await escape();
      }
      for (const [keys, where] of [["Mod+,", "Settings"], ["Mod+o", "the switcher"], ["Mod+p", "the palette"]]) {
        await app.key(keys);
        await clear(where);
        await escape();
        await escape();
      }
      await app.quickOpen("Tour do Verso");
      await app.boardReady();
      await clear("a board");
      // No mouse, no keyboard: nothing on the board speaks of theirs.
      await expect(page.locator(".excalidraw .ToolIcon__keybinding:visible, .excalidraw .HintViewer kbd:visible")).toHaveCount(0);
    });
  });
}

test.describe("a tablet standing", () => {
  test.use({ viewport: SCREENS["a tablet standing"].size, hasTouch: true, isMobile: true });

  test("the open drawer: its icons start under the arrows, the settings end their last line, and it ends on the bar at the foot", async ({ app, page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium gives a page the system's edges");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: SCREENS["a tablet standing"].insets });
    app.expected.push(/^layout: the work area is \d+ px tall/);
    await app.open("?vault=demo");
    await page.locator("#top-left .top-toggle").tap();
    await expect(page.locator("body")).toHaveClass(/side-open/);
    await page.waitForTimeout(350);
    const seen = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const items = [...document.querySelectorAll("aside.side > .ribbon .ribbon-item")].map((e) => e.getBoundingClientRect());
      const pill = box(".top-pill");
      return {
        pill: pill.bottom, first: Math.min(...items.map((r) => r.top)), lines: new Set(items.map((r) => Math.round(r.top))).size, needed: Math.ceil(items.reduce((n, r) => n + r.width + 2, 0) / (box("aside.side > .ribbon").width - 16)),
        side: box("aside.side").bottom, bar: box(".status-bar").top,
      };
    });
    expect(seen.first).toBeGreaterThanOrEqual(seen.pill - 0.5);
    expect(seen.lines).toBe(seen.needed);
    expect(Math.abs(seen.side - seen.bar)).toBeLessThanOrEqual(1.5);
  });
});
