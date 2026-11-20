// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's ring and its selection box at EVERY frame of a move (the
// maintainer's shots of 2026-11-19, 32.png and 33.png: board "Sem título",
// the pantano scene, grid 10, Jogar; while Ana moved, a round band of the
// theme's accent about 10 px thick stood round her portrait, the token with
// it twice her width). The ring spec (board-token-ring.spec.mjs) sampled
// still tokens only. Here the PAINTED pixels are read on a token with a
// picture (a flat blue) over a flat green map, the token selected: still,
// mid-drag (the pointer held), mid-glide of a key's step, and on a move
// another viewer made; on the board and in Jogar; at grid 10 and grid 64;
// at 50, 300 and 1800 % (grid 64 at 1800 % is larger than the window).
// At every one:
//
// - just inside the face's rim the ring's neutral colour, a few pixels in
//   the picture again (the ring about 2.5 px);
// - at the cell's edge the square box in the theme's accent, a few pixels
//   in no accent (about 2.5 px);
// - outside the face, nothing in the accent, out to most of a token's
//   width (the band of the shot), and the map right outside the rim.
//
// Shots to e2e/results/ring-moving when run in Docker (scripts/check-e2e.sh).

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const OUT = existsSync("/out/e2e") ? "/out/e2e/ring-moving" : null;
const BLUE = [43, 74, 122];
const GREEN = [70, 120, 60];
// No lines: what lies round the token is the map's flat green.
const GRID = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: false, color: "auto", opacity: 0.5, width: 1 });
const NOTE = "# Ana\n\n```statblock\nlayout: cairn-monster\nname: Ana\nhp: 28\nhp_current: 28\n```\n";
const ACROSS = [0.3, 1.2, 2.1, 3, 3.9, 4.8, 5.7];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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

async function open(app, page, grid) {
  await app.open("");
  await page.evaluate(
    async ([blue, green]) => {
      const flat = async (rgb, w) => {
        const c = new OffscreenCanvas(w, w);
        const g = c.getContext("2d");
        g.fillStyle = `rgb(${rgb.join(",")})`;
        g.fillRect(0, 0, w, w);
        return new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      };
      window.__harness.core.put("Ana token.png", await flat(blue, 128));
      window.__harness.core.put("Mapa.png", await flat(green, 256));
    },
    [BLUE, GREEN],
  );
  await app.writeOutside("Ana.md", NOTE);
  const ana = { id: "ana", type: "file", file: "Ana.md", x: grid * 10, y: grid * 8, width: grid, height: grid, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
  const map = { id: "mapa", type: "file", file: "Mapa.png", x: 0, y: 0, width: grid * 24, height: grid * 18 };
  const group = { id: "cena", type: "group", label: "Pantano", x: 0, y: 0, width: grid * 24, height: grid * 18, verso: { scene: { version: 1, grid: GRID(grid), map: "mapa" } } };
  await app.writeOutside("Pantano.canvas", layout({ nodes: [group, map, ana], edges: [] }));
  await app.folderChanged(["Pantano.canvas", "Ana.md", "Ana token.png", "Mapa.png"], true);
  await app.quickOpen("Pantano");
  await app.boardReady();
  await app.settledView();
}

/** The painted colour at points of the page (a screenshot read back);
 *  `points` a function of the face's box, read just before and just after
 *  the shot and averaged (a token mid-glide moves while it is taken). */
async function painted(page, face, points) {
  const b0 = await page.locator(face).boundingBox();
  const shot = await page.screenshot();
  const b1 = await page.locator(face).boundingBox();
  const b = { x: (b0.x + b1.x) / 2, y: (b0.y + b1.y) / 2, width: (b0.width + b1.width) / 2, height: (b0.height + b1.height) / 2 };
  return { b, px: await read(page, shot, points(b)) };
}

async function read(page, shot, points) {
  const png = shot.toString("base64");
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
      return points.map(([x, y]) => (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight ? null : Array.from(g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3))));
    },
    { png, points },
  );
}

/** The theme's accent (`--seal`) as painted: resolved through a canvas. */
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

/** What is painted round the token: `face` its face's selector, `cell` its
 *  cell on the page. Up the two upper diagonals (no plate there, and the
 *  HUD's buttons stand beside and above), the ring, the picture inside it,
 *  and outside the face out to most of its width; beside the cell's top
 *  left corner the box across its width and 6 px in. */
