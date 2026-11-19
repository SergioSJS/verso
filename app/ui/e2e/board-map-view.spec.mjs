// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The triage of 2026-11-19, item 5.
//
// 5. "The map off its walls at a high zoom": the real Mac app's web view
//    painted the wrong pixels of a map laid out whole at 1400 % and past.
//    The map is now drawn for the view only, into a canvas no larger than
//    the view (pictureCut.ts). At 300, 800 and 1800 % on the board, and
//    300, 800 and 1600 % in Jogar: the canvas is no larger than the view,
//    the <img> is not painted, and the canvas's pixels — and the page's,
//    from a screenshot — are the source picture's at the camera's
//    transform. The picture is a mosaic of 8-px blocks each of its own
//    colour, so a shift of one block fails. (The harness's WebKit never
//    showed the fault: the real app is the judge, by
//    ~/.cache/verso-kit/zoom-check/.)
// (Item 2, the token's face on a fine grid: board-token-ring.spec.mjs.)

import { test, expect } from "./fixtures.mjs";

const PW = 2048;
const PH = 1536;
const BLOCK = 8;
const GRID = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 });
const PATH = "Mosaico.canvas";

/** The colour of the block at (bx, by): far from its neighbours'. */
const colourOf = (bx, by) => [(bx * 37 + 11) % 256, (by * 53 + 29) % 256, (bx * 11 + by * 7 + 101) % 256];

async function putMosaic(page) {
  await page.evaluate(
    async ([w, h, b, src]) => {
      const colourOf = new Function(`return ${src}`)();
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext("2d");
      for (let by = 0; by < h / b; by++)
        for (let bx = 0; bx < w / b; bx++) {
          const [r, gg, bb] = colourOf(bx, by);
          g.fillStyle = `rgb(${r},${gg},${bb})`;
          g.fillRect(bx * b, by * b, b, b);
        }
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      window.__harness.core.put("Mosaico.png", bytes);
    },
    [PW, PH, BLOCK, colourOf.toString()],
  );
}

function layout(nodes) {
  return JSON.stringify({ nodes, edges: [] }, null, "\t");
}

async function openMosaic(app, page, grid = 64, extra = []) {
  await app.open("");
  await putMosaic(page);
  const group = { id: "cena", type: "group", label: "Mosaico", x: 0, y: 0, width: PW, height: PH, verso: { scene: { version: 1, grid: GRID(grid), map: "mapa" } } };
  const map = { id: "mapa", type: "file", file: "Mosaico.png", x: 0, y: 0, width: PW, height: PH };
  await app.writeOutside(PATH, layout([group, map, ...extra]));
  await app.folderChanged([PATH, "Mosaico.png"], true);
  await app.quickOpen("Mosaico");
  await app.boardReady();
  await app.settledView();
}

/** Points of the picture, at the middle of blocks, spread over what the
 *  view shows round (cx, cy), for a zoom `z` and a view w × h. */
function samples(cx, cy, z, w, h) {
  const out = [];
  for (const fx of [-0.35, -0.1, 0.15, 0.4])
    for (const fy of [-0.35, 0, 0.3]) {
      const x = cx + (fx * w) / z;
      const y = cy + (fy * h) / z;
      const bx = Math.max(0, Math.min(PW / BLOCK - 1, Math.floor(x / BLOCK)));
      const by = Math.max(0, Math.min(PH / BLOCK - 1, Math.floor(y / BLOCK)));
      out.push({ x: bx * BLOCK + BLOCK / 2, y: by * BLOCK + BLOCK / 2, want: colourOf(bx, by) });
    }
  return out;
}

/** The colours under page points, from a screenshot of `box`. */
async function onScreen(page, box, points) {
  const png = (await page.screenshot({ clip: box })).toString("base64");
  return page.evaluate(
    async ([png, box, points]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const k = img.width / box.width;
      return points.map((p) => Array.from(g.getImageData(Math.floor((p.x - box.x) * k), Math.floor((p.y - box.y) * k), 1, 1).data.slice(0, 3)));
    },
    [png, box, points],
  );
}

