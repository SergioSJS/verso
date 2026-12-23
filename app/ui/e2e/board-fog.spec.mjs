// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog (ADR 0121 item 8, steps T11a and T11a′; ADR 0124, the mode
// rail), as lesson 20 teaches it: the game master chooses Névoa (N) on the
// rail on a scene whose map is a picture, covers by dragging a rectangle,
// paints a grid's cell by the keys, reveals all from the sub-rail's ⋯; the
// top bar's ⋯ covers or reveals all (reveal asked first); each stroke is
// written once, as an item of its own in the board's drawing (never the
// scene's node), and drawn half transparent for him. A scene with no map
// picture (a drawn dungeon) is offered Névoa too, its drawing its map (the
// maintainer's decision of 2026-11-19, reversing Status 5;
// `board-drawn-scene.spec.mjs`), and its first stroke marks it drawn. A
// player's board draws a fogged scene's tiles and her squares, her own
// strokes over the tiles. What a player is served — squares, never the
// strokes, and
// nothing that touches them — is the server's: canaries in
// `crates/verso-server/src/tests_board_fog.rs`.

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

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (map, extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 1000, verso: { scene: { version: 1, grid: GRID, ...(map ? { map: "mapa" } : {}), ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Anexos/mapa.png", x: 0, y: 0, width: 1000, height: 1000 };

/** The scene's live fog items as the file keeps them, in their order; and
 *  whether its node holds a fog of its own (it never should). */
const fogOf = async (app, path) => {
  const doc = JSON.parse(await app.file(path));
  const items = (doc.verso?.drawing ?? [])
    .filter((d) => d.customData?.verso?.fog?.of === "cena" && !d.isDeleted)
    .map((d) => d.customData.verso.fog)
    .sort((a, b) => a.n - b.n);
  return { ops: items.map((i) => i.op), node: doc.nodes.find((n) => n.id === "cena").verso.scene.fog };
};

const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

/** A mode of the rail chosen (on a phone's bottom bar, behind its ⋯ when
 *  it is there). */
async function mode(page, id) {
  const b = page.getByTestId("board-rail").getByTestId(`board-rail-${id}`);
  if ((await b.count()) > 0 && (await b.isVisible())) await b.click();
  else {
    await page.getByTestId("board-rail-more").click();
    await page.getByTestId("board-rail-menu").getByTestId(`board-rail-${id}`).click();
  }
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", id);
}

async function openBoard(app, path, map, extra = {}) {
  await app.open("");
  await app.writeOutside(path, layout({ nodes: map ? [scene(true, extra), MAP] : [scene(false)], edges: [] }));
  await app.folderChanged([path], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

test("the game master covers, paints a cell by the keys and reveals all", async ({ app, page }) => {
  const path = "Cena.canvas";
  await openBoard(app, path, true);
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const a = await onPage(page, 100, 100);
  const b = await onPage(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => JSON.stringify((await fogOf(app, path)).ops), { timeout: 8000 }).toContain('"rect","cover"');
  expect((await fogOf(app, path)).node).toBeUndefined();
  await expect(page.getByTestId("board-fog-said")).toContainText(/1 area covered|1 área coberta/);
  // A cell by the keys: no pointer needed.
  await page.getByTestId("board-fog-shape-cells").click();
  await page.getByTestId("board-fog").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(2);
  // Drawn for him: the grid's canvas says how long the fog took.
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-fog-ms", /\d/);
  // "Reveal all" is rare: behind the sub-rail's ⋯.
  await page.getByTestId("board-fog-more").click();
  await page.getByTestId("board-fog-reveal-all").click();
  // Reveal all: one item, every one before it dropped.
  await expect.poll(async () => JSON.stringify((await fogOf(app, path)).ops), { timeout: 8000 }).toBe('[["all","reveal"]]');
  // No Concluir on the rail: leaving Névoa is choosing another mode.
  await expect(page.getByTestId("board-fog-done")).toHaveCount(0);
  await mode(page, "tokens");
  await expect(page.getByTestId("board-fog")).toHaveCount(0);
});

test("@layout cells are painted by a drag as one act, and what is revealed in a scene with vision is drawn for the game master (2026-12-22)", async ({ app, page }, info) => {
  const path = "Cena.canvas";
  await openBoard(app, path, true, { vision: {} });
  await mode(page, "fog");
  await page.getByTestId("board-fog-reveal").click();
  await page.getByTestId("board-fog-shape-cells").click();
  const a = await onPage(page, 60, 110);
  const b = await onPage(page, 330, 110);
  const c = await onPage(page, 330, 260);
  // The map as it is before: the middle of what is about to be revealed.
  const light = (x, y) => page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const k = document.querySelector('[data-testid="board-scene-grid"]');
    const z = s.zoom.value * (window.devicePixelRatio || 1);
    const d = k.getContext("2d").getImageData(Math.round((bx + s.scrollX) * z) - 2, Math.round((by + s.scrollY) * z) - 2, 4, 4).data;
    let sum = 0;
    for (let i = 3; i < d.length; i += 4) sum += d[i];
    return sum / (d.length / 4);
  }, [x, y]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 2 });
  await page.mouse.move(c.x, c.y, { steps: 2 });
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/fog-cells-drag.png` });
  expect((await fogOf(app, path)).ops.length).toBe(0);
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(1);
  const [[kind, sense, points]] = (await fogOf(app, path)).ops;
  expect([kind, sense]).toEqual(["poly", "reveal"]);
  // An L is six points, however many cells it holds.
  expect(points.length).toBe(12);
  // Drawn for him: a light tint inside, nothing where he revealed nothing.
  await expect.poll(() => light(225, 110), { timeout: 4000 }).toBeGreaterThan(20);
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/fog-given.png` });
  // One act, one undo.
  await page.getByTestId("board-fog").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(0);
  // Covering says that a token still sees through it: the paint alone hides
  // nothing in sight (the play test of 2026-12-22).
  await page.getByTestId("board-fog-cover").click();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 2 });
  await page.mouse.up();
  await expect(page.getByTestId("board-fog-told")).toHaveText("Coberto, menos onde um token vê agora ou já explorou.");
});

