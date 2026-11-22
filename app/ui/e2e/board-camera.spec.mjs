// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's camera and sight, the maintainer's four reports of 2026-11-18
// (Jogar, solo, the Torre at x = 2304):
//
// 1. "Space and a drag pan only off the scene": in Tokens mode (Jogar's
//    place since ADR 0124 R7), Space held and a drag pans over a token too
//    (the token stays), and so does the middle button; over every mode's
//    tool layer (walls, ruler, fog, teleports) Space held, the middle
//    button and Excalidraw's hand tool pan the board, and nothing is drawn;
// 2. "zoomed in by a door, the map moves against the walls": at 100, 300,
//    800 and 2000 % the map's drawn wall lies under the cyan wall line on
//    the board, a pixel's tolerance; and the board draws a large map's own
//    pixels once its copy would be stretched;
// 3. (the straight edge is the unit test's, sightEdge.test.mjs; its shots
//    are taken here);
// 4. "o contorno vai na frente, depois o token": a key step in solo play
//    with Modo névoa, on the board, sampled frame by frame on the page's
//    clock — the sight comes with the token, never ahead of it and never a
//    glide behind it.
//
// SHOTS set: photographs (chromium and webkit), named by SHOT_PHASE.

import { test, expect } from "./fixtures.mjs";

const SHOTS = process.env.SHOTS;
const PHASE = process.env.SHOT_PHASE === "antes" ? "antes" : "depois";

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

const X0 = 2304;
const W = 1400;
const H = 1000;
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
// A wall down the middle of the map's drawn wall (x = 100) and one across
// it (y = 900), relative to the scene's corner: near the map's corner, where
// a picture stretched over its box strays most from it.
const WALLS = { version: 1, segments: [{ id: "w1", line: [100, 0, 100, 1000] }, { id: "w2", line: [0, 900, 1400, 900] }] };
const GROUP = { id: "torre", type: "group", label: "Torre", x: X0, y: 0, width: W, height: H, verso: { scene: { version: 1, grid: GRID, map: "foto", walls: WALLS } } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: X0, y: 0, width: W, height: H };
const HERO = { id: "t1", type: "file", file: "Heroi.md", x: X0 + 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Herói" } } };
const PATH = "Torre.canvas";

/** The map's picture: a floor, a black wall 12 px wide down x = 100 and
 *  across y = 900 (the walls' lines), made in the page. */
async function putMap(page) {
  await page.evaluate(async ([w, h]) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext("2d");
    g.fillStyle = "#d9c9a8";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#000";
    g.fillRect(94, 0, 12, h);
    g.fillRect(0, 894, w, 12);
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
    window.__harness.core.put("Mapa.png", bytes);
  }, [W, H]);
}

async function openTorre(app, page) {
  await app.open("");
  await putMap(page);
  await app.writeOutside("Heroi.md", "# Herói\n");
  await app.writeOutside(PATH, layout({ nodes: [GROUP, MAP, HERO], edges: [] }));
  await app.folderChanged(["Heroi.md", PATH, "Mapa.png"], true);
  await app.quickOpen("Torre");
  await app.boardReady();
  await app.settledView();
}

const boardCam = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { z: s.zoom.value, x: s.scrollX, y: s.scrollY };
  });
const heroInFile = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "t1");
const wallsInFile = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "torre").verso.scene.walls;

/** The view once a pan of (dx, dy) page pixels from `c0` has landed: the
 *  last steps of a drag are drawn on a frame of their own, which a busy
 *  machine (the whole suite, 3 workers) gives after the button is let go. */
async function panned(page, c0, dx, dy) {
  await expect.poll(async () => (await boardCam(page)).x - c0.x, { timeout: 5000 }).toBeCloseTo(dx / c0.z, 1);
  await expect.poll(async () => (await boardCam(page)).y - c0.y, { timeout: 5000 }).toBeCloseTo(dy / c0.z, 1);
  return boardCam(page);
}

