// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d): a token dragged across a wall was drawn UNDER
// the wall's line and the sight's shade while it was held (on the board,
// c-023-L-board-cripta-300.png frame 4; in Jogar, c-069 frame 4). A held
// token is drawn above them. The PAINTED pixels in the middle of the held
// token are read: its picture (a flat blue), not a wall's line crossing
// it (on the board drawn on the scene's own canvas with the sight's shade;
// in Jogar on the walls' canvas).

import { test, expect } from "./fixtures.mjs";

const G = 64;
const BLUE = [43, 74, 122];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const NOTE = "# Ana\n\n```statblock\nlayout: cairn-monster\nname: Ana\nhp: 28\nhp_current: 28\n```\n";

async function painted(page, points) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return points.map(([x, y]) => Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)));
    },
    { png, points },
  );
}

async function open(app, page, scene) {
  await app.open("");
  await page.evaluate(async (rgb) => {
    const c = new OffscreenCanvas(128, 128);
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${rgb.join(",")})`;
    g.fillRect(0, 0, 128, 128);
    window.__harness.core.put("Ana token.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, BLUE);
  await app.writeOutside("Ana.md", NOTE);
  const ana = { id: "ana", type: "file", file: "Ana.md", x: G * 10, y: G * 8, width: G, height: G, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene } };
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes: [group, ana], edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Ana.md", "Ana token.png"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
}

/** The bluest and the least blue of a row of pixels across the middle of
 *  `b` (the held token's box on the page): all its picture. */
async function across(page, b) {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const xs = [-6, -4, -2, -1, 0, 1, 2, 4, 6];
  const got = await painted(page, xs.map((d) => [cx + d, cy]));
  return got.reduce((p, q) => (dist(q, BLUE) > dist(p, BLUE) ? q : p));
}

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and a mouse");
});

test("on the board, a held token is drawn over a wall's line (the scene's canvas: walls and sight)", async ({ app, page }) => {
  const grid = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: false, color: "auto", opacity: 0.5, width: 1 };
  const walls = { version: 1, segments: [{ id: "parede", line: [G * 11, 0, G * 11, G * 18] }] };
  await open(app, page, { version: 1, grid, walls });
  await page.evaluate((G) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - G * 10.5, scrollY: s.height / 2 - G * 8.5, selectedElementIds: {} } });
  }, G);
  await page.waitForTimeout(500);
  const c = await app.centerOf("ana");
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  // Half a cell right: the wall's line under its middle.
  for (let i = 1; i <= 8; i++) await page.mouse.move(c.x + (G / 2) * (i / 8), c.y, { steps: 1 });
  await page.waitForTimeout(400);
  const moved = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "ana").x);
  expect(moved, "the token is being dragged").toBeGreaterThan(G * 10 + 8);
  const face = page.locator('[data-testid="board-token"][data-token="ana"]').last();
  const b = await face.boundingBox();
  const worst = await across(page, b);
  await page.mouse.up();
  expect(dist(worst, BLUE), `the held token's middle is its picture, no wall over it (${worst})`).toBeLessThan(45);
});

test("in Jogar, a held token is drawn over a wall's line", async ({ app, page }) => {
  const grid = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: false, color: "auto", opacity: 0.5, width: 1 };
  const walls = { version: 1, segments: [{ id: "parede", line: [G * 11, 0, G * 11, G * 18] }] };
  await open(app, page, { version: 1, grid, walls });
  await page.getByTestId("board-scene-bar-play").click();
  const tok = page.locator('[data-testid="board-play-token"][data-token="ana"]');
  await expect(tok).toBeVisible();
  await page.waitForTimeout(500);
  const t = await tok.boundingBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  await page.mouse.down();
  // Half a cell right: the wall's line under the token's middle.
  for (let i = 1; i <= 8; i++) await page.mouse.move(t.x + t.width / 2 + (t.width / 2) * (i / 8), t.y + t.height / 2, { steps: 1 });
  await page.waitForTimeout(400);
  await expect(tok).toHaveClass(/is-dragged/);
  const b = await tok.boundingBox();
  const worst = await across(page, b);
  await page.mouse.up();
  expect(dist(worst, BLUE), `the held token's middle is its picture, no wall over it (${worst})`).toBeLessThan(45);
});
