// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What is drawn round a token moves with the token drawn, never ahead of it
// (the maintainer's report of 2026-11-19 on the board, Preparar: "a borda do
// Tolkien moveu primeiro do que o Tolkien" — the HUD's ring and buttons at
// the new cell at once, the token's picture gliding there after). Sampled
// on every frame the browser paints, from just before the move until well
// after its glide would end:
//
// - on the board (Preparar): the token's card, its ring, its HUD and the
//   element itself (where Excalidraw draws its selection box) coincide in
//   every frame — by a key, by a move another viewer made, by a drag let go;
// - in Jogar: the token, its ring, its plate and its HUD move together, by
//   a key and by another viewer's move.
//
// And a scene's map never moves by the arrows (the same session: the map
// went from 0,0 to 1,1 while he only moved a token): a scene that names no
// map takes its largest picture as the map, as Jogar draws it; an arrow
// with the map and a token selected steps the token one cell alone.

import { test, expect } from "./fixtures.mjs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const TOKEN = { id: "t1", type: "file", file: "Tolkien.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Tolkien" } } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 1400, height: 1000 };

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

async function openBoard(app, nodes) {
  await app.open("");
  await app.page.evaluate((b) => window.__harness.core.put("Mapa.png", Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), PNG);
  await app.writeOutside("Tolkien.md", "# Tolkien\n");
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged(["Tolkien.md", "Cena.canvas", "Mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

// The ring is the token's own frame, selected (one ring round a token, 2026-11-19).
const BOARD = { token: '.board-card-slot[data-card="t1"]', ring: '.board-card-slot[data-card="t1"] .board-token.is-selected', hud: '.board-main:not([data-playing]) [data-testid="board-token-panel"]', plate: null, board: true };
const PLAY = { token: '[data-testid="board-play-token"][data-token="t1"]', ring: '[data-testid="board-play-token"][data-token="t1"] .board-token.is-selected', hud: '.board-play [data-testid="board-token-panel"]', plate: '[data-testid="board-play-plate"][data-token-plate="t1"]', board: false };

/** Every painted frame for `ms`: the centre of each thing drawn round the
 *  token, and (on the board) of the element as Excalidraw has DRAWN it: as
 *  its last render committed it (its `onChange`, called in the commit whose
 *  effects paint its canvas and its selection box), not as `updateScene`
 *  set it a moment before that render. Reading the scene there compared
 *  the card with a place Excalidraw had not drawn yet (the triage of
 *  2026-11-19: 1 in 10, "0–1 ms: card at y 300.5, element at 352.6", the
 *  frame between a remote move's `updateScene` and Excalidraw's render;
 *  the card and the canvas are drawn in that same render, view.tsx
 *  `onChange` → `syncCards`). Started before the move, so the first frames
 *  are the token at rest. */
const sample = (page, sel, ms = 420) =>
  page.evaluate(
    ([sel, ms]) =>
      new Promise((done) => {
        const rows = [];
        const t0 = performance.now();
        const centre = (q) => {
          const el = q ? document.querySelector(q) : null;
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
        };
        const api0 = window.__VERSO_TEST__.board;
        let drawn = { e: api0.getSceneElements().find((x) => x.id === "t1"), s: api0.getAppState() };
        const stop = api0.onChange((els, st) => {
          drawn = { e: els.find((x) => x.id === "t1" && !x.isDeleted), s: st };
        });
        const frame = () => {
          const { e, s } = drawn;
          // The scene as `updateScene` left it, for the log: a frame where it
          // is ahead of what Excalidraw drew is the frame before its render.
          const m = sel.board ? api0.getSceneElements().find((x) => x.id === "t1") : null;
          rows.push({
            model: m ? { x: (m.x + m.width / 2 + s.scrollX) * s.zoom.value + s.offsetLeft, y: (m.y + m.height / 2 + s.scrollY) * s.zoom.value + s.offsetTop } : null,
            ms: Math.round(performance.now() - t0),
            token: centre(sel.token),
            ring: centre(sel.ring),
            hud: centre(sel.hud),
            plate: centre(sel.plate),
            el: sel.board && e ? { x: (e.x + e.width / 2 + s.scrollX) * s.zoom.value + s.offsetLeft, y: (e.y + e.height / 2 + s.scrollY) * s.zoom.value + s.offsetTop } : null,
          });
          if (performance.now() - t0 < ms) requestAnimationFrame(frame);
          else {
            stop();
            done(rows);
          }
        };
        requestAnimationFrame(frame);
      }),
    [sel, ms],
  );

/** Where the token is drawn now, its centre on the page. */
const restOf = (page, sel) =>
  page.evaluate((q) => {
    const r = document.querySelector(q).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel.token);

/** Each frame: the ring on the token's centre, the element (board) there
 *  too, the HUD and the plate at the place they keep from it at rest; and
 *  the token did move over the frames sampled. */
function together(rows, what, rest) {
  const near = (a, b, m = 1.5) => Math.abs(a.x - b.x) <= m && Math.abs(a.y - b.y) <= m;
  const off = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const last = rows.at(-1);
  expect(last.token, `${what}: the token is drawn`).not.toBeNull();
  expect(last.ring, `${what}: the ring is drawn`).not.toBeNull();
  expect(last.hud, `${what}: the HUD is drawn`).not.toBeNull();
  console.log(`${what}: ${JSON.stringify(rows.map((r) => [r.ms, r.token && Math.round(r.token.x), r.token && Math.round(r.token.y)]))}`);
  const ahead = rows.filter((r) => r.model && r.el && !near(r.model, r.el)).length;
  if (ahead > 0) console.log(`${what}: ${ahead} frame(s) with the scene set ahead of what Excalidraw drew; the card was checked against what it drew`);
  // Where the token stood before the move (read before it was asked).
  const first = { token: rest };
  expect(Math.hypot(last.token.x - rest.x, last.token.y - rest.y), `${what}: the token moved`).toBeGreaterThan(20);
  const hudAt = off(last.hud, last.token);
  const plateAt = last.plate ? off(last.plate, last.token) : null;
  let between = 0;
  for (const r of rows) {
    if (!r.token || !r.ring || !r.hud) continue;
    if (!near(r.token, first.token) && !near(r.token, last.token)) between++;
    const at = `${what}, ${r.ms} ms (token ${r.token.x.toFixed(1)},${r.token.y.toFixed(1)})`;
    expect(near(r.ring, r.token), `${at}: the ring ${r.ring.x.toFixed(1)},${r.ring.y.toFixed(1)} is on the token`).toBe(true);
    expect(near(off(r.hud, r.token), hudAt), `${at}: the HUD ${r.hud.x.toFixed(1)},${r.hud.y.toFixed(1)} keeps its place round the token`).toBe(true);
    if (plateAt && r.plate) expect(near(off(r.plate, r.token), plateAt), `${at}: the plate keeps its place under the token`).toBe(true);
    if (r.el) expect(near(r.el, r.token), `${at}: the card is where the board (and Excalidraw's selection box) has the token, ${r.el.x.toFixed(1)},${r.el.y.toFixed(1)}`).toBe(true);
  }
  return between;
}

test.describe("what is drawn round a token moves with it", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a key step and the HUD's ring: a desktop's");
  });

  test("on the board (Preparar): by a key, another viewer's move and a drag let go, the card, ring, HUD and selection coincide in every frame", async ({ app, page }) => {
    await openBoard(app, [GROUP, TOKEN]);
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await expect(page.locator(BOARD.ring)).toBeVisible();
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    await page.waitForTimeout(300);

    // A key.
    let rest = await restOf(page, BOARD);
    let rows = sample(page, BOARD);
    await page.keyboard.press("ArrowRight");
    together(await rows, "a key on the board", rest);
    await expect.poll(async () => (await app.scene()).find((e) => e.id === "t1").x).toBe(210);

    // Another viewer's move, as the room brings it in.
    rest = await restOf(page, BOARD);
    rows = sample(page, BOARD, 800);
    await page.evaluate(() => {
      const api = window.__VERSO_TEST__.board;
      api.updateScene({ elements: api.getSceneElements().map((e) => (e.id === "t1" ? { ...e, y: e.y + 70, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
    });
    together(await rows, "a move from the room on the board", rest);

    // A drag let go (the token selected, one cell down and right).
    const from = await app.centerOf("t1");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const v = await app.view();
    await page.mouse.move(from.x + 70 * v.zoom, from.y + 70 * v.zoom, { steps: 8 });
    rows = sample(page, BOARD, 300);
    await page.mouse.up();
    const after = await rows;
    // A drag is drawn under the pointer: its last frames, from the release on.
    for (const r of after) {
      if (!r.token || !r.ring || !r.el) continue;
      expect(Math.abs(r.ring.x - r.token.x) <= 1.5 && Math.abs(r.ring.y - r.token.y) <= 1.5, `a drag let go, ${r.ms} ms: the ring on the token`).toBe(true);
      expect(Math.abs(r.el.x - r.token.x) <= 1.5 && Math.abs(r.el.y - r.token.y) <= 1.5, `a drag let go, ${r.ms} ms: the card where the board has the token`).toBe(true);
    }
  });

  test("in Jogar: by a key and another viewer's move, the token, ring, plate and HUD move together in every frame", async ({ app, page }) => {
    await openBoard(app, [GROUP, TOKEN]);
    await page.getByTestId("board-scene-bar-play").click();
    const tok = page.locator(PLAY.token);
    await expect(tok).toBeVisible();
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator(PLAY.hud)).toBeVisible();
    await expect(page.locator(PLAY.ring)).toBeVisible();
    await page.waitForTimeout(300);

    // Jogar glides: some frames must find the token between its cells. In
    // Docker WebKit stalls about 150 ms after a key, longer than the whole
    // 140 ms glide (the triage of 2026-11-19: 2 runs in 3 sampled none), so
    // the glide is made longer for this step (glide.ts `glideMs`): the same
    // code draws it, and every frame of it is checked.
    await page.evaluate(() => (window.__VERSO_TEST__.glideMs = 700));
    let rest = await restOf(page, PLAY);
    let rows = sample(page, PLAY, 1100);
    await page.keyboard.press("d");
    expect(together(await rows, "a key in Jogar", rest), "frames sampled mid-glide").toBeGreaterThan(3);
    await page.evaluate(() => delete window.__VERSO_TEST__.glideMs);

    rest = await restOf(page, PLAY);
    // Jogar takes the board's elements in a moment later (about 300 ms).
    rows = sample(page, PLAY, 800);
    await page.evaluate(() => {
      const api = window.__VERSO_TEST__.board;
      api.updateScene({ elements: api.getSceneElements().map((e) => (e.id === "t1" ? { ...e, y: e.y + 70, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
    });
    together(await rows, "a move from the room in Jogar", rest);
  });
});

test.describe("a scene's map is never nudged by the arrows", () => {
  const at = async (app, id) => {
    const e = (await app.scene()).find((x) => x.id === id);
    return [e.x, e.y];
  };

  test("a scene that names no map: its picture is not nudged; with a token selected too, the token alone steps a cell", async ({ app, page }) => {
    await openBoard(app, [GROUP, MAP, TOKEN]);
    await app.select("foto");
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+ArrowRight");
    await page.waitForTimeout(200);
    expect(await at(app, "foto")).toEqual([0, 0]);
    await app.select("foto", "t1");
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(app, "t1")).toEqual([210, 140]);
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => at(app, "t1")).toEqual([210, 210]);
    expect(await at(app, "foto")).toEqual([0, 0]);
    // Saved so: the map's node where it was.
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "t1").x, { timeout: 8000 }).toBe(210);
    const saved = JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "foto");
    expect([saved.x, saved.y]).toEqual([0, 0]);
  });
});
