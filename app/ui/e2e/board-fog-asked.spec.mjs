// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map reaches the players by itself (the review of 2026-12-22,
// report 4). The game master's window cuts the map into tiles when the
// server says the players need them (ADR 0121 item 9). It asked once, the
// moment the scene changed: before the change was in the room, so the
// server answered of the board as it was — nobody needs a tile — and
// nothing ever asked again; and a player's window that had a map never
// asked for the one that took its place. Now his window asks once its
// change is in the room, and the server tells both sides
// (`table-fog-map`): his that a player lacks a map, hers that it changed.

import { test, expect } from "./fixtures.mjs";
import { furnish, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";

/** The server's side of the tiles, played: needed when `window.__needed()`
 *  says so, ready once the last part is in. */
const served = (page) =>
  page.evaluate(() => {
    const h = window.__harness.core.handlers;
    window.__asked = 0;
    window.__puts = [];
    let ready = false;
    const state = () => ({ picture: "Mundo/mapa.png", hash: "zqhash", needed: window.__needed(), ready, have: 0, total: 0, crop: null });
    h.table_fog_tiles = () => {
      window.__asked++;
      return state();
    };
    h.table_fog_tiles_put = (a) => {
      window.__puts.push(a.scene);
      ready ||= a.upload.last;
      return state();
    };
  });

const cut = (page) => page.evaluate(() => window.__puts.includes("cena"));

test("vision turned on: his window asks once the change is in the room, and cuts the map with nothing more done", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  await furnish(app, { live: true });
  await page.evaluate(() => {
    // The room takes each update a while after it was sent, as over a network.
    const h = window.__harness.core.handlers;
    const take = h.collab_update;
    window.__vision = false;
    h.collab_update = async (a) => {
      const vision = a.path.endsWith("Cena.canvas") && /vision/.test(atob(a.update));
      await new Promise((done) => setTimeout(done, 700));
      const r = await take(a);
      if (vision) window.__vision = true;
      return r;
    };
    window.__needed = () => window.__vision;
  });
  await served(page);
  await page.getByTestId("board-scene-bar-more").click();
  await page.getByTestId("board-scene-bar-vision-on").click();
  await expect.poll(() => cut(page), { timeout: 15_000 }).toBe(true);
});

test("a player lacks the map: the server says so, and his window cuts it though nothing on his board changed", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  await page.addInitScript(() => (window.__needed = () => window.__lacked === true));
  await furnish(app, { live: true });
  await served(page);
  // Another board's word is not this one's.
  await app.emit("table-fog-map", { table: "Mundo", board: "Mundo/Outra.canvas" });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__asked)).toBe(0);
  await page.evaluate(() => (window.__lacked = true));
  await app.emit("table-fog-map", { table: "Mundo", board: PATH });
  await expect.poll(() => cut(page), { timeout: 15_000 }).toBe(true);
});

/** The colour at a point of the scene, read from the map's canvas. */
const seen = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="board-scene-map"]');
    if (!(c instanceof HTMLCanvasElement) || c.width === 0) return "none";
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let red = 0;
    let green = 0;
    for (let i = 0; i < d.length; i += 40) {
      if (d[i + 3] < 200) continue;
      if (d[i] > 150 && d[i + 1] < 100) red++;
      if (d[i + 1] > 150 && d[i] < 100) green++;
    }
    return red > green ? "red" : green > 0 ? "green" : "none";
  });

test("the scene's picture changed: her open window shows the new one by itself, and asks nothing while it is the same", async ({ app, page }, info) => {
  test.skip(!["chromium", "phone-webkit"].includes(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const paint = (colour) => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = colour;
      g.fillRect(0, 0, 256, 256);
      return c.toDataURL("image/png").split(",")[1];
    };
    const data = { zz1: paint("#0c0"), zz2: paint("#d00") };
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    const h = window.__harness.core.handlers;
    window.__picture = "zz1";
    window.__maps = 0;
    h.table_fog_map = () => {
      window.__maps++;
      return { state: "ready", width: 256, height: 256, levels: 1, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: window.__picture, video: "" };
    };
    h.table_fog_tiles_get = (a) => a.tiles.map((t) => ({ ...t, data: data[window.__picture], later: false }));
  });
  const grid = { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect.poll(() => seen(page), { timeout: 15_000 }).toBe("green");
  const asked = await page.evaluate(() => window.__maps);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__maps)).toBe(asked);
  await page.evaluate(() => (window.__picture = "zz2"));
  await app.emit("table-fog-map", { table: "Mundo", board: PATH });
  await expect.poll(() => seen(page), { timeout: 15_000 }).toBe("red");
  await shoot(page, info, "fog-asked-new-picture");
});