// Was "in Play: Névoa paints, cover and reveal all behind ⋯ …; painting
// comes back to Play": Jogar is gone (ADR 0124 R7). The same acts on the
// board: the top bar's ⋯ and the rail's Névoa; leaving Névoa is choosing
// Tokens, the board as it was.
test("the top bar's ⋯ covers or reveals all, reveal last and asked; Névoa paints and Tokens gives the board back (the gate's D6, D8)", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  const path = "Cena.canvas";
  await openBoard(app, path, true);
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  // The fog's rare actions are behind the top bar's ⋯ (2026-11-18), revealing all last.
  await page.getByTestId("board-scene-bar-more").click();
  const order = await page.getByTestId("board-scene-bar-more-menu").evaluate((m) => [...m.children].map((c) => (c.tagName === "HR" ? "-" : c.dataset.testid ?? "note")).filter((t) => t.includes("fog")));
  expect(order).toEqual(["board-scene-bar-fog-cover-all", "board-scene-bar-fog-reveal-all"]);
  // Revealing all is asked; Esc (the safe button is the focused one) keeps the fog.
  await page.getByTestId("board-scene-bar-fog-reveal-all").click();
  await expect(page.locator(".confirm-box")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".confirm-box")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect((await fogOf(app, path)).ops).toEqual([]);
  await page.getByTestId("board-scene-bar-more").click();
  await page.getByTestId("board-scene-bar-fog-reveal-all").click();
  await page.locator(".confirm-box button.save").click();
  await expect.poll(async () => JSON.stringify((await fogOf(app, path)).ops), { timeout: 8000 }).toBe('[["all","reveal"]]');
  // Painting: Névoa, the rail's mode, its tools at once.
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await expect(page.getByTestId("board-tokens-mode")).toHaveCount(0);
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const a = await onPage(page, 500, 500);
  const b = await onPage(page, 700, 650);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(2);
  // Tokens: the fog's tools put away, the board's own input back.
  await mode(page, "tokens");
  await expect(page.getByTestId("board-fog")).toHaveCount(0);
  await expect(page.getByTestId("board-tokens-mode")).toBeVisible();
});

/** The fog canvas's pixel under a point of the board: its alpha (0–255)
 *  and whether it is the preview's dark shade. */
