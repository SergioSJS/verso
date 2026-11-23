// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's dark scene as the maintainer saw it on 2026-11-22 (Ana in the
// Catacumba, Escuro, token vision, a torch): "por que existe esse
// quadriculado se mandei tirar?" and "faz a luz bonita em linha reta e a
// porra da escuridão quadriculada". What she is served is squares of 8
// units (her lit squares, their bright core, her sight, what she explored);
// every edge between them is drawn straight on her window, inside what she
// is served:
//
// - a wall's shadow across her torchlight (a diagonal) is a straight line
//   on the screen: its edge, found row by row in the page's own pixels,
//   lies within a pixel and a half of one line (squares of 16 px: a
//   staircase strays by several);
// - what she never explored, outside the room, is dark, never the board's
//   paper — on a computer and on a phone.
//
// The pictures go to e2e/results/edges/ (the maintainer's before and after).

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

function layout(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 40, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: false, color: "auto", opacity: 0.3, width: 1 };
/** The scene: 800 × 480 units, squares of 8 (100 × 60). */
const [COLS, ROWS, STEP] = [100, 60, 8];
/** The diagonal shadow's edge, in squares: lit where c − 0.6·r < 40. */
const SLOPE = 0.6;
const EDGE0 = 40;

/** What she is served, as the server packs it (fog and glow, deflated). */
const served = (page) =>
  page.evaluate(
    async ([cols, rows, slope, edge0]) => {
      const pack = async (on) => {
        const p = new Uint8Array(Math.ceil((cols * rows) / 8));
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (on(c, r)) p[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
        const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
        let bin = "";
        for (const b of z) bin += String.fromCharCode(b);
        return btoa(bin);
      };
      const room = (c, r) => c >= 10 && c < 90 && r >= 10 && r < 52;
      // Her torch: a disc of 45 squares round her token (25, 30), cut by
      // the wall's shadow; its bright core 12 squares.
      const lit = (c, r) => room(c, r) && Math.hypot(c + 0.5 - 25, r + 0.5 - 30) <= 45 && c + 0.5 - slope * (r + 0.5) < edge0;
      const core = (c, r) => lit(c, r) && Math.hypot(c + 0.5 - 25, r + 0.5 - 30) <= 12;
      return {
        fog: { v: 1, step: 8, cols, rows, bits: await pack((c, r) => !room(c, r)), sight: await pack(lit) },
        glow: { v: 1, step: 8, cols, rows, lit: await pack(lit), core: await pack(core) },
      };
    },
    [COLS, ROWS, SLOPE, EDGE0],
  );

/** The page's own pixels (a screenshot), read in the page: luminance of a
 *  box of CSS pixels. */
const pixels = async (page, box) => {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, box }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const k = bmp.width / window.innerWidth;
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const [x, y, w, h] = [Math.round(box.x * k), Math.round(box.y * k), Math.round(box.w * k), Math.round(box.h * k)];
      const d = g.getImageData(x, y, w, h).data;
      const lum = [];
      for (let i = 0; i < w * h; i++) lum.push(Math.round(0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]));
      return { w, h, k, lum };
    },
    { png, box },
  );
};

