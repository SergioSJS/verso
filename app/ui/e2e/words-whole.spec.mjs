// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Words squeezed into a narrow column (2026-12-22, a scan of the whole
// window suite): a co-game-master's name stood one letter to a line in the
// table's window, the rail's names three lines tall. The menus' own rows
// are held by e2e/board-picked-menu.spec.mjs, a note's title by
// e2e/note-title-words.spec.mjs.

import { test, expect } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

/** How many lines an element's text stands in. */
const lines = (loc) =>
  loc.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top))).size;
  });

test("a co-game-master's name is whole beside his badge in the table's window", async ({ app, page }) => {
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Cripta.md", "# Cripta\n");
  await app.folderChanged(["Cripta.md"], true);
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.players = [{ id: "acc-ana", name: "Ana" }, { id: "acc-bia", name: "Bia" }, { id: "acc-max", name: "Maximiliana Albuquerque" }];
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await page.evaluate(() => document.body.classList.remove("no-right"));
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  await page.locator(".table-view").getByRole("button", { name: "Abrir a janela da Mesa" }).click();
  const dialog = page.getByRole("dialog", { name: /^Mesa da pasta/ });
  await dialog.getByRole("switch", { name: "Bia é co-mestre da mesa" }).focus();
  await page.keyboard.press("Space");
  await expect(dialog.locator(".cd-role-badge:not([hidden])")).toHaveText("Co-mestre");
  for (const [name, most] of [["Bia", 1], ["Maximiliana Albuquerque", 2]]) {
    expect(await lines(dialog.locator(".cd-player-name", { hasText: new RegExp(`^${name}$`) })), name).toBeLessThanOrEqual(most);
  }
});

test("each row of the scene's menus stands on one line", async ({ app, page }) => {
  await furnish(app);
  for (const which of ["scene", "more"]) {
    await page.getByTestId(`board-scene-bar-${which}`).click();
    const rows = page.locator(".vtt-menu:visible .vtt-menu-item");
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) {
      const word = await row.textContent();
      expect(await row.evaluate((e) => e.getBoundingClientRect().height), word).toBeLessThan(46);
      expect(await row.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const l = [...e.childNodes].flatMap((n) => { r.selectNodeContents(n); return [...r.getClientRects()]; }).filter((x) => x.width > 0.5); return Math.max(...l.map((x) => x.bottom)) - Math.min(...l.map((x) => x.top)); }), word).toBeLessThan(28);
    }
    const box = await page.locator(".vtt-menu:visible").first().boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual((await page.viewportSize()).width);
    await page.keyboard.press("Escape");
  }
});

test("the rail's names and a scene's grid fields stand on one line", async ({ app, page }) => {
  await furnish(app);
  for (const mode of ["walls", "fog", "teleport", "sound"]) {
    const button = page.getByTestId(`board-rail-${mode}`);
    if (!(await button.isVisible())) continue;
    await button.hover();
    const tip = page.locator(".bar-tip:visible").first();
    await expect(tip).toBeVisible();
    expect(await lines(tip.locator(":scope > *").first()), `the name of ${mode}`).toBe(1);
  }
  await page.mouse.move(2, 2);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  for (const label of await page.locator(".board-grid-label:visible").all()) expect(await lines(label), await label.textContent()).toBe(1);
});
