// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *Mover mapa* (the maintainer, 2026-11-22: "não era mais fácil
// simplesmente ter a opção com botão direito pra destravar? eu tenho que
// abrir a merda da cena pra destravar? que fluxo lixo"): in Tokens mode
// (and any other) a right click on a scene's map — a long press with a
// finger — offers *Mover mapa*; a drag then carries the whole scene, and
// the map stays locked. And the doors' buttons stay on their walls in
// every frame of the drag and after it, through another edit (his shot of
// the same night: after a move the door buttons stayed where the scene had
// been, and went at the next touch). One ⌘Z puts the scene back.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const WALLS = { version: 1, segments: [{ id: "p1", line: [0, 300, 200, 300] }, { id: "d1", line: [200, 300, 300, 300], door: {} }, { id: "d2", line: [500, 100, 500, 200], door: { locked: true } }] };
const TELEPORTS = [
  { id: "tp-aaaaaaaa", at: [125, 125], to: "tp-bbbbbbbb", shown: true },
  { id: "tp-bbbbbbbb", at: [625, 475], to: "tp-aaaaaaaa", shown: true },
];
const SCENE = { version: 1, grid: GRID, map: "foto", anchor: { size: [800, 600], box: [0, 0, 800, 600] }, walls: WALLS, teleports: TELEPORTS };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 600, verso: { scene: SCENE } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 800, height: 600 };
const CARD = { id: "nota", type: "text", text: "Goblin", x: 410, y: 410, width: 40, height: 40 };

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

async function openBoard(app) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("");
  await app.page.evaluate(async (p) => {
    const c = new OffscreenCanvas(800, 600);
    const g = c.getContext("2d");
    g.fillStyle = "rgb(200,190,170)";
    g.fillRect(0, 0, 800, 600);
    window.__harness.core.put(p, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, "Mapa.png");
  await app.writeOutside("Cena.canvas", layout({ nodes: [GROUP, MAP, CARD], edges: [] }));
  await app.folderChanged(["Cena.canvas", "Mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(app.page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  // The whole scene in view, with room round it.
  await app.page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const z = Math.min(st.width / 1300, st.height / 1100);
    a.updateScene({ appState: { zoom: { value: z }, scrollX: st.width / (2 * z) - 450, scrollY: st.height / (2 * z) - 350 } });
  });
  await app.settledView();
}

const el = async (app, id) => (await app.scene()).find((x) => x.id === id);
const mapLocked = (app) =>
  app.page.evaluate(() => {
    const els = window.__VERSO_TEST__.board.getSceneElements();
    const f = els.find((e) => e.id === "cena");
    return { record: f.customData?.canvas?.verso?.scene?.mapLock ?? null, card: els.find((e) => e.id === "foto").locked };
  });

/** Each door's button against its wall's middle, where the scene's frame is now (px apart). */
async function doorsOff(app) {
  const f = await el(app, "cena");
  const out = {};
  for (const w of WALLS.segments.filter((s) => s.door)) {
    const want = await app.toPage(f.x + (w.line[0] + w.line[2]) / 2, f.y + (w.line[1] + w.line[3]) / 2);
    const b = await app.page.locator(`.board-door[data-door="${w.id}"]`).boundingBox();
    out[w.id] = b ? Math.round(Math.hypot(b.x + b.width / 2 - want.x, b.y + b.height / 2 - want.y)) : "gone";
  }
  return out;
}
const near = (o) => Object.values(o).every((v) => typeof v === "number" && v <= 2);

test("@layout a right click (a long press) on a scene's map in Tokens mode: Mover mapa, the scene dragged whole, the map still locked, the doors on their walls, one undo", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await openBoard(app);
  await expect(page.locator(".board-door")).toHaveCount(2);
  expect(near(await doorsOff(app))).toBe(true);
  const lock0 = await mapLocked(app);
  expect(lock0.record).toBeNull();
  const v = await app.view();
  const at = await app.toPage(650, 300);
  const finger = info.project.name === "phone-chromium";
  let cdp = null;
  if (finger) {
    // A finger held still on the map: the menu, never a ping.
    cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.getByTestId("board-ping")).toHaveCount(0);
  } else await page.mouse.click(at.x, at.y, { button: "right" });
  const menu = page.getByTestId("board-empty-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId("board-empty-menu-map-move")).toHaveText("Mover mapa");
  await expect(menu.getByTestId("board-empty-menu-map-lock")).toHaveText("Destravar mapa");
  await menu.getByTestId("board-empty-menu-map-move").click();
  const layer = page.getByTestId("board-map-move");
  await expect(layer).toBeVisible();
  await expect(layer).toContainText("Cripta");
  // The drag: half way, everything of the scene already there, the doors on their walls.
  const by = { x: 100 * v.zoom, y: 50 * v.zoom };
  if (finger) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x + (by.x * i) / 10, y: at.y + (by.y * i) / 10 }] });
  } else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + by.x / 2, at.y + by.y / 2, { steps: 5 });
  }
  await expect.poll(async () => Math.abs((await el(app, "cena")).x - 50) <= 2).toBe(true);
  const half = (await el(app, "cena")).x;
  expect((await el(app, "foto")).x - half, "the map with its frame").toBeCloseTo(0, 1);
  expect((await el(app, "nota")).x - half, "a card of the scene with it").toBeCloseTo(410, 1);
  await expect.poll(async () => near(await doorsOff(app)), { message: "the doors' buttons on their walls during the drag" }).toBe(true);
  if (finger) {
    for (let i = 6; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x + (by.x * i) / 10, y: at.y + (by.y * i) / 10 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(at.x + by.x, at.y + by.y, { steps: 5 });
    await page.mouse.up();
  }
  await expect(layer).toHaveCount(0);
  // Where the pointer went (a pixel of the screen is a little more than one of the board's).
  const f = await el(app, "cena");
  expect(Math.abs(f.x - 100) <= 2 && Math.abs(f.y - 50) <= 2, `the scene at ${f.x}, ${f.y}`).toBe(true);
  const m = await el(app, "foto");
  expect([m.x - f.x, m.y - f.y, m.width, m.height]).toEqual([0, 0, 800, 600]);
  const n = await el(app, "nota");
  expect([n.x - f.x, n.y - f.y]).toEqual([410, 410]);
  // The map still locked; the scene's record as it was (its walls and points relative to its corner).
  expect(await mapLocked(app)).toEqual(lock0);
  const sc = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "cena").customData.canvas.verso.scene);
  expect(sc.walls).toEqual(WALLS);
  expect(sc.teleports).toEqual(TELEPORTS);
  await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
  await expect.poll(async () => near(await doorsOff(app)), { message: "the doors' buttons on their walls" }).toBe(true);
  // Another edit (a card moved): the doors stay on their walls, never gone.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "nota" ? { ...e, x: e.x + 10, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)),
      captureUpdate: "IMMEDIATELY",
    });
  });
  await expect.poll(async () => (await el(app, "nota")).x).toBe(n.x + 10);
  await expect(page.locator(".board-door")).toHaveCount(2);
  await expect.poll(async () => near(await doorsOff(app)), { message: "the doors' buttons on their walls" }).toBe(true);
  // Saved: the file's scene where it went.
  await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((x) => x.id === "cena").x, { timeout: 8000 }).toBe(f.x);
  // Undo: the card's step, then the scene's in one.
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await el(app, "nota")).x).toBe(n.x);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => [Math.round((await el(app, "cena")).x), Math.round((await el(app, "foto")).x), Math.round((await el(app, "nota")).x)]).toEqual([0, 0, 410]);
  await expect.poll(async () => near(await doorsOff(app)), { message: "the doors' buttons on their walls" }).toBe(true);
  expect(await mapLocked(app)).toEqual(lock0);
});

