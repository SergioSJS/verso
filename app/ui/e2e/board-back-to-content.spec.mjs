// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A view with nothing in it — a scene's copy taken back by ⌘Z leaves it so
// (the play test of 2026-12-22) — offers "Voltar para o conteúdo", which lay
// over the board's search. It stands clear of the search, of the line of
// what to do now and of the rail, and brings the content back.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const box = (page, sel) =>
  page.evaluate((s) => {
    const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length > 0 && x.getBoundingClientRect().width > 1);
    const r = e?.getBoundingClientRect();
    return r ? [r.left, r.top, r.right, r.bottom] : null;
  }, sel);
const meet = (a, b) => a && b && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;

test("the way back to the content lies over none of the board's bars", async ({ app, page }, info) => {
  await furnish(app, { live: true, board: boardOf() });
  for (const width of info.project.name.startsWith("phone") ? [null] : [1400, 1100, 900]) {
    if (width) await page.setViewportSize({ width, height: 800 });
    for (const mode of ["tokens", "draw"]) {
      await app.railMode(mode);
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 20000, scrollY: 20000 } }));
      const back = page.locator(".scroll-back-to-content:visible");
      await expect(back).toBeVisible();
      const at = await box(page, ".scroll-back-to-content");
      for (const bar of [".board-ex-tools", ".board-edit-foot", ".board-rail", ".board-sub", ".App-toolbar"]) expect(meet(at, await box(page, bar)), `${bar} at ${width ?? "phone"} in ${mode}: ${at} ${await box(page, bar)}`).toBeFalsy();
      await back.click();
      await expect(back).toHaveCount(0);
    }
  }
});
