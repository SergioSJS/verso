// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode a game master left a board in, when his table is known a moment
// after the board (a folder synced with a server, the app just opened: an
// iPad, 2026-12-23). Fog was forgotten for Tokens, and Som came back chosen
// with no tools and a map that answered no tap.

import { expect, test } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

const tables = (page, there) =>
  page.evaluate((there) => {
    const c = window.__harness.campaign;
    window.__tables ??= c.tables;
    c.tables = there ? window.__tables : [];
    window.__harness.emit("campaign-changed", { paths: [] });
  }, there);

/** The board shut in `mode`, then opened with no table known yet. */
async function leaveIn(app, page, mode) {
  await furnish(app, {});
  await app.railMode(mode);
  await expect(page.locator(".board-sub")).toBeVisible();
  await page.locator(".tab .tab-close, .tab [aria-label^='Fechar']").first().click();
  await expect(page.getByTestId("board-rail")).toHaveCount(0);
  await tables(page, false);
  await page.waitForTimeout(200);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect(page.getByTestId("board-rail")).toBeVisible();
}

test.beforeEach(({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
});

for (const mode of ["fog", "sound", "walls"]) {
  test(`a board left in ${mode} comes back in it, with its tools, once its table is known`, async ({ app, page }) => {
    await leaveIn(app, page, mode);
    await page.waitForTimeout(600);
    await tables(page, true);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", mode);
    await expect(page.locator(".board-sub")).toBeVisible();
    expect(await page.locator(".board-sub button").count()).toBeGreaterThan(0);
  });
}

test("a mode he chose meanwhile stays", async ({ app, page }) => {
  await leaveIn(app, page, "fog");
  await app.railMode("notes");
  await tables(page, true);
  await page.waitForTimeout(800);
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "notes");
});