test("Mover mapa in Desenho's menu and in another mode's; Esc gives it up and puts the scene back", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a computer's right button");
  await openBoard(app);
  const at = await app.toPage(650, 300);
  const lock0 = await mapLocked(app);
  // Desenho: Excalidraw's own menu, its first items.
  await app.railMode("draw");
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.locator('.context-menu [data-testid="board-menu-map-move"]')).toHaveText("Mover mapa");
  await expect(page.locator('.context-menu [data-testid="board-menu-map-lock"]')).toHaveText("Destravar mapa");
  await page.locator('.context-menu [data-testid="board-menu-map-move"] button').click();
  await expect(page.getByTestId("board-map-move")).toBeVisible();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + 30, { steps: 4 });
  await expect.poll(async () => Math.round((await el(app, "cena")).x)).not.toBe(0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.getByTestId("board-map-move")).toHaveCount(0);
  await expect.poll(async () => [Math.round((await el(app, "cena")).x), Math.round((await el(app, "foto")).x)]).toEqual([0, 0]);
  // Paredes: this layer's own small menu.
  await app.railMode("walls");
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.getByTestId("board-map-menu-map-move")).toHaveText("Mover mapa");
  await page.getByTestId("board-map-menu-map-move").click();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 80, at.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await el(app, "foto")).x)).toBeGreaterThan(0);
  expect(await mapLocked(app)).toEqual(lock0);
});

test("a player is never offered Mover mapa", async ({ app, page }, info) => {
  test.skip(!["chromium"].includes(info.project.name), "one engine is enough");
  await page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=player");
  await app.page.evaluate(async (p) => {
    const c = new OffscreenCanvas(800, 600);
    c.getContext("2d").fillRect(0, 0, 800, 600);
    window.__harness.core.put(p, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, "Mundo/Mapa.png");
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [GROUP, { ...MAP, file: "Mundo/Mapa.png" }], edges: [] }));
  await app.folderChanged(["Mundo/Cena.canvas", "Mundo/Mapa.png"], true);
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const at = await app.toPage(400, 300);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("board-empty-menu-map-move")).toHaveCount(0);
  await expect(page.getByTestId("board-map-menu-map-move")).toHaveCount(0);
  await expect(page.getByTestId("board-map-move")).toHaveCount(0);
});
