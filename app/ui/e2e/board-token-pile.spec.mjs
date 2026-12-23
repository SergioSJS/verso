// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Two tokens in one cell (tokens never block tokens, ADR 0121): the one
// underneath could be reached by no press, a player was told her own token
// was not hers, and one dropped on another could not be taken back
// (2026-12-23). A press takes the one this person moves, the next press the
// one under it, and the one taken is what is dragged and is drawn on top.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, shoot } from "./board-rail-kit.mjs";

/** The heroine's cell with an orc over her (later in the board). */
const pile = () => {
  const b = boardOf();
  b.nodes.push({ id: "orc", type: "file", file: "Mundo/Pista.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Orc" } } });
  return b;
};
const selected = (page) => page.evaluate(() => Object.entries(window.__VERSO_TEST__.board.getAppState().selectedElementIds).filter(([, on]) => on).map(([id]) => id));
const at = async (app, id) => {
  const e = (await app.scene()).find((x) => x.id === id);
  return [e.x, e.y];
};
/** Past the time in which a second press is a double click. */
const later = (page) => page.waitForTimeout(450);

test("who runs the table: a press takes the token above, the next the one under it, and that one is dragged", async ({ app, page }, info) => {
  await furnish(app, { board: pile() });
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
  await expect(page.getByText("Há mais um token neste lugar: clique de novo para passar ao próximo.").first()).toBeVisible();
  await shoot(page, info, "pile-1-above");
  await later(page);
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["t1"]);
  await shoot(page, info, "pile-2-under");
  const orc = await at(app, "orc");
  const to = await app.toPage(280 + 140 + 35, 280 + 35);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move((c.x + to.x) / 2, to.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => at(app, "t1")).toEqual([420, 280]);
  expect(await at(app, "orc")).toEqual(orc);
});

test("Shift takes the ones of a cell one by one, and they go together", async ({ app, page }) => {
  await furnish(app, { board: pile() });
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
  await later(page);
  await page.keyboard.down("Shift");
  await page.mouse.click(c.x, c.y);
  await page.keyboard.up("Shift");
  await expect.poll(async () => (await selected(page)).sort()).toEqual(["orc", "t1"]);
});

test("a player's press takes her own token under another's", async ({ app, page }) => {
  await furnish(app, { board: pile(), seat: "player" });
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["t1"]);
  await expect(page.getByText("Esse token não é seu.")).toHaveCount(0);
  // The other's by the next press, for its name and its sheet.
  await later(page);
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
});

test("@layout a finger: her token, its buttons, then the one under it, then none", async ({ app, page }, info) => {
  test.skip(!info.project.name.startsWith("phone"), "a finger's");
  await furnish(app, { board: pile(), seat: "player" });
  const c = await app.centerOf("t1");
  await page.touchscreen.tap(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["t1"]);
  await expect(page.getByText("com os botões dele abertos, um toque passa ao próximo").first()).toBeVisible();
  await shoot(page, info, "pile-3-finger");
  await later(page);
  await page.touchscreen.tap(c.x, c.y);
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
  await later(page);
  await page.touchscreen.tap(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
});

test("a double click on the token picked opens its own note, not the one's under it", async ({ app, page }) => {
  await furnish(app, { board: pile() });
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
  await later(page);
  await page.mouse.dblclick(c.x, c.y);
  await expect.poll(() => selected(page)).toEqual(["orc"]);
  await expect(page.getByRole("tab", { name: /^Pista/ })).toBeVisible();
});
