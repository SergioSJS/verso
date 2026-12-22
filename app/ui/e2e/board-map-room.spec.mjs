// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map dragged at a table (the play test of 2026-12-22): the map
// card went to the room as it moved and its scene only when it was let go.
// In between the room had the map out of its place in the scene, which is
// another shape of it, and every player's explored map was forgotten for
// good. The others now have the map with its scene, in one step; the server's
// side is `tests_board_vision.rs`.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

test("a map dragged goes to the room with its scene, in one step, and so does its undo", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "the same sending");
  const board = JSON.parse(JSON.stringify(boardOf()));
  const scene = board.nodes.find((n) => n.id === "cena");
  scene.verso.scene.mapLock = "off";
  // Aligned: a scene follows its map only as it was aligned on it.
  scene.verso.scene.anchor = { size: [1400, 1000], box: [0, 0, 1400, 980] };
  await furnish(app, { live: true, board });
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const take = h.collab_update;
    // Which of the map, its scene and its token each update carries.
    window.__sent = [];
    h.collab_update = (a) => {
      const text = atob(a.update);
      if (a.path.endsWith("Cena.canvas")) window.__sent.push(["mapa", "cena", "t1"].filter((id) => text.includes(`"id":"${id}"`)));
      return take(a);
    };
  });
  await app.railMode("draw");
  const from = await app.toPage(700, 800);
  await page.mouse.click(from.x, from.y);
  await expect.poll(() => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual(["mapa"]);
  await page.evaluate(() => (window.__sent = []));
  const v = await app.view();
  const place = () => page.evaluate(() => Object.fromEntries(window.__VERSO_TEST__.board.getSceneElements().filter((e) => ["mapa", "cena", "t1"].includes(e.id)).map((e) => [e.id, Math.round(e.y)])));
  const before = await place();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(from.x, from.y - 10 * i * v.zoom);
    await page.waitForTimeout(40);
  }
  expect((await place()).mapa).toBeLessThan(before.mapa - 60);
  // On the way: nothing of the map alone.
  expect((await page.evaluate(() => window.__sent)).filter((ids) => ids.includes("mapa"))).toEqual([]);
  await page.mouse.up();
  await expect.poll(async () => (await page.evaluate(() => window.__sent)).filter((ids) => ids.includes("mapa")).length).toBeGreaterThan(0);
  const moved = (await page.evaluate(() => window.__sent)).filter((ids) => ids.includes("mapa"));
  for (const ids of moved) expect(ids).toEqual(["mapa", "cena", "t1"]);
  const after = await place();
  expect(after.t1 - before.t1).toBeCloseTo(after.mapa - before.mapa, 0);
  // One ⌘Z takes it all back, in one step too.
  await page.evaluate(() => (window.__sent = []));
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(place).toEqual(before);
  await expect.poll(async () => (await page.evaluate(() => window.__sent)).filter((ids) => ids.includes("mapa")).length).toBeGreaterThan(0);
  for (const ids of (await page.evaluate(() => window.__sent)).filter((x) => x.includes("mapa"))) expect(ids).toContain("cena");
});
