// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d), on the maintainer's pantano (grid 10):
//
// - I-A. At 50 % a token is about 5 px on the screen. Its 2.5 px ring from
//   each side left one pixel of picture (a grey dot), and selected, its
//   2.5 px box inside the cell met in the middle (a solid accent square, no
//   picture). The rule: the picture stays visible at any zoom. Below 16 px
//   the ring thins to 1 px and the selected box goes outside the cell.
// - I-B. On the board a 10-unit token's face covered the stroke round its
//   cell, 13 units over 10, and its selected box, the cell, cut across the
//   portrait with the ring outside it. The face is the cell, as in Jogar.
//
// The PAINTED pixels are read: a token whose picture is a flat blue, on the
// board and in Jogar, light and dark.

import { test, expect } from "./fixtures.mjs";

const BLUE = [43, 74, 122];
const GRID = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: false, color: "auto", opacity: 0.5, width: 1 });
const NOTE = "# Ana\n\n```statblock\nlayout: cairn-monster\nname: Ana\nhp: 28\nhp_current: 28\n```\n";
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The painted colour at points of the page (a screenshot read back). */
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

/** The theme's accent (`--seal`) as painted. */
const accent = (page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--seal)";
    document.querySelector(".board-token")?.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
  });

const theme = (page, palette, dark) =>
  page.evaluate(
    ([palette, dark]) => {
      const r = document.documentElement;
      if (palette) r.dataset.palette = palette;
      else delete r.dataset.palette;
      r.dataset.theme = dark ? "dark" : "light";
    },
    [palette, dark],
  );

