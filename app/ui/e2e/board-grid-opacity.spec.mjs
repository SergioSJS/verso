// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid's opacity is the line's, linear, and zero is zero (the
// maintainer, 2026-11-19: "zero é zero"; at its lowest the slider still
// drew a clear grid). The slider stopped at 10 %, the reading of the file
// raised anything under 10 % to it, and `auto` lifted the line to the
// opacity that kept 3:1 against the map whatever the slider said. Here the
// PAINTED pixels across the grid's lines are read over a flat map, on the
// board and in Jogar: at 0 no pixel of a line differs from the map; at
// 35 % and 100 % the line is the ink blended over the map at that opacity.
// Shots to e2e/results/grid-opacity when run in Docker.

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const OUT = existsSync("/out/e2e") ? "/out/e2e/grid-opacity" : null;
// A dark map: `auto` draws white over it.
const MAP = [40, 60, 40];
const SIZE = 50;
const grid = (opacity) => ({ type: "square", size: SIZE, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity, width: 1 });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The white ink at `a` over the map, as the browser blends it (sRGB). */
const blend = (a) => MAP.map((c) => c + a * (255 - c));

/** The board file as Obsidian lays it out (tabs; a flat object on one
 *  line): a file laid out otherwise asks, at the first write, to be
 *  written whole in Obsidian's layout, and that dialog would cover the
 *  pixels read here. */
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

async function open(app, page, opacity) {
  await app.open("");
  await page.evaluate(async (rgb) => {
    const c = new OffscreenCanvas(256, 256);
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${rgb.join(",")})`;
    g.fillRect(0, 0, 256, 256);
    window.__harness.core.put("Mapa.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, MAP);
  const map = { id: "mapa", type: "file", file: "Mapa.png", x: 0, y: 0, width: SIZE * 16, height: SIZE * 12 };
  const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: SIZE * 16, height: SIZE * 12, verso: { scene: { version: 1, grid: grid(opacity), map: "mapa" } } };
  await app.writeOutside("Pantano.canvas", layout({ nodes: [group, map], edges: [] }));
  await app.folderChanged(["Pantano.canvas", "Mapa.png"], true);
  await app.quickOpen("Pantano");
  await app.boardReady();
  await app.settledView();
}

/** The pixels across the grid's lines in a box of the page: on each of a
 *  few rows, every pixel from `x0` to `x1`; the one farthest from the map
 *  on each row (the line's). */
async function across(page, box) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, box }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      const out = [];
      for (let i = 1; i <= 5; i++) {
        const y = Math.floor((box.y + (box.h * i) / 6) * k);
        const row = g.getImageData(Math.floor(box.x * k), y, Math.floor(box.w * k), 1).data;
        const px = [];
        for (let j = 0; j + 3 < row.length; j += 4) px.push([row[j], row[j + 1], row[j + 2]]);
        out.push(px);
      }
      return out;
    },
    { png, box },
  );
}

const farthest = (rows, from) => rows.map((px) => px.reduce((p, q) => (dist(q, from) > dist(p, from) ? q : p)));

test.describe("the grid's opacity: linear, and zero draws nothing", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  for (const opacity of [0, 0.35, 1]) {
    test(`at ${opacity * 100} %, on the board and in Jogar`, async ({ app, page }, info) => {
      await open(app, page, opacity);
      // The board at 100 %, the scene's middle in view.
      await page.evaluate(([x, y]) => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - x, scrollY: s.height / 2 - y, selectedElementIds: {} } });
      }, [SIZE * 8, SIZE * 6]);
      await page.waitForTimeout(700);
      const v = await app.view();
      // Three cells across from the scene's middle (a line or two inside it).
      const box = { x: v.left + (SIZE * 6.6 + v.scrollX) * v.zoom, y: v.top + (SIZE * 4.6 + v.scrollY) * v.zoom, w: SIZE * 2.8 * v.zoom, h: SIZE * 2.8 * v.zoom };
      if (OUT) {
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({ path: `${OUT}/${info.project.name}-board-${opacity * 100}.png`, clip: { x: box.x - 40, y: box.y - 40, width: box.w + 80, height: box.h + 80 } });
      }
      const lines = farthest(await across(page, box), MAP);
      for (const px of lines) {
        if (opacity === 0) expect.soft(dist(px, MAP), `board at 0 %: no line, the map (${px})`).toBeLessThan(4);
        else expect.soft(dist(px, blend(opacity)), `board at ${opacity * 100} %: the line the ink at ${opacity * 100} % (${px}, expected ${blend(opacity).map(Math.round)})`).toBeLessThan(14);
      }

      await page.getByTestId("board-scene-bar-play").click();
      const stage = page.getByTestId("board-play-stage");
      await expect(stage).toBeVisible();
      await page.waitForTimeout(700);
      // The stage's camera: the scene's middle on the page, a cell's side.
      const s = await page.getByTestId("board-play-grid").boundingBox();
      const z = Number(await stage.getAttribute("data-zoom"));
      const cell = SIZE * z;
      expect(cell, "Jogar shows cells wide enough to read").toBeGreaterThan(12);
      const pbox = { x: s.x + s.width / 2 - cell * 1.4, y: s.y + s.height / 2 - cell * 1.4, w: cell * 2.8, h: cell * 2.8 };
      if (OUT) await page.screenshot({ path: `${OUT}/${info.project.name}-jogar-${opacity * 100}.png`, clip: { x: pbox.x - 40, y: pbox.y - 40, width: pbox.w + 80, height: pbox.h + 80 } });
      const plines = farthest(await across(page, pbox), MAP);
      for (const px of plines) {
        if (opacity === 0) expect.soft(dist(px, MAP), `Jogar at 0 %: no line, the map (${px})`).toBeLessThan(4);
        else expect.soft(dist(px, blend(opacity)), `Jogar at ${opacity * 100} %: the line the ink at ${opacity * 100} % (${px}, expected ${blend(opacity).map(Math.round)})`).toBeLessThan(14);
      }
    });
  }

  test("the slider reaches 0", async ({ app, page }) => {
    await open(app, page, 0.35);
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play-stage")).toBeVisible();
    // Jogar's Grade opens the grid aligner on the board, and comes back after.
    await page.getByTestId("board-play-grid-settings").click();
    const slider = page.getByTestId("board-grid-opacity");
    await expect(slider).toBeVisible();
    expect(await slider.getAttribute("min")).toBe("0");
    await page.getByTestId("board-grid-cancel").click();
    await expect(page.getByTestId("board-play-stage")).toBeVisible();
  });
});
