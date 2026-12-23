// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// From a picture to a scene the players see (the play test of 2026-12-22,
// "Picture to playing in two minutes has hidden steps"): a picture dropped
// on a board is selected, with *Fazer uma cena* beside it by its name;
// *Pronto* leaves the scene whole in view; and a board with a scene that no
// player sees says so, with the way to show it.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, layout, shoot } from "./board-rail-kit.mjs";

/** The picture dropped from the system's files on the board's middle. */
async function dropPicture(page, at) {
  const data = await page.evaluateHandle(async () => {
    const c = new OffscreenCanvas(1400, 980);
    const g = c.getContext("2d");
    g.fillStyle = "#567";
    g.fillRect(0, 0, 1400, 980);
    const dt = new DataTransfer();
    dt.items.add(new File([await c.convertToBlob({ type: "image/png" })], "Vila.png", { type: "image/png" }));
    return dt;
  });
  await page.locator(".board-canvas").dispatchEvent("drop", { dataTransfer: data, clientX: at.x, clientY: at.y });
}
const selected = (page) => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds).length);

test("a picture dropped is selected with Fazer uma cena beside it, and Pronto leaves the scene whole in view", async ({ app, page }, info) => {
  await app.open("?vault=empty");
  await app.writeOutside("Mesa.canvas", layout({ nodes: [], edges: [] }));
  await app.folderChanged(["Mesa.canvas"], true);
  await app.quickOpen("Mesa");
  await page.waitForFunction(() => window.__VERSO_TEST__?.board?.getAppState().width > 0);
  const box = await page.locator(".board-canvas").boundingBox();
  await dropPicture(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const offer = page.getByTestId("board-scene-offer");
  await expect(offer).toBeVisible();
  await expect(offer).toHaveText("Fazer uma cena");
  expect(await selected(page)).toBe(1);
  await shoot(page, info, "E-offer");
  // A press elsewhere puts it away; the picture keeps its other ways.
  await page.mouse.click(box.x + 90, box.y + box.height - 120);
  await expect(offer).toHaveCount(0);
  await dropPicture(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await offer.click();
  await expect(offer).toHaveCount(0);
  await page.getByTestId("board-grid-done").click();
  const seen = () =>
    page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      const f = a.getSceneElements().find((e) => e.type === "frame");
      return { w: (f.width * s.zoom.value) / s.width, h: (f.height * s.zoom.value) / s.height, x: (f.x + s.scrollX) * s.zoom.value, y: (f.y + s.scrollY) * s.zoom.value };
    });
  await expect.poll(async () => Math.max((await seen()).w, (await seen()).h)).toBeGreaterThan(0.8);
  const v = await seen();
  expect(Math.max(v.w, v.h)).toBeLessThanOrEqual(1);
  expect(v.x).toBeGreaterThanOrEqual(0);
  expect(v.y).toBeGreaterThanOrEqual(0);
  // And the board is one to play on: its rail of modes is there.
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await shoot(page, info, "E-done");
});

test("a board with a scene that no player sees says so, opens its access, and stops saying it once one sees it", async ({ app, page }, info) => {
  await furnish(app, { board: boardOf() });
  const said = page.getByTestId("board-unseen");
  await expect(said).toHaveCount(0);
  const set = (whole) =>
    page.evaluate((w) => {
      window.__harness.campaign.sets.set("Mundo/Cena.canvas", { whole: w, rows: new Map() });
      window.__harness.emit("access-changed", { paths: ["Mundo/Cena.canvas"] });
    }, whole);
  await set("none");
  await expect(said).toContainText("Os jogadores ainda não veem este board.");
  await shoot(page, info, "E-unseen");
  await page.getByTestId("board-unseen-show").click();
  await expect(page.getByRole("dialog").filter({ hasText: "Cena" })).toBeVisible();
  await page.keyboard.press("Escape");
  await set("see");
  await expect(said).toHaveCount(0);
  await set("none");
  await page.getByTestId("board-unseen-away").click();
  await expect(said).toHaveCount(0);
});