/** A board point on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

test("a player's dark scene: a wall's shadow across her torchlight is a straight line, and what she never explored is dark, never paper @layout", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    // The map's tiles: flagstones, a sand colour with darker joints.
    const t = document.createElement("canvas");
    t.width = t.height = 256;
    const g = t.getContext("2d");
    g.fillStyle = "#c8b48c";
    g.fillRect(0, 0, 256, 256);
    const data = t.toDataURL("image/png").split(",")[1];
    const h = window.__harness.core.handlers;
    h.table_fog_map = () => ({ state: "ready", width: 800, height: 480, levels: 2, tile: 256, x: 0, y: 0, w: 800, h: 480, picture: "zqcatacumba" });
    h.table_fog_tiles_get = (a) => a.tiles.map((x) => ({ level: x.level, x: x.x, y: x.y, data, later: false }));
  });
  const { fog, glow } = await served(page);
  const scene = { id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: 800, height: 480, verso: { scene: { version: 1, grid: GRID, vision: {}, fog, gloom: 2, glow } } };
  const ana = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 180, y: 220, width: 40, height: 40, verso: { token: { size: 1, name: "Ana" } } };
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await app.writeOutside(PATH, layout({ nodes: [scene, ana], edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  if (await page.getByTestId("board-rail-help-ok").isVisible()) await page.getByTestId("board-rail-help-ok").click();
  await expect(page.getByTestId("board-fog-map").locator("img.map-tile").first()).toBeVisible();

  const shots = existsSync("/out/e2e") ? "/out/e2e/edges" : null;
  if (shots) mkdirSync(shots, { recursive: true });

  // The whole scene in view: outside the room (never explored) is dark.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const z = Math.min(s.width / 860, (s.height - 160) / 540);
    a.updateScene({ appState: { zoom: { value: z }, scrollX: 30 / z, scrollY: 90 / z } });
  });
  await app.settledView();
  await page.waitForTimeout(600);
  if (shots) await page.screenshot({ path: `${shots}/${info.project.name}-1-scene.png` });
  for (const [bx, by] of [
    [40, 40],
    [760, 440],
    [400, 30],
  ]) {
    const p = await onPage(page, bx, by);
    const got = await pixels(page, { x: p.x - 2, y: p.y - 2, w: 4, h: 4 });
    const mean = got.lum.reduce((a, b) => a + b, 0) / got.lum.length;
    expect(mean, `never explored at ${bx},${by}: dark, not the board's paper (luminance ${mean.toFixed(0)})`).toBeLessThan(70);
  }
  // Her lit floor is lit.
  const lit = await onPage(page, 200, 160);
  const floor = await pixels(page, { x: lit.x - 2, y: lit.y - 2, w: 4, h: 4 });
  expect(floor.lum.reduce((a, b) => a + b, 0) / floor.lum.length, "her torchlit floor is lit").toBeGreaterThan(110);

  // Close on the shadow's diagonal: squares of 16 px.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ appState: { zoom: { value: 2 }, scrollX: -350, scrollY: -150 } });
  });
  await app.settledView();
  await page.waitForTimeout(600);
  if (shots) await page.screenshot({ path: `${shots}/${info.project.name}-2-shadow-edge.png` });
  // Row by row (board y from 176 to 256, clear of a phone's side handles), where the light gives way to the
  // shadow, near where the served edge runs (x = 8·(40 + 0.6·y/8)).
  const top = await onPage(page, 0, 176);
  const bottom = await onPage(page, 0, 256);
  const left = await onPage(page, 8 * (EDGE0 + (SLOPE * 176) / 8) - 40, 0);
  const right = await onPage(page, 8 * (EDGE0 + (SLOPE * 256) / 8) + 40, 0);
  const box = { x: left.x, y: top.y, w: right.x - left.x, h: bottom.y - top.y };
  const img = await pixels(page, box);
  // At two levels of the edge's fade: where the light starts to give way
  // (a staircase's corners stand out there) and where it is nearly gone.
  const stray = async (level) => {
    const points = [];
    for (let row = 0; row < img.h; row += Math.max(1, Math.round(img.k * 2))) {
      const y = box.y + row / img.k;
      const by = 176 + ((y - top.y) / (bottom.y - top.y)) * 80;
      const want = (await onPage(page, 8 * (EDGE0 + (SLOPE * by) / 8), 0)).x;
      const at = (x) => img.lum[row * img.w + Math.max(0, Math.min(img.w - 1, Math.round((x - box.x) * img.k)))];
      const hi = at(want - 30);
      const lo = at(want + 30);
      const mid = lo + (hi - lo) * level;
      let edge = null;
      for (let x = want - 30; x < want + 30; x += 1 / img.k) {
        const a = at(x);
        const b = at(x + 1 / img.k);
        if (a >= mid && b < mid) {
          edge = x + ((a - mid) / Math.max(1e-6, a - b)) / img.k;
          break;
        }
      }
      if (edge !== null && hi - lo > 40) points.push([y, edge]);
    }
    expect(points.length, `the shadow's edge found row by row (level ${level})`).toBeGreaterThan(20);
    // A line through them (x = a·y + b) and how far they stray from it.
    const n = points.length;
    const my = points.reduce((s, p) => s + p[0], 0) / n;
    const mx = points.reduce((s, p) => s + p[1], 0) / n;
    const a = points.reduce((s, p) => s + (p[0] - my) * (p[1] - mx), 0) / points.reduce((s, p) => s + (p[0] - my) ** 2, 0);
    const b = mx - a * my;
    const far = Math.max(...points.map(([y, x]) => Math.abs(x - (a * y + b))));
    console.log(`${info.project.name}, level ${level}: ${n} edge points, slope ${a.toFixed(3)}, farthest ${far.toFixed(2)} px from the line`);
    return far;
  };
  for (const level of [0.2, 0.5, 0.8]) {
    const far = await stray(level);
    expect(far, `the shadow's edge at ${level} of its fade is a straight line, not a staircase (farthest point ${far.toFixed(2)} px off)`).toBeLessThan(1.5);
  }
});
