// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The status bar is one line at every width (2026-11-20: between about 1150
// and 1300 px its line was squeezed to nothing and wrapped one letter a
// line, "5 notas em dia" down the screen, the bar 31 → 173 px tall). Nothing
// in it wraps; what does not fit gives way by width, the status cut with an
// ellipsis only past a room of its own, the side bars' toggles never cut.
// Measured on the boxes from 1100 to 1320 px, every 20 px, and at 900 and
// 1440 px.

import { test, expect } from "./fixtures.mjs";

test("the status bar stays one line from 1100 to 1320 px, a long status and every item in it", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's widths");
  await app.open();
  await app.quickOpen("01 - Guia");
  const words = "5 notas em dia · sincronizado com o servidor da mesa há 2 minutos";
  await page.evaluate((w) => (document.getElementById("status").textContent = w), words);
  const widths = [900, 1440];
  for (let w = 1100; w <= 1320; w += 20) widths.push(w);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    const m = await page.locator(".status-bar").evaluate((bar) => {
      const r = bar.getBoundingClientRect();
      const kids = [...bar.querySelectorAll(":scope > *")]
        .filter((k) => k.getBoundingClientRect().width > 0 && getComputedStyle(k).display !== "none")
        .map((k) => {
          const b = k.getBoundingClientRect();
          return { name: k.className || k.id || k.tagName, top: b.top, h: b.height, right: b.right, left: b.left };
        });
      const status = document.getElementById("status").getBoundingClientRect();
      return { h: r.height, right: r.right, kids, status: { w: status.width, h: status.height } };
    });
    expect(m.h, `the bar at ${width} px`).toBeLessThan(40);
    for (const k of m.kids) {
      expect(k.h, `${k.name} at ${width} px is one line`).toBeLessThan(30);
      expect(k.right, `${k.name} at ${width} px inside the bar`).toBeLessThanOrEqual(m.right + 1);
    }
    // The status keeps a room of its own: words, never a letter a line.
    expect(m.status.h, `the status at ${width} px`).toBeLessThan(24);
    expect(m.status.w, `the status at ${width} px has room`).toBeGreaterThan(60);
  }
});