/** The canvas's own pixels under page points. */
function inCanvas(page, selector, points) {
  return page.evaluate(
    ([sel, points]) => {
      const c = document.querySelector(sel);
      const r = c.getBoundingClientRect();
      const g = c.getContext("2d");
      return points.map((p) => Array.from(g.getImageData(Math.floor(((p.x - r.left) * c.width) / r.width), Math.floor(((p.y - r.top) * c.height) / r.height), 1, 1).data.slice(0, 3)));
    },
    [selector, points],
  );
}

/** Only the points clear of the board's floating bars and their shadows. */
async function clear(page, pts, toPage, area) {
  const on = await Promise.all(pts.map((p) => toPage(p.x, p.y)));
  const keep = on.map((q) => q.x > area.x + 24 && q.x < area.x + area.width - 24 && q.y > area.y + 100 && q.y < area.y + area.height - 80);
  return { pts: pts.filter((_, i) => keep[i]), onPage: on.filter((_, i) => keep[i]) };
}

const near = (a, b, tol = 10) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

function expectColours(got, pts, what) {
  const bad = pts.map((p, i) => ({ at: [p.x, p.y], want: p.want, got: got[i] })).filter((q) => !near(q.got, q.want));
  expect(bad, `${what}: the picture's pixels where the camera has them`).toEqual([]);
}