const fogPixel = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    const cr = c.getBoundingClientRect();
    const px = Math.round((r.left + (bx + s.scrollX) * s.zoom.value - cr.left) * (c.width / cr.width));
    const py = Math.round((r.top + (by + s.scrollY) * s.zoom.value - cr.top) * (c.height / cr.height));
    const d = c.getContext("2d").getImageData(px, py, 1, 1).data;
    return { a: d[3], dark: d[0] < 120 && d[1] < 120 && d[2] < 140 };
  }, [x, y]);

// The maintainer's test of 2026-11-18: "clico e arrasto e não aparece a
// pré-seleção". While a rectangle, the brush or a polygon is dragged, its
// shape is drawn under the pointer; it is written once, on release.
test("the shape being painted is drawn live under the pointer, mid-drag, and written on release only", async ({ app, page }, info) => {
  const path = "Cena.canvas";
  await openBoard(app, path, true);
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  // A cell's middle, off the grid's lines: clear before.
  expect((await fogPixel(page, 225, 175)).a).toBe(0);
  const a = await onPage(page, 100, 100);
  const b = await onPage(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  // Mid-drag: the rectangle drawn under the pointer, nothing written yet.
  await expect.poll(async () => (await fogPixel(page, 225, 175)).a).toBeGreaterThan(60);
  expect((await fogPixel(page, 225, 175)).dark).toBe(true);
  expect((await fogPixel(page, 425, 375)).a).toBe(0);
  expect((await fogOf(app, path)).ops).toEqual([]);
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/fog-rect-mid-drag.png` });
  // It follows the pointer: a larger rectangle now covers a farther cell.
  const c = await onPage(page, 450, 400);
  await page.mouse.move(c.x, c.y, { steps: 3 });
  await expect.poll(async () => (await fogPixel(page, 425, 375)).a).toBeGreaterThan(60);
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(1);
  const [op] = (await fogOf(app, path)).ops;
  expect(op.slice(0, 2)).toEqual(["rect", "cover"]);
  op.slice(2).forEach((n, i) => expect(Math.abs(n - [100, 100, 350, 300][i])).toBeLessThan(2));
  // Kept drawn once written (his veil now).
  await expect.poll(async () => (await fogPixel(page, 225, 175)).a).toBeGreaterThan(60);
  // The brush, mid-drag, too.
  const ask = page.getByTestId("board-fog-ask");
  if (await ask.isVisible()) await ask.getByRole("button").nth(1).click();
  await page.getByTestId("board-fog-shape-brush").click();
  expect((await fogPixel(page, 625, 625)).a).toBe(0);
  const p0 = await onPage(page, 575, 625);
  const p1 = await onPage(page, 725, 625);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move(p1.x, p1.y, { steps: 8 });
  await expect.poll(async () => (await fogPixel(page, 625, 625)).a).toBeGreaterThan(60);
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/fog-brush-mid-drag.png` });
  expect((await fogOf(app, path)).ops.length).toBe(1);
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(2);
});