async function open(app, page, grid) {
  await app.open("");
  await page.evaluate(async (rgb) => {
    const c = new OffscreenCanvas(128, 128);
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${rgb.join(",")})`;
    g.fillRect(0, 0, 128, 128);
    window.__harness.core.put("Ana token.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, BLUE);
  await app.writeOutside("Ana.md", NOTE);
  const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 12, y: grid * 9, width: grid, height: grid, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
  const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid) } } };
  await app.writeOutside("Pantano.canvas", JSON.stringify({ nodes: [group, ana], edges: [] }, null, "\t"));
  await app.folderChanged(["Pantano.canvas", "Ana.md", "Ana token.png"], true);
  await app.quickOpen("Pantano");
  await app.boardReady();
  await app.settledView();
}

/** The token's cell on the page, from the board's element. */
const cellOnBoard = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const e = a.getSceneElements().find((x) => x.id === "ana");
    const z = s.zoom.value;
    return { x: (e.x + s.scrollX) * z + s.offsetLeft, y: (e.y + s.scrollY) * z + s.offsetTop, w: e.width * z, h: e.height * z };
  });

/** The picture seen in the middle of the cell (the bluest of the 3 × 3
 *  pixels round its centre), and the accent seen just outside or at the
 *  cell's edge (the most accent-like of a row across it, a fifth down). */
async function marks(page, cell, seal) {
  const cx = cell.x + cell.w / 2;
  const cy = cell.y + cell.h / 2;
  const mid = [];
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) mid.push([cx + dx, cy + dy]);
  const y = cell.y + cell.h * 0.2;
  const across = [-2.8, -2.2, -1.6, -1, -0.4, 0.2, 0.8, 1.4, 2];
  const got = await painted(page, [...mid, ...across.map((d) => [cell.x + d, y])]);
  const pic = got.slice(0, 9).reduce((p, q) => (dist(q, BLUE) < dist(p, BLUE) ? q : p));
  const box = got.slice(9).reduce((p, q) => (dist(q, seal) < dist(p, seal) ? q : p));
  return { pic, box };
}

test.describe("a token small on the screen keeps its picture; on the board its face is its cell", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });

  test("grid 10 at 50 % and 120 %, on the board and in Jogar, light and dark: the picture seen, selected or not; the box in the accent", async ({ app, page }) => {
    const grid = 10;
    await open(app, page, grid);
    const face = '.board-card-slot[data-card="ana"] [data-testid="board-token"]';
    const themes = [
      ["", false, "light"],
      ["slate", true, "slate-dark"],
    ];
    for (const [palette, dark, name] of themes) {
      await theme(page, palette, dark);
      await page.waitForTimeout(200);
      const seal = await accent(page);
      for (const z of [0.5, 1.2]) {
        for (const selected of [false, true]) {
          await page.evaluate(
            ([z, x, y, selected]) => {
              const a = window.__VERSO_TEST__.board;
              const s = a.getAppState();
              a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: selected ? { ana: true } : {} } });
            },
            [z, grid * 12.5, grid * 9.5, selected],
          );
          await page.waitForTimeout(600);
          await expect(page.locator(`${face} .board-token-picture`)).toBeAttached();
          const at = `${name}, board at ${z * 100} %, ${selected ? "selected" : "not selected"}`;
          const cell = await cellOnBoard(page);
          const { pic, box } = await marks(page, cell, seal);
          expect.soft(dist(pic, BLUE), `${at}: the picture in the middle of a ${cell.w.toFixed(0)} px token (${pic})`).toBeLessThan(45);
          if (selected) expect.soft(dist(box, seal), `${at}: the box in the accent ${seal} (${box})`).toBeLessThan(60);
          else expect.soft(dist(box, seal), `${at}: no box (${box})`).toBeGreaterThan(60);
        }
      }
    }
    // Jogar, zoomed by Ctrl and the wheel about the token to each zoom.
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
    await page.getByTestId("board-scene-bar-play").click();
    const stage = page.getByTestId("board-play-stage");
    await expect(stage).toBeVisible();
    const tok = page.locator('[data-testid="board-play-token"][data-token="ana"]');
    await expect(tok).toBeAttached();
    const zoomTo = async (target) => {
      for (let i = 0; i < 80; i++) {
        const z = Number(await stage.getAttribute("data-zoom"));
        if (Math.abs(Math.log(z / target)) < 0.06) return z;
        const b = await tok.boundingBox();
        await page.evaluate(
          ([x, y, dy]) => {
            const el = document.querySelector('[data-testid="board-play-stage"]');
            el.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: dy, deltaMode: 0, ctrlKey: true, bubbles: true, cancelable: true }));
          },
          [b.x + b.width / 2, b.y + b.height / 2, Math.max(-10, Math.min(10, -Math.log(target / z) * 100))],
        );
        await page.waitForTimeout(30);
      }
      return Number(await stage.getAttribute("data-zoom"));
    };
    for (const [palette, dark, name] of themes) {
      await theme(page, palette, dark);
      await page.waitForTimeout(200);
      const seal = await accent(page);
      for (const target of [0.5, 1.2]) {
        await zoomTo(target);
        for (const selected of [false, true]) {
          if (selected) await tok.focus();
          else if ((await tok.getAttribute("aria-pressed")) === "true") await page.keyboard.press("Escape");
          await page.waitForTimeout(500);
          await expect(tok).toHaveAttribute("aria-pressed", selected ? "true" : "false");
          const tb = await tok.boundingBox();
          const at = `${name}, Jogar at ${target * 100} %, ${selected ? "selected" : "not selected"}`;
          const { pic, box } = await marks(page, { x: tb.x, y: tb.y, w: tb.width, h: tb.height }, seal);
          expect.soft(dist(pic, BLUE), `${at}: the picture in the middle of a ${tb.width.toFixed(0)} px token (${pic})`).toBeLessThan(45);
          if (selected) expect.soft(dist(box, seal), `${at}: the box in the accent ${seal} (${box})`).toBeLessThan(60);
          else expect.soft(dist(box, seal), `${at}: no box (${box})`).toBeGreaterThan(60);
        }
      }
    }
  });

  test("grid 10 at 300 % and 1800 % on the board: the face is the cell, the selected box round it, the ring inside it", async ({ app, page }) => {
    const grid = 10;
    await open(app, page, grid);
    const face = page.locator('.board-card-slot[data-card="ana"] [data-testid="board-token"]');
    for (const z of [3, 18]) {
      await page.evaluate(
        ([z, x, y]) => {
          const a = window.__VERSO_TEST__.board;
          const s = a.getAppState();
          a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: { ana: true } } });
        },
        [z, grid * 12.5, grid * 9.5],
      );
      await page.waitForTimeout(700);
      const cell = await cellOnBoard(page);
      const f = await face.boundingBox();
      const at = `board at ${z * 100} %`;
      expect.soft(Math.abs(f.width - cell.w), `${at}: the face ${f.width.toFixed(1)} px over a ${cell.w.toFixed(1)} px cell`).toBeLessThanOrEqual(1);
      expect.soft(Math.abs(f.x - cell.x), `${at}: the face at the cell's left (${f.x.toFixed(1)} / ${cell.x.toFixed(1)})`).toBeLessThanOrEqual(1);
      expect.soft(Math.abs(f.y - cell.y), `${at}: the face at the cell's top (${f.y.toFixed(1)} / ${cell.y.toFixed(1)})`).toBeLessThanOrEqual(1);
      // Painted: halfway up the cell's left side, 1 px in, the box (the
      // accent); 6 px further in, past the box and the ring, the picture.
      const seal = await accent(page);
      const [edge, inner] = await painted(page, [
        [cell.x + 1, cell.y + cell.h / 2],
        [cell.x + 8, cell.y + cell.h / 2],
      ]);
      expect.soft(dist(edge, seal), `${at}: the box at the cell's edge (${edge})`).toBeLessThan(60);
      expect.soft(dist(inner, BLUE), `${at}: the picture just inside the box and the ring (${inner})`).toBeLessThan(45);
      // Never laid out smaller than it is seen and stretched (the gate: a
      // portrait coarse while dragged at a high zoom, WebKit drawing a
      // moving layer from its pixels as laid out).
      const laid = await page.locator('.board-card-slot[data-card="ana"] .board-card-box').evaluate((e) => e.offsetWidth);
      expect.soft(laid, `${at}: the face laid out ${laid} px wide, seen ${f.width.toFixed(0)} px`).toBeGreaterThanOrEqual(Math.floor(f.width) - 1);
    }
  });
});