test.describe("the map drawn for the view", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "the desktop's engines; the zooms are the board's");
  });

  test("on the board, at 300, 800 and 1800 %: a canvas no larger than the view, the source's pixels where the camera has them", async ({ app, page }) => {
    await openMosaic(app, page);
    const canvas = page.locator(".board-canvas").first();
    const cx = 700;
    const cy = 500;
    for (const z of [3, 8, 18]) {
      await page.evaluate(
        ([z, cx, cy]) => {
          const a = window.__VERSO_TEST__.board;
          const s = a.getAppState();
          a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - cx, scrollY: s.height / (2 * z) - cy, selectedElementIds: {} } });
        },
        [z, cx, cy],
      );
      await page.waitForTimeout(700);
      const view = await app.view();
      const slot = page.locator('.board-card-slot[data-card="mapa"]');
      const pic = slot.locator('[data-testid="board-pic-view"]');
      await expect(pic, `${z * 100} %: drawn for the view`).toBeVisible();
      // The <img> kept, not painted.
      expect(await slot.locator(".board-card-image > img").first().evaluate((i) => getComputedStyle(i).visibility)).toBe("hidden");
      // No larger than the view (a step of the backing over it).
      const box = await pic.boundingBox();
      const area = await canvas.boundingBox();
      expect(box.width, `${z * 100} %: the canvas's width`).toBeLessThanOrEqual(area.width + 64);
      expect(box.height, `${z * 100} %: the canvas's height`).toBeLessThanOrEqual(area.height + 64);
      const size = await pic.evaluate((c) => [c.width, c.height]);
      expect(size[0]).toBeLessThanOrEqual(Math.ceil((view.width * (await page.evaluate(() => devicePixelRatio))) / 64) * 64);
      // Its pixels, and the page's.
      const { pts, onPage } = await clear(page, samples(cx, cy, z, view.width, view.height), (x, y) => app.toPage(x, y), area);
      expect(pts.length).toBeGreaterThan(6);
      expectColours(await inCanvas(page, '.board-card-slot[data-card="mapa"] [data-testid="board-pic-view"]', onPage), pts, `board ${z * 100} %, the canvas`);
      expectColours(await onScreen(page, area, onPage), pts, `board ${z * 100} %, the screen`);
    }
    // A pan at 1800 %: drawn again, cheaply, and still in place.
    const times = [];
    for (let i = 0; i < 12; i++) {
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { scrollX: s.scrollX - 9, scrollY: s.scrollY - 5 } });
      });
      await page.waitForTimeout(40);
      times.push(Number(await page.locator('.board-card-slot[data-card="mapa"] [data-testid="board-pic-view"]').getAttribute("data-draw-ms")));
    }
    const view = await app.view();
    const mid = { x: -view.scrollX + view.width / 2 / view.zoom, y: -view.scrollY + view.height / 2 / view.zoom };
    const area = await canvas.boundingBox();
    const { pts, onPage } = await clear(page, samples(mid.x, mid.y, view.zoom, view.width, view.height), (x, y) => app.toPage(x, y), area);
    expect(pts.length).toBeGreaterThan(6);
    expectColours(await onScreen(page, area, onPage), pts, "board 1800 %, panned");
    times.sort((a, b) => a - b);
    console.log(`board pan at 1800 %: draw ms median ${times[times.length >> 1]}, max ${times[times.length - 1]}`);
    expect(times[times.length >> 1]).toBeLessThan(16);
  });

  test("in Jogar, at 300, 800 and 1600 %: the same", async ({ app, page }) => {
    await openMosaic(app, page);
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.getByTestId("board-play-map-view")).toBeVisible();
    const stage = page.getByTestId("board-play-stage");
    const cam = async () => {
      const z = Number(await stage.getAttribute("data-zoom"));
      const [x, y] = (await stage.getAttribute("data-scroll")).split(",").map(Number);
      return { z, x, y };
    };
    const onStage = async (bx, by) => {
      const c = await cam();
      const r = await stage.boundingBox();
      return { x: r.x + (bx + c.x) * c.z, y: r.y + (by + c.y) * c.z };
    };
    const cx = 700;
    const cy = 500;
    for (const target of [3, 8, 16]) {
      await page.keyboard.down("Control");
      for (let i = 0; i < 80; i++) {
        const c = await cam();
        if (Math.abs(Math.log(c.z / target)) < 0.12) break;
        const p = await onStage(cx, cy);
        await page.mouse.move(p.x, p.y);
        await page.mouse.wheel(0, c.z < target ? -120 : 120);
        await page.waitForTimeout(30);
      }
      await page.keyboard.up("Control");
      await page.waitForTimeout(400);
      const c = await cam();
      const r = await stage.boundingBox();
      const view = page.getByTestId("board-play-map-view");
      await expect(view).toBeVisible();
      expect(await page.getByTestId("board-play-map").evaluate((i) => getComputedStyle(i).visibility)).toBe("hidden");
      const box = await view.boundingBox();
      expect(box.width, `Jogar ${Math.round(c.z * 100)} %: the canvas's width`).toBeLessThanOrEqual(r.width + 64);
      expect(box.height, `Jogar ${Math.round(c.z * 100)} %: the canvas's height`).toBeLessThanOrEqual(r.height + 64);
      // About the point zoomed at, wherever the wheel left it.
      const mid = { x: -c.x + r.width / 2 / c.z, y: -c.y + r.height / 2 / c.z };
      const { pts, onPage } = await clear(page, samples(mid.x, mid.y, c.z, r.width, r.height), onStage, r);
      expect(pts.length).toBeGreaterThan(6);
      expectColours(await inCanvas(page, '[data-testid="board-play-map-view"]', onPage), pts, `Jogar ${Math.round(c.z * 100)} %, the canvas`);
      // The screen, under the grid's canvas: only points off its lines (a
      // block's middle is never on a 64-unit line).
      expectColours(await onScreen(page, r, onPage), pts, `Jogar ${Math.round(c.z * 100)} %, the screen`);
      console.log(`Jogar ${Math.round(c.z * 100)} %: map draw ${await view.getAttribute("data-draw-ms")} ms, grid draw ${await page.getByTestId("board-play-grid").getAttribute("data-draw-ms")} ms`);
    }
  });
});