// The review of 2026-12-22: the polygon's points were not shown once the
// button (or the finger) was up, so it was drawn blind.
test("@layout a polygon's points are drawn from the first, stay between two presses, and leave with it", async ({ app, page }, info) => {
  await openBoard(app, "Cena.canvas", true);
  await mode(page, "fog");
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-poly").click();
  const touch = info.project.use.hasTouch === true;
  const put = async (x, y) => {
    const p = await onPage(page, x, y);
    if (touch) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  };
  const pts = [[300, 300], [600, 320], [560, 620]];
  // Beside the first point, outside the shape: only its dot reaches there.
  const beside = async () => {
    const zoom = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().zoom.value);
    return (await fogPixel(page, pts[0][0] - 3.5 / zoom, pts[0][1])).a;
  };
  await put(...pts[0]);
  await expect.poll(async () => (await fogPixel(page, ...pts[0])).a, "the first point").toBeGreaterThan(200);
  await put(...pts[1]);
  await expect.poll(async () => (await fogPixel(page, ...pts[1])).a, "the second").toBeGreaterThan(200);
  await put(...pts[2]);
  await expect.poll(async () => (await fogPixel(page, ...pts[2])).a, "the third").toBeGreaterThan(200);
  // The shape between them, and nothing outside it.
  await expect.poll(async () => (await fogPixel(page, 490, 410)).a).toBeGreaterThan(60);
  expect(await beside()).toBeGreaterThan(200);
  expect((await fogPixel(page, 330, 560)).a).toBeLessThan(60);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fog-poly-${info.project.name}.png` });
  await page.getByTestId("board-fog-back").click();
  await expect.poll(async () => (await fogPixel(page, ...pts[2])).a, "taken back").toBeLessThan(200);
  // Two quick presses on one place, over the map's card: two points, never the card opened.
  await put(...pts[2]);
  await put(...pts[2]);
  await page.waitForTimeout(300);
  await expect(page.locator(".quick:not([hidden])")).toHaveCount(0);
  await page.getByTestId("board-fog-finish").click();
  await expect.poll(async () => (await fogOf(app, "Cena.canvas")).ops.length, { timeout: 8000 }).toBe(1);
  // Under a dot's own, over the line round what is painted (179).
  await expect.poll(beside, "its points gone").toBeLessThan(200);
});

test("a scene with no map picture is offered Névoa, and its first stroke marks it drawn (2026-11-19)", async ({ app, page }) => {
  const path = "Cena.canvas";
  await openBoard(app, path, false);
  await expect(page.getByTestId("board-rail-walls")).toBeVisible();
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  // No picture: no "players' picture" to name.
  await page.getByTestId("board-fog-more").click();
  await expect(page.getByTestId("board-fog-reveal-all")).toBeVisible();
  await expect(page.getByTestId("board-fog-players")).toHaveCount(0);
  await page.getByTestId("board-fog-more").click();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const a = await onPage(page, 100, 100);
  const b = await onPage(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(1);
  const node = JSON.parse(await app.file(path)).nodes.find((n) => n.id === "cena");
  expect(node.verso.scene).toMatchObject({ drawn: true, fogged: true });
});

/** A player's squares of the scene: its right half covered (50 units each). */
const halfCovered = (page) =>
  page.evaluate(async () => {
    const [cols, rows] = [20, 20];
    const packed = new Uint8Array(Math.ceil((cols * rows) / 8));
    for (let r = 0; r < rows; r++) for (let c = cols / 2; c < cols; c++) packed[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
    const z = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    let bin = "";
    for (const b of z) bin += String.fromCharCode(b);
    return { v: 1, step: 50, cols, rows, bits: btoa(bin) };
  });

test("a player's own drawing in a fogged scene is drawn over the map's tiles, not under them (T11b)", async ({ app, page }) => {
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    // The server holds the map's tiles: every tile asked is a red square.
    const red = document.createElement("canvas");
    red.width = red.height = 256;
    const g = red.getContext("2d");
    g.fillStyle = "#ff0000";
    g.fillRect(0, 0, 256, 256);
    const data = red.toDataURL("image/png").split(",")[1];
    const h = window.__harness.core.handlers;
    h.table_fog_map = () => ({ state: "ready", width: 1000, height: 1000, levels: 3, tile: 256, x: 0, y: 0, w: 1000, h: 1000, picture: "zqmapa" });
    h.table_fog_tiles_get = (a) => a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data, later: false }));
  });
  const fog = await halfCovered(page);
  // Her stroke in the clear half, as the server serves the board: the map node withheld, the fog as squares.
  const mine = { id: "dela", type: "freedraw", x: 150, y: 300, width: 200, height: 100, angle: 0, strokeColor: "#1971c2", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 4, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 2, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, points: [[0, 0], [100, 100], [200, 0]], pressures: [], simulatePressure: true, lastCommittedPoint: null, customData: { verso: { by: "acc-ana" } } };
  const s = { ...scene(false), verso: { scene: { version: 1, grid: GRID, fog } } };
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [s], edges: [], verso: { version: 1, drawing: [mine] } }));
  await app.folderChanged(["Mundo/Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  // A table player lands on the board, in Tokens mode (ADR 0124 item 6).
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  // The tiles are drawn beneath the cards, on the table's canvas (2026-11-23)…
  const slot = page.locator(".board-fog-map-slot").filter({ has: page.getByTestId("board-fog-map") });
  await expect(slot.getByTestId("board-fog-map")).toHaveAttribute("data-tiles", /^[1-9]/);
  // …so her stroke is drawn again over them, after them in the slot.
  const over = slot.getByTestId("board-fog-map-over");
  await expect(over.locator("svg path").first()).toBeAttached();
  expect(await slot.evaluate((el) => [...el.children].map((c) => c.dataset.testid))).toEqual(["board-fog-map", "board-fog-map-over"]);
  // Placed where her stroke lies: its box on the page is the stroke's.
  const at = await onPage(page, 150, 300);
  const box = await over.locator("svg").first().boundingBox();
  expect(Math.abs(box.x - at.x)).toBeLessThan(6);
  expect(Math.abs(box.y - at.y)).toBeLessThan(6);
});

/** A table the game master holds (the harness's owner), the board released. */
async function asMaster(app, board) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate((b) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, board);
}

/** A picture of `w` × `h` pixels put in the folder (a real PNG the window decodes). */
const putPng = (page, path, w, h) =>
  page.evaluate(
    ([p, w, h]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      g.fillStyle = "#3a6";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#a33";
      g.fillRect(w / 2, 0, w / 2, h);
      const b = atob(c.toDataURL("image/png").split(",")[1]);
      window.__harness.core.put(p, Uint8Array.from(b, (ch) => ch.charCodeAt(0)));
    },
    [path, w, h],
  );

// The real server's test of 2026-11-18: in a scene with vision he never
// painted, the players never got the map — his window decided from the fog
// it drew whether they needed tiles, and a scene with vision needs them
// unpainted (Status 11: it starts covered out of sight). Now the server's
// `needed` alone says so, asked for every scene with a picture; and the
// picture is downloaded once for the card's copy, its brightness and the cut.
test("a scene with vision he never painted: his window cuts and uploads its map, the picture downloaded once", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  const board = "Mundo/Cena.canvas";
  await asMaster(app, board);
  const fetched = [];
  page.on("request", (r) => {
    if (r.url().includes("mapa.png") && r.resourceType() === "fetch") fetched.push(r.url());
  });
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const got = (window.__fogPuts = []);
    let ready = false;
    // As the server answers a scene with vision and a picture: needed.
    h.table_fog_tiles = (a) => ({ picture: a.scene === "cena" ? "Mundo/mapa.png" : "", hash: "zqhash", needed: a.scene === "cena", ready, have: ready ? 6 : 0, total: 6 });
    h.table_fog_tiles_put = (a) => {
      got.push({ scene: a.scene, n: a.upload.tiles.length, last: a.upload.last, w: a.upload.width, h: a.upload.height });
      ready ||= a.upload.last;
      return { picture: "Mundo/mapa.png", hash: "zqhash", needed: true, ready, have: 6, total: 6 };
    };
  });
  await putPng(page, "Mundo/mapa.png", 1200, 800);
  const s = { id: "cena", type: "group", label: "Torre", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", vision: {} } } };
  const map = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 600, height: 400 };
  await app.writeOutside(board, layout({ nodes: [s, map], edges: [] }));
  await app.folderChanged([board, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  // No stroke at all: the tiles are cut and uploaded, the last part last.
  await expect.poll(() => page.evaluate(() => window.__fogPuts.some((p) => p.last)), { timeout: 15_000 }).toBe(true);
  const puts = await page.evaluate(() => window.__fogPuts);
  expect(puts.every((p) => p.scene === "cena" && p.w === 1200 && p.h === 800)).toBe(true);
  expect(puts.reduce((n, p) => n + p.n, 0)).toBe(20 + 6 + 2 + 1);
  // Its map drawn on the table's canvas (and the brightness read): one download for all.
  await expect(page.getByTestId("board-scene-map")).toHaveAttribute("data-maps", "1");
  await page.waitForTimeout(500);
  expect(fetched.length).toBe(1);
  // Where the cut's time went, measured by the window.
  const times = await page.evaluate(() => window.__VERSO_TEST__.fogCuts);
  expect(times.map((t) => [t.scene, t.tiles])).toEqual([["cena", 29]]);
});

// The maintainer's test of 2026-11-18: the first stroke asked "Esconder a
// figura?" though the picture was hidden from the players already. Asked
// only while it is not.
test("the first stroke asks to hide the map's picture only when the players still see it", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  const board = "Mundo/Cena.canvas";
  await asMaster(app, board);
  await putPng(page, "Mundo/a.png", 300, 300);
  await putPng(page, "Mundo/b.png", 300, 300);
  // a.png as a table's file starts "Does not see"; b.png the table sees.
  await page.evaluate(() => window.__harness.core.handlers.access_set({ paths: ["Mundo/b.png"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } }));
  const sc = (id, x, mapId) => ({ id, type: "group", label: id, x, y: 0, width: 400, height: 400, verso: { scene: { version: 1, grid: GRID, map: mapId } } });
  const pic = (id, x, file) => ({ id, type: "file", file, x, y: 0, width: 400, height: 400 });
  await app.writeOutside(board, layout({ nodes: [sc("ca", 0, "ma"), pic("ma", 0, "Mundo/a.png"), sc("cb", 600, "mb"), pic("mb", 600, "Mundo/b.png")], edges: [] }));
  await app.folderChanged([board, "Mundo/a.png", "Mundo/b.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const rect = async (x0, y0, x1, y1) => {
    const a = await onPage(page, x0, y0);
    const b = await onPage(page, x1, y1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
  };
  const strokes = async (scene) => JSON.parse(await app.file(board)).verso?.drawing?.filter((d) => d.customData?.verso?.fog?.of === scene && !d.isDeleted).length ?? 0;
  // Hidden already: the first stroke asks nothing.
  await rect(50, 50, 200, 200);
  await expect.poll(() => strokes("ca"), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(800);
  await expect(page.getByTestId("board-fog-ask")).toHaveCount(0);
  // Seen by the table: asked.
  await rect(650, 50, 800, 200);
  await expect.poll(() => strokes("cb"), { timeout: 8000 }).toBe(1);
  await expect(page.getByTestId("board-fog-ask")).toBeVisible();
});

// Was "a player's Play on a fogged scene is uncovered when its tiles and her
// squares are here": Jogar's cover (its curtain) is gone with Jogar (ADR
// 0124 R7); the board has none. What it stood for, on the board: once the
// tiles and her squares are here, both are drawn — the map's tiles, her
// covered half solid, her clear half clear.
test("a player's board on a fogged scene draws its tiles and her squares once both are here (the real table of 2026-11-19)", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's two browsers");
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    const red = document.createElement("canvas");
    red.width = red.height = 256;
    const g = red.getContext("2d");
    g.fillStyle = "#ff0000";
    g.fillRect(0, 0, 256, 256);
    const data = red.toDataURL("image/png").split(",")[1];
    const h = window.__harness.core.handlers;
    h.table_fog_map = () => ({ state: "ready", width: 1000, height: 1000, levels: 3, tile: 256, x: 0, y: 0, w: 1000, h: 1000, picture: "zqmapa" });
    h.table_fog_tiles_get = (a) => a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data, later: false }));
  });
  const fog = await halfCovered(page);
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [{ ...scene(false), verso: { scene: { version: 1, grid: GRID, fog } } }], edges: [] }));
  await app.folderChanged(["Mundo/Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // The scene whole in view.
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.5 }, scrollX: 60, scrollY: 40 } }));
  // Her tiles drawn…
  await expect(page.getByTestId("board-fog-map")).toHaveAttribute("data-tiles", /^[1-9]/);
  // …and her squares: the right half covered solid, the left clear.
  await expect.poll(async () => (await fogPixel(page, 775, 525)).a, { timeout: 8000 }).toBeGreaterThan(250);
  expect((await fogPixel(page, 225, 525)).a).toBeLessThan(60);
});

test("in a folder of this computer (solo) the first stroke never asks about the map's picture, and no chip warns of it (the UX review's I8)", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's two browsers");
  const path = "Cena.canvas";
  await app.open("");
  await putPng(page, "Anexos/mapa.png", 300, 300);
  await app.writeOutside(path, layout({ nodes: [scene(true), MAP], edges: [] }));
  await app.folderChanged([path, "Anexos/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await mode(page, "fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const a = await onPage(page, 100, 100);
  const b = await onPage(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(800);
  await expect(page.getByTestId("board-fog-ask")).toHaveCount(0);
  await expect(page.getByTestId("board-map-guard-ask")).toHaveCount(0);
  await expect(page.getByTestId("board-map-guard-chip")).toHaveCount(0);
});