async function check(page, face, cellOf, seal, where) {
  // The cell as it stands against the face (the face covers the stroke
  // round the cell on the board): read once, moved with the face.
  const f0 = await page.locator(face).boundingBox();
  expect(f0, `${where}: the token is drawn`).not.toBeNull();
  // Jogar draws the face over its cell exactly (`cellOf` null).
  const c0 = (await cellOf()) ?? { x: f0.x, y: f0.y, w: f0.width, h: f0.height };
  const off = { x: c0.x - f0.x, y: c0.y - f0.y, w: c0.w, h: c0.h };
  const r = f0.width / 2;
  // Past the cell's corner (its box's own accent is there) out to most of
  // the token's width.
  // (A token under 16 px has its box outside its cell, 2.5 px: the gate of
  // 2026-11-19 (d), token.css; past that box's outer corner.)
  const corner = (c0.w / 2 + (c0.w < 16 ? 2.5 : 0)) * Math.SQRT2 - r;
  const outside = [];
  for (let d = Math.max(2, corner + 3); d <= Math.max(corner + 8, f0.width * 0.8); d += Math.max(1.5, f0.width / 40)) outside.push(d);
  // Between the rim and the box's inner corner (where a ring drawn wider
  // than the face would show), the map alone.
  // (6 px short of the box: a token mid-glide moves while it is shot.)
  const inner = (Math.min(c0.w, c0.h) / 2 - 6) * Math.SQRT2 - r;
  const near = [];
  for (let d = 2; d <= inner; d += 1.5) near.push(d);
  const { b, px: got } = await painted(page, face, (b) => {
    const c = [b.x + r, b.y + r];
    // A point `d` px from the rim along a diagonal up (sx -1 left, +1
    // right); d < 0 is inside.
    const diag = (sx, d) => [c[0] + sx * (r + d) * Math.SQRT1_2, c[1] - (r + d) * Math.SQRT1_2];
    const cell = { x: b.x + off.x, y: b.y + off.y };
    const y = cell.y + off.h * 0.2;
    const rim = [0.8, 1.3, 1.8].map((d) => diag(1, -d));
    // The box read across 6 px from the cell's edge (its 2.5 px, and a
    // token mid-glide moving a few px while it is shot), and 10 px in.
    return [...rim, diag(1, -5), [cell.x + 10, y], ...ACROSS.map((d) => [cell.x + d, y]), ...near.flatMap((d) => [diag(-1, d), diag(1, d)]), ...outside.flatMap((d) => [diag(-1, d), diag(1, d)])];
  });
  const edge = got.slice(0, 3).reduce((p, q) => (dist(q, BLUE) > dist(p, BLUE) ? q : p));
  const [deep, inside] = got.slice(3, 5);
  const k = 5 + ACROSS.length;
  const box = got.slice(5, k).filter(Boolean).reduce((p, q) => (dist(q, seal) < dist(p, seal) ? q : p));
  const mapped = got.slice(k, k + near.length * 2);
  const far = got.slice(k + near.length * 2);
  const at = `${where}, the token ${b.width.toFixed(0)} px`;
  // Round the face, out to most of its width: no accent (the shot's band).
  far.forEach((px, i) => {
    if (px) expect.soft(dist(px, seal), `${at}: nothing in the accent ${outside[i >> 1].toFixed(1)} px outside the rim (${px})`).toBeGreaterThan(60);
  });
  // Right outside the rim, inside the cell's box: the map, no ring drawn
  // wider than the face.
  mapped.forEach((px, i) => {
    if (px) expect.soft(dist(px, GREEN), `${at}: the map ${near[i >> 1].toFixed(1)} px outside the rim (${px})`).toBeLessThan(50);
  });
  if (b.width >= 24) {
    expect.soft(dist(deep, BLUE), `${at}: inside the ring the picture (${deep})`).toBeLessThan(40);
    expect.soft(dist(edge, BLUE), `${at}: the ring painted over the picture (${edge})`).toBeGreaterThan(60);
    expect.soft(dist(box, seal), `${at}: the square box in the theme's accent ${seal} (${box})`).toBeLessThan(60);
    expect.soft(dist(inside, seal), `${at}: the box no wider than a few px (${inside})`).toBeGreaterThan(60);
  }
}