/** A drag from (x, y) by (dx, dy), with a button, in small steps. */
async function drag(page, x, y, dx, dy, button = "left") {
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  // A frame for the press to be taken: under load (the whole suite, 3
  // workers) WebKit dropped the drag's first steps of a middle-button pan.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  for (let i = 1; i <= 6; i++) await page.mouse.move(x + (dx * i) / 6, y + (dy * i) / 6);
  await page.mouse.up({ button });
}

test.describe("the camera of the table", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a mouse's buttons and Space: a desktop's");
  });

  test("Tokens mode: Space and a drag, and the middle button, pan over a token; the token stays", async ({ app, page }) => {
    await openTorre(app, page);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    const tok = page.locator('[data-testid="board-token"][data-token="t1"]');
    const at = async () => {
      const b = await tok.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const was = await heroInFile(app);
    let c0 = await boardCam(page);
    let p = await at();
    await page.locator(".board-tokens-mode").focus();
    await page.keyboard.down(" ");
    await drag(page, p.x, p.y, 120, 80);
    await page.keyboard.up(" ");
    let c1 = await panned(page, c0, 120, 80);
    // The middle button, over the token again.
    c0 = c1;
    p = await at();
    await drag(page, p.x, p.y, -90, 40, "middle");
    c1 = await panned(page, c0, -90, 40);
    await page.waitForTimeout(300);
    const now = await heroInFile(app);
    expect([now.x, now.y]).toEqual([was.x, was.y]);
  });

  for (const tool of ["walls", "measure", "fog", "teleport"]) {
    test(`over the ${tool} mode's layer, Space and a drag, the middle button and the hand tool pan the board; nothing is drawn`, async ({ app, page }) => {
      await openTorre(app, page);
      await app.railMode(tool);
      const layer = tool === "measure" ? page.locator(".board-ruler") : page.locator(".board-walls").first();
      await expect(layer).toBeVisible();
      const walls = await wallsInFile(app);
      // A point inside the scene, on the map.
      const pt = await page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const r = document.querySelector(".excalidraw").getBoundingClientRect();
        return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
      }, [X0 + 420, 330]);
      await layer.focus();
      let c0 = await boardCam(page);
      await page.keyboard.down(" ");
      await drag(page, pt.x, pt.y, 100, 60);
      await page.keyboard.up(" ");
      let c1 = await panned(page, c0, 100, 60);
      c0 = c1;
      await drag(page, pt.x, pt.y, -70, 30, "middle");
      c1 = await panned(page, c0, -70, 30);
      // Excalidraw's hand tool, chosen while the tool is on.
      await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "hand" }));
      c0 = c1;
      await drag(page, pt.x, pt.y, 50, -40);
      c1 = await panned(page, c0, 50, -40);
      await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "selection" }));
      await page.waitForTimeout(300);
      expect(await wallsInFile(app)).toEqual(walls);
      if (tool === "measure") expect(await page.getByTestId("board-scene-grid").first().getAttribute("data-rulers")).toBe("0");
    });
  }

  test("over a tool's layer, two pans in a row on a busy window add up, with Space, the middle button and the hand tool; the view is drawn when the button is let go", async ({ app, page }) => {
    await openTorre(app, page);
    await app.railMode("walls");
    const layer = page.locator(".board-walls").first();
    await expect(layer).toBeVisible();
    const pt = await page.evaluate(([bx, by]) => {
      const s = window.__VERSO_TEST__.board.getAppState();
      const r = document.querySelector(".excalidraw").getBoundingClientRect();
      return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
    }, [X0 + 420, 330]);
    await layer.focus();
    // A slow window, made exact: every event of both drags in one task, so
    // nothing is drawn between them. A pan's view is Excalidraw's state only
    // once React renders it, and React renders a pointer move's update in a
    // later task: the second press read the view from before the first drag
    // and put it back (as Tokens mode's did before 263edad7).
    const twice = (way) =>
      page.evaluate(
        ([x, y, way]) => {
          const api = window.__VERSO_TEST__.board;
          const target = document.elementFromPoint(x, y);
          const view = () => ({ x: api.getAppState().scrollX, y: api.getAppState().scrollY, z: api.getAppState().zoom.value });
          const ev = (type, cx, cy, button, buttons) =>
            target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button, buttons, clientX: cx, clientY: cy }));
          const key = (type) => target.dispatchEvent(new KeyboardEvent(type, { key: " ", code: "Space", bubbles: true, cancelable: true }));
          if (way === "space") key("keydown");
          const [button, buttons] = way === "middle" ? [1, 4] : [0, 1];
          const before = view();
          const moved = () => {
            const v = view();
            return [Math.round((v.x - before.x) * before.z), Math.round((v.y - before.y) * before.z)];
          };
          const out = [];
          for (let k = 0; k < 2; k++) {
            ev("pointerdown", x, y, button, buttons);
            for (let i = 1; i <= 6; i++) ev("pointermove", x - 10 * i, y - (40 / 6) * i, -1, buttons);
            ev("pointerup", x - 60, y - 40, button, 0);
            out.push(moved());
          }
          if (way === "space") key("keyup");
          return out;
        },
        [pt.x, pt.y, way],
      );
    const r = { space: await twice("space"), middle: await twice("middle") };
    // Excalidraw's hand tool, chosen (and drawn) before the drags.
    await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "hand" }));
    await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("hand");
    r.hand = await twice("hand");
    await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "selection" }));
    const sums = [
      [-60, -40],
      [-120, -80],
    ];
    expect(r).toEqual({ space: sums, middle: sums, hand: sums });
  });

  test("the map, the walls and the grid locked together at 100, 300, 800 and 2000 % on the board; the board draws the map's own pixels", async ({ app, page }, info) => {
    await openTorre(app, page);
    // The cross of the walls, where the zoom is aimed (the door's place).
    const cross = { x: X0 + 100, y: 900 };
    /** The page's pixels of a region, read in the page. */
    const shot = async (loc) => {
      const box = await loc.boundingBox();
      const png = (await page.screenshot({ clip: box })).toString("base64");
      return { box, png };
    };
    /** Along a row of the shot (`axis` "x": the wall down x = 100) or a
     *  column ("y": the wall across y = 900), at page `at`: the middle of the
     *  map's black band and of the cyan wall line nearest `near` (page). */
    const measure = (s, axis, at, near) =>
      page.evaluate(
        async ([png, box, axis, at, near]) => {
          // An image element (the window's policy lets a picture read a data
          // address, never a fetch).
          const img = new Image();
          img.src = `data:image/png;base64,${png}`;
          await img.decode();
          const c = new OffscreenCanvas(img.width, img.height);
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0);
          const k = img.width / box.width;
          const along = axis === "x";
          const n = along ? img.width : img.height;
          const o = along ? box.x : box.y;
          const d = along ? g.getImageData(0, Math.round((at - box.y) * k), img.width, 1).data : g.getImageData(Math.round((at - box.x) * k), 0, 1, img.height).data;
          const px = (i) => [d[4 * i], d[4 * i + 1], d[4 * i + 2]];
          const runs = (test) => {
            const out = [];
            let st = -1;
            for (let i = 0; i <= n; i++) {
              const on = i < n && test(...px(i));
              if (on && st < 0) st = i;
              if (!on && st >= 0) {
                out.push((st + i - 1) / 2 / k + o);
                st = -1;
              }
            }
            return out;
          };
          const nearest = (xs) => xs.sort((p, q) => Math.abs(p - near) - Math.abs(q - near))[0] ?? null;
          // The band: dark pixels (the map's wall; the fog is not drawn here).
          const dark = (r, g2, b) => r < 60 && g2 < 60 && b < 60;
          const cyan = (r, g2, b) => r < 120 && g2 > 150 && b > 170;
          // The black band split by the cyan line: its two parts' outer edges.
          let l = -1;
          let r = -1;
          const ni = Math.round((near - o) * k);
          for (let i = ni; i >= Math.max(0, ni - 400); i--) if (dark(...px(i))) l = i;
          for (let i = ni; i < Math.min(n, ni + 400); i++) if (dark(...px(i))) r = i;
          return { band: l >= 0 && r >= 0 ? (l + r) / 2 / k + o : null, width: l >= 0 && r >= 0 ? (r - l + 1) / k : null, cyan: nearest(runs(cyan)) };
        },
        [s.png, s.box, axis, at, near],
      );
    /** Both walls against the map's drawn walls, and the band as wide as the zoom makes it. */
    const locked = async (s, want, z, where) => {
      for (const [axis, at, near] of [["x", want.y - 160, want.x], ["y", want.x + 160, want.y]]) {
        const m = await measure(s, axis, at, near);
        expect(m.cyan, `${where} ${z * 100} %, along ${axis}: the wall line`).not.toBeNull();
        expect(Math.abs(m.cyan - near), `${where} ${z * 100} %, along ${axis}: the wall where the camera has it`).toBeLessThanOrEqual(1.5);
        expect(m.band, `${where} ${z * 100} %, along ${axis}: the map's wall`).not.toBeNull();
        expect(Math.abs(m.band - m.cyan), `${where} ${z * 100} %, along ${axis}: the map's wall under the wall line`).toBeLessThanOrEqual(1.5);
        // The map's wall is 12 units wide: 12 × the zoom on the page.
        expect(Math.abs(m.width - 12 * z), `${where} ${z * 100} %, along ${axis}: the map's wall ${12 * z} px wide`).toBeLessThanOrEqual(3 + 0.1 * 12 * z);
      }
    };
    // Jogar's stage, measured the same way, went with Jogar (ADR 0124 R7):
    // the board is every window's view now.
    const canvas = page.locator(".board-canvas").first();
    for (const z of [1, 3, 8, 20]) {
      await page.evaluate(
        ([z, cx, cy]) => {
          const a = window.__VERSO_TEST__.board;
          const s = a.getAppState();
          a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - cx, scrollY: s.height / (2 * z) - cy } });
        },
        [z, cross.x, cross.y],
      );
      await page.waitForTimeout(700);
      const want = await page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const r = document.querySelector(".excalidraw").getBoundingClientRect();
        return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
      }, [cross.x, cross.y]);
      const s = await shot(canvas);
      if (SHOTS && ["chromium", "webkit"].includes(info.project.name)) await page.screenshot({ path: `${SHOTS}/camera-${PHASE}-${info.project.name}-board-${z * 100}.png`, clip: s.box });
      await locked(s, want, z, "board");
    }
    // The picture's own pixels at 100 %, once its copy would be stretched
    // (a map 1,400 wide: the copy is 800).
    for (const z of [1]) {
      await page.evaluate(([z]) => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: z } } }), [z]);
      await page.waitForTimeout(700);
      const full = await page.evaluate(() => {
        const slot = document.querySelector('.board-card-slot[data-card="foto"]');
        const pic = slot?.querySelector(".pic-full");
        const main = slot?.querySelector(".board-card-image > img:not(.pic-full)");
        return { pic: pic ? getComputedStyle(pic).display !== "none" && pic.naturalWidth : null, main: main ? main.naturalWidth : null };
      });
      expect(full.pic === null ? full.main : full.pic, `board ${z * 100} %: the map drawn from its own pixels`).toBe(W);
    }
  });
});

