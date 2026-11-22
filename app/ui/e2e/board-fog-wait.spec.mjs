// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's "O mestre precisa abrir esta cena para preparar o mapa…" on a
// scene whose map's tiles are not made yet stays inside the view (the
// real-server round of 2026-11-20, F12: on a pasted copy whose corner lay
// near the view's right edge it ran off it). Its box, and its PAINTED
// right edge, inside the board on a computer and a phone, the mode rail on.

import { test, expect } from "./fixtures.mjs";

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };

test("the player's waiting words on a scene near the view's right edge stay inside the board @layout", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    // The game master's window has not made the map's tiles yet.
    window.__harness.core.handlers["table_fog_map"] = () => ({ state: "missing", width: 0, height: 0, levels: 0, tile: 256, x: 0, y: 0, w: 0, h: 0, picture: "" });
  });
  const scene = { id: "copia", type: "group", label: "Cripta (cópia)", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa" } } };
  const map = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 600, height: 400 };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene, map], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const wait = page.getByTestId("board-fog-wait");
  await expect(wait).toBeVisible({ timeout: 10000 });
  // The scene's corner 120 px from the view's right edge.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const z = 1;
    a.updateScene({ appState: { zoom: { value: z }, scrollX: (s.width - 120) / z, scrollY: 80 / z } });
  });
  await app.settledView();
  await page.waitForTimeout(300);
  const v = await app.view();
  const b = await wait.boundingBox();
  expect(b.x, "starts inside the board").toBeGreaterThanOrEqual(v.left - 0.5);
  expect(b.x + b.width, `ends inside the board (${b.x + b.width} > ${v.left + v.width})`).toBeLessThanOrEqual(v.left + v.width + 0.5);
  expect(b.width, "wide enough to read").toBeGreaterThan(Math.min(200, v.width - 40));
  // Painted: a pixel just inside the box's right edge is the box's paper, not the board's.
  const paper = await wait.evaluate((el) => getComputedStyle(el).backgroundColor);
  const png = (await page.screenshot()).toString("base64");
  const [got, want] = await page.evaluate(
    async ({ png, x, y, paper }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      const at = Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3));
      g.fillStyle = paper;
      g.fillRect(0, 0, 1, 1);
      return [at, Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3))];
    },
    { png, x: b.x + b.width - 4, y: b.y + b.height / 2, paper },
  );
  expect(Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]), `the box's paper painted at its right edge (${got} vs ${want})`).toBeLessThan(12);
});

// The real-app test of 2026-11-21, I2: a player's map went white for good
// after "Trazer todos" and a change of scene — tiles answered "later" (the
// server's pace) or "none" while the server was a moment behind were never
// asked again until the view moved, and a reload was the only way back.
// Now they are asked again by themselves, and "Carregando o mapa…" shows
// instead of blank paper while none has come.
test("a player's tiles answered later or not yet are asked again by themselves, with the loading words meanwhile", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    const h = window.__harness.core.handlers;
    h["table_fog_map"] = () => ({ state: "ready", width: 256, height: 256, levels: 1, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: "zz1", video: "" });
    // First "later", then "none" (the server behind), then the tile.
    let asked = 0;
    const webp = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
    h["table_fog_tiles_get"] = (a) => {
      asked++;
      window.__tilesAsked = asked;
      return a.tiles.map((t) => ({ ...t, data: asked >= 3 ? webp : null, later: asked === 1 }));
    };
  });
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa" } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-fog-map-loading")).toBeVisible({ timeout: 10000 });
  // The view never moves: the tile comes by itself.
  await expect(page.locator('[data-testid="board-fog-map"] img.map-tile')).toHaveCount(1, { timeout: 15000 });
  await expect(page.getByTestId("board-fog-map-loading")).toHaveCount(0);
  expect(await page.evaluate(() => window.__tilesAsked)).toBeGreaterThanOrEqual(3);
});

// The real-app retest of 2026-11-22, N1: a revealed video map was served
// and playing, yet a player saw only the grid on paper — the video's card
// inside the map's slot was 0 px high (its card took its height from a
// card's column, which the slot is not). The card fills the slot.
test("a player's revealed video map fills its slot on the board", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  // No video lies at the scene's address in the harness: only the card's box is looked at.
  app.expected.push(/\/__vault\/\.verso-scene\/abc/);
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    window.__harness.core.handlers["table_fog_map"] = () => ({ state: "video", width: 0, height: 0, levels: 0, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: "", video: ".verso-scene/abc" });
  });
  const scene = { id: "cena", type: "group", label: "Caverna", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa" } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const card = page.locator(".board-fog-map-slot [data-testid='board-video-map']");
  await expect(card).toHaveCount(1, { timeout: 10000 });
  const [slot, got] = await Promise.all([page.locator(".board-fog-map-slot").first().boundingBox(), card.boundingBox()]);
  expect(got.height, `the card is as high as its slot (${got.height} of ${slot.height})`).toBeGreaterThan(slot.height - 1);
  expect(got.width).toBeGreaterThan(slot.width - 1);
});
