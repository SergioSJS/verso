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
      // The tile only once the test has seen the loading words (a fast
      // engine asked three times before the view settled: 2026-11-23).
      return a.tiles.map((t) => ({ ...t, data: asked >= 3 && window.__tileFree ? webp : null, later: asked === 1 }));
    };
  });
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa" } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-fog-map-loading")).toBeVisible({ timeout: 10000 });
  await page.evaluate(() => (window.__tileFree = true));
  // The view never moves: the tile comes by itself.
  await expect(page.locator('[data-testid="board-fog-map"]')).toHaveAttribute("data-tiles", "1", { timeout: 15000 });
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

// The real-app retest of 2026-11-22, N2: a player picked another scene on
// the chip and its map stayed white — its map had been answered while the
// server was a moment behind ("whole": the card as it is, yet the card was
// not on her board) and was never asked again, so no tile was asked. Now a
// scene picked is asked again at once, a map answered "whole" with no card
// on her board is asked again by itself, and meanwhile she reads
// "Carregando o mapa…", never blank paper.
test("a scene picked on a player's chip asks its map again, with the loading words until it comes", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    const h = window.__harness.core.handlers;
    window.__mapAsked = { um: 0, dois: 0 };
    window.__ready2 = false;
    const ready = { state: "ready", width: 256, height: 256, levels: 1, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: "zz1", video: "" };
    h["table_fog_map"] = (a) => {
      window.__mapAsked[a.scene] = (window.__mapAsked[a.scene] ?? 0) + 1;
      if (a.scene === "dois") return window.__ready2 ? { ...ready, x: 3000, picture: "zz2" } : { ...ready, state: "whole", picture: "" };
      return ready;
    };
    const webp = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
    h["table_fog_tiles_get"] = (a) => a.tiles.map((t) => ({ ...t, data: webp, later: false }));
  });
  // Neither map card is on her board: the server serves the maps as tiles.
  const um = { id: "um", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "m1" } } };
  const dois = { id: "dois", type: "group", label: "Torre", x: 3000, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "m2" } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [um, dois], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.locator('[data-testid="board-fog-map"][data-scene="um"]')).toHaveAttribute("data-tiles", "1", { timeout: 10000 });
  const before = await page.evaluate(() => window.__mapAsked.dois);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-dois").click();
  // Asked again at once, the scene picked.
  await expect.poll(() => page.evaluate(() => window.__mapAsked.dois), { timeout: 3000 }).toBeGreaterThan(before);
  const pending = page.locator('.board-scene-badge[data-scene="dois"] [data-testid="board-fog-map-pending"]');
  await expect(pending).toBeVisible();
  await expect(pending).toHaveText("Carregando o mapa…");
  // The server catches up: the map comes by itself, no reload, no pan.
  await page.evaluate(() => (window.__ready2 = true));
  await expect(page.locator('[data-testid="board-fog-map"][data-scene="dois"]')).toHaveAttribute("data-tiles", "1", { timeout: 10000 });
  await expect(pending).toHaveCount(0);
});

// The iPad at a table (2026-12-23): a player taken to a scene with no picture
// saw no squares there. The server's "no map" was read as a dark map, and the
// grid was white over the light page; the game master saw it well.
test("a player's grid in a scene with no picture stands out from the page", async ({ app, page }) => {
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    window.__asked = 0;
    window.__harness.core.handlers["table_fog_map"] = () => (window.__asked++, { state: "none", width: 0, height: 0, levels: 0, tile: 0, x: 0, y: 0, w: 0, h: 0, picture: "" });
  });
  const scene = { id: "torre", type: "group", label: "Torre", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID } } };
  await app.writeOutside(PATH, JSON.stringify({ nodes: [scene], edges: [] }, null, "\t"));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect.poll(() => page.evaluate(() => window.__asked)).toBeGreaterThan(0);
  // The commonest ink of the grid's canvas: dark on the light page.
  const ink = () =>
    page.evaluate(() => {
      const c = document.querySelector(".board-scene-grid");
      const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 60) (sum += px[i]), n++;
      return n ? Math.round(sum / n) : null;
    });
  await page.waitForTimeout(600);
  // The view moved, so that the grid is drawn with what was answered.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ appState: { scrollX: a.getAppState().scrollX + 7 } });
  });
  await app.settledView();
  await expect.poll(ink).not.toBeNull();
  expect(await ink()).toBeLessThan(90);
});