test.describe("the sight lands with the token", () => {
  // Finding of the R7 port (2026-11-20): the board set a token down at once
  // and still faded its sight over a glide's time, about 160 ms behind.
  // The maintainer's answer (ADR 0124 fork 2, 2026-11-20): no fade and no
  // glide; the sight lands with the token's drop or key step.
  test("a key step in solo play with Modo névoa: the sight comes with the token, never ahead, never a glide behind", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a key step: a desktop's");
    await app.open("?vault=empty");
    const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 400, verso: { scene: { version: 1, grid: { ...GRID, size: 50 }, vision: {} } } };
    const ANA = { id: "t-ana", type: "file", file: "Ana.md", x: 100, y: 150, width: 50, height: 50, verso: { token: { size: 1 } } };
    await app.writeOutside("Ana.md", "# Ana\n");
    await app.writeOutside("Cena.canvas", layout({ nodes: [scene, ANA], edges: [] }));
    await app.folderChanged(["Ana.md", "Cena.canvas"], true);
    await app.quickOpen("Cena");
    await app.boardReady();
    await app.settledView();
    // Fog mode (2026-11-19, off by default), the bar's switch: a token
    // picked shows what its player sees, solid.
    const fogMode = page.getByTestId("board-scene-bar-fog-mode");
    await expect(fogMode).toHaveAttribute("aria-pressed", "false");
    await fogMode.click();
    await expect(fogMode).toHaveAttribute("aria-pressed", "true");
    const tok = page.locator('[data-testid="board-token"][data-token="t-ana"]');
    await expect(tok).toBeVisible();
    await page.waitForTimeout(600);
    // Picked in Tokens mode: its view (the game master's "Seeing as").
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t-ana");
    await page.locator(".board-tokens-mode").focus();
    // A point the step brings into sight: past the reach (120) on the right
    // now, inside it after one cell (50) to the right.
    const probe = { x: 125 + 120 + 20, y: 175 };
    const alpha = () =>
      page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const c = document.querySelector('[data-testid="board-scene-grid"]');
        const k = c.width / c.getBoundingClientRect().width;
        return c.getContext("2d").getImageData(Math.round((bx + s.scrollX) * s.zoom.value * k), Math.round((by + s.scrollY) * s.zoom.value * k), 1, 1).data[3];
      }, [probe.x, probe.y]);
    // What a frame of the board's scene canvas costs while steps come and
    // go (real time, before the clock is taken; steps up and down, the
    // probe never in sight): printed, for the record.
    const grid = page.getByTestId("board-scene-grid");
    const frames = [];
    for (const key of ["w", "s", "w", "s"]) {
      await page.keyboard.press(key);
      for (let i = 0; i < 25; i++) {
        const ms = await grid.evaluate((c) => Number(c.dataset.drawMs));
        if (Number.isFinite(ms)) frames.push(ms);
        await page.waitForTimeout(12);
      }
    }
    const stat = (xs) => (xs.length ? `median ${xs.sort((a, b) => a - b)[xs.length >> 1].toFixed(2)} ms, worst ${xs.at(-1).toFixed(2)} ms (${xs.length})` : "none");
    console.log(`a frame of the board's scene canvas while stepping: ${stat(frames)}`);
    await expect.poll(alpha, { message: "covered before the step" }).toBeGreaterThan(200);
    const before = await alpha();
    const x0 = (await tok.boundingBox()).x;
    const cellPx = (await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().zoom.value)) * 50;
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await page.keyboard.press("d");
    const rows = [];
    for (let i = 0; i <= 8; i++) {
      // The host's answer and the picture come on the page's own tasks
      // (not on its clock): a moment of real time.
      await page.waitForTimeout(60);
      const a = await alpha();
      // The token's way done (0 to 1): where it is drawn against one cell.
      const token = ((await tok.boundingBox()).x - x0) / cellPx;
      rows.push({ ms: i * 20, token, sight: (before - a) / before });
      if (SHOTS && ["chromium", "webkit"].includes(info.project.name)) await page.screenshot({ path: `${SHOTS}/glide-sight-${PHASE}-${info.project.name}-${String(i * 20).padStart(3, "0")}.png`, clip: await page.locator(".board-canvas").first().boundingBox() });
      await page.clock.runFor(20);
    }
    await page.clock.resume();
    console.log(JSON.stringify(rows));
    for (const r of rows) {
      expect(r.sight, `at ${r.ms} ms the sight is never ahead of the token`).toBeLessThanOrEqual(r.token + 0.15);
      if (r.ms >= 40) expect(r.sight, `at ${r.ms} ms the sight is not a glide behind`).toBeGreaterThanOrEqual(r.token - 0.3);
    }
    const last = rows.at(-1);
    expect(last.token).toBeCloseTo(1, 1);
    expect(last.sight).toBeGreaterThan(0.9);
  });
});