/** The page's clock (held) run on until the token `tok` has left its box
 *  `from` along `axis` but not reached the next cell: mid-glide. */
async function midway(page, tok, from, axis) {
  const side = axis === "x" ? from.width : from.height;
  for (let i = 0; i < 60; i++) {
    await page.clock.runFor(150);
    const b = await tok.boundingBox();
    const d = Math.abs(b[axis] - from[axis]);
    if (d > Math.max(0.5, side * 0.08) && d < side * 0.92) return true;
    if (d >= side * 0.92) return false;
  }
  return false;
}

const shot = async (page, face, name, info) => {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  const b = await page.locator(face).boundingBox();
  if (!b) return;
  const w = Math.min(Math.max(b.width * 3, 160), 640);
  await page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, clip: { x: Math.max(0, b.x + b.width / 2 - w / 2), y: Math.max(0, b.y + b.height / 2 - w / 2), width: w, height: w } });
};

/** The board's camera at `z`, centred on the board's point `x`, `y`. */
const look = (page, z, x, y, selected) =>
  page.evaluate(
    ([z, x, y, selected]) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: selected ? { ana: true } : {} } });
    },
    [z, x, y, selected],
  );

/** Ana moved by another viewer, as the room brings it in: `dx`, `dy` cells. */
const remote = (page, dx, dy) =>
  page.evaluate(
    ([dx, dy]) => {
      const api = window.__VERSO_TEST__.board;
      api.updateScene({ elements: api.getSceneElements().map((e) => (e.id === "ana" ? { ...e, x: e.x + dx * e.width, y: e.y + dy * e.height, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
    },
    [dx, dy],
  );

const ZOOMS = { 10: [0.5, 3, 18], 64: [0.5, 3] };

test.describe("a token's ring and selection box at every frame of a move", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
  });
  for (const grid of [10, 64]) {
    test(`grid ${grid}: still, mid-drag, a key's step and another viewer's move, on the board and in Jogar`, async ({ app, page }, info) => {
      test.setTimeout(300_000);
      await open(app, page, grid);
      const seal = await accent(page);
      expect(dist(seal, BLUE), "the accent told apart from the picture").toBeGreaterThan(60);
      expect(dist(seal, GREEN), "the accent told apart from the map").toBeGreaterThan(60);
      const face = '.board-card-slot[data-card="ana"] [data-testid="board-token"]';
      const cellOnBoard = () =>
        page.evaluate(() => {
          const a = window.__VERSO_TEST__.board;
          const s = a.getAppState();
          const e = a.getSceneElements().find((x) => x.id === "ana");
          const z = s.zoom.value;
          return { x: (e.x + s.scrollX) * z + s.offsetLeft, y: (e.y + s.scrollY) * z + s.offsetTop, w: e.width * z, h: e.height * z };
        });
      const anaAt = async () => (await app.scene()).find((e) => e.id === "ana");

      // The board (Preparar): a key's step and a remote move are drawn at
      // once; a drag under the pointer.
      for (const z of ZOOMS[grid]) {
        const was = await anaAt();
        await look(page, z, was.x + grid / 2, was.y + grid / 2, true);
        await page.waitForTimeout(600);
        await expect(page.locator(`${face} .board-token-picture`)).toBeVisible();
        const tag = `board, grid ${grid}, ${z * 100} %`;
        await check(page, face, cellOnBoard, seal, `${tag}, still`);
        await shot(page, face, `board-g${grid}-${z * 100}-still`, info);

        const c = await app.centerOf("ana");
        const side = grid * z;
        await page.mouse.move(c.x, c.y);
        await page.mouse.down();
        await page.mouse.move(c.x + side * 0.7, c.y + side * 0.2, { steps: 6 });
        await page.waitForTimeout(250);
        await check(page, face, cellOnBoard, seal, `${tag}, mid-drag`);
        await shot(page, face, `board-g${grid}-${z * 100}-drag`, info);
        await page.mouse.move(c.x + side, c.y, { steps: 3 });
        await page.mouse.up();
        await page.waitForTimeout(400);

        await page.keyboard.press("ArrowLeft");
        await page.waitForTimeout(120);
        await check(page, face, cellOnBoard, seal, `${tag}, a key's step`);
        await page.waitForTimeout(300);

        await remote(page, 0, 1);
        await page.waitForTimeout(300);
        await check(page, face, cellOnBoard, seal, `${tag}, another viewer's move`);
        await shot(page, face, `board-g${grid}-${z * 100}-remote`, info);
        await remote(page, 0, -1);
        await page.waitForTimeout(300);
      }

      // Jogar: the token selected (focused), at each zoom by Ctrl and the
      // wheel about it; a key's step and a remote move glide (made long
      // here, glide.ts `glideMs`, so that a frame mid-glide is shot).
      await look(page, 1, (await anaAt()).x, (await anaAt()).y, false);
      await page.getByTestId("board-scene-bar-play").click();
      const stage = page.getByTestId("board-play-stage");
      await expect(stage).toBeVisible();
      const tok = page.locator('[data-testid="board-play-token"][data-token="ana"]');
      await expect(tok).toBeVisible();
      const pface = '[data-testid="board-play-token"][data-token="ana"] [data-testid="board-token"]';
      // The page's clock taken over once Jogar is open (held below while a
      // glide is read).
      await page.clock.install();
      const zoomTo = async (target) => {
        for (let i = 0; i < 90; i++) {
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
      // The token's box is its cell, and its face fills it.
      const cellOf = async () => null;
      for (const target of ZOOMS[grid]) {
        const z = await zoomTo(target);
        expect(Math.abs(Math.log(z / target)), `Jogar reaches ${target * 100} % (at ${(z * 100).toFixed(0)} %)`).toBeLessThan(0.06);
        await tok.focus();
        await page.waitForTimeout(400);
        await expect(tok).toHaveAttribute("aria-pressed", "true");
        const tag = `Jogar, grid ${grid}, ${target * 100} %`;
        await check(page, pface, cellOf, seal, `${tag}, still`);
        await shot(page, pface, `jogar-g${grid}-${target * 100}-still`, info);

        // A drag, the pointer held mid-way.
        const b = await tok.boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        const reach = Math.max(b.width * 0.7, 16);
        await page.mouse.move(b.x + b.width / 2 + reach, b.y + b.height / 2 + reach / 3, { steps: 6 });
        await page.waitForTimeout(250);
        await expect(tok, `${tag}: the drag is on`).toHaveClass(/is-dragged/);
        await check(page, pface, cellOf, seal, `${tag}, mid-drag`);
        await shot(page, pface, `jogar-g${grid}-${target * 100}-drag`, info);
        await page.mouse.move(b.x + b.width / 2 + Math.max(b.width, 16), b.y + b.height / 2, { steps: 3 });
        await page.mouse.up();
        await page.waitForTimeout(500);
        await tok.focus();
        await page.waitForTimeout(200);

        // A key's step, mid-glide: the page's clock held while it is read
        // (a token mid-glide moving while it is shot made the reading
        // depend on the machine's load).
        await page.evaluate(() => (window.__VERSO_TEST__.glideMs = 8000));
        await expect(tok).toBeFocused();
        const before = await tok.boundingBox();
        await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50));
        await page.keyboard.press("a");
        const mid = await midway(page, tok, before, "x");
        expect(mid, `${tag}: the step is gliding, mid-way`).toBe(true);
        await check(page, pface, cellOf, seal, `${tag}, mid-glide of a key's step`);
        await shot(page, pface, `jogar-g${grid}-${target * 100}-key`, info);
        await page.clock.resume();
        await page.waitForTimeout(7500);

        // Another viewer's move, mid-glide, the clock held the same way.
        const was = await tok.boundingBox();
        await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50));
        await remote(page, 0, 1);
        expect(await midway(page, tok, was, "y"), `${tag}: the remote move is gliding, mid-way`).toBe(true);
        await check(page, pface, cellOf, seal, `${tag}, mid-glide of another viewer's move`);
        await shot(page, pface, `jogar-g${grid}-${target * 100}-remote`, info);
        await page.clock.resume();
        await page.evaluate(() => delete window.__VERSO_TEST__.glideMs);
        await page.waitForTimeout(7000);
      }
    });
  }
});
