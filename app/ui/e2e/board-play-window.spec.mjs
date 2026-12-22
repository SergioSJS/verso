// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The player window (ADR 0121 item 13, step T7b'; ADR 0124 R6, the TV), as
// lesson 26's "A window for the players' screen" teaches it: the lens's page
// opened for a screen shows the board itself as the chosen player is served
// it — read-only, in Tokens mode with no rail (the canvas pans, nothing is
// selected or moved), no bar, no tool, nothing of the app's frame —, says
// whose eyes in a small corner, has full screen by a button or F, lands on
// the scene it was opened for, follows the game master's "Trazer todos aqui"
// at once with no question and no way back, and waits, saying so, until
// there is a scene. Painted pixels at a desktop, a tablet and 390 × 844,
// light and dark. The page is marked by the lens's page (`lensPage.ts`) with
// the attributes set here; what the server serves it is `tests_lens_play.rs`
// and e2e-server/board-play-window (the canaries: nothing hidden reaches it).

import { test, expect } from "./fixtures.mjs";
import { drawDungeon } from "./board-vtt-dungeon.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = "Cena.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, map: "foto", grid: GRID } } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 1400, height: 980 };
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin", bar: false } } };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n";
const OUT = process.env.SHOTS;

/** The board's own layout (a room is joined only for a file laid out as Verso lays it). */
function laid(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => laid(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + laid(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${laid(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${laid(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}
const layout = (nodes) => laid({ nodes, edges: [] });

/** The page as the lens's page makes it for a screen. */
async function asWindow(page, scene = null) {
  await page.evaluate((s) => {
    const d = document.documentElement.dataset;
    d.playWindow = "1";
    d.playAs = "Bia";
    if (s) d.playScene = s;
  }, scene);
}

async function openBoard(app, nodes, { scene = null, live = true } = {}) {
  await app.open("");
  if (live) {
    await app.page.evaluate(() => (window.__harness.rooms.up = true));
    await app.page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await asWindow(app.page, scene);
  await drawDungeon(app.page, "Mapa.png");
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside(BOARD, layout(nodes));
  await app.folderChanged(["Goblin.md", BOARD, "Mapa.png"], true);
  await expect(app.page.locator("#notes")).toContainText(BOARD);
  // The TV's page covers the app's frame (a real one opens its board from
  // the address): the switcher's field is focused, not tapped through it.
  await app.key("Mod+p");
  const field = app.page.getByRole("combobox", { name: "Abrir…" });
  await field.focus();
  await field.fill("Cena");
  await expect(app.page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await field.press("Enter");
  await app.boardReady();
  await app.settledView();
}

const view = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    return { x: s.scrollX, y: s.scrollY, z: s.zoom.value, w: s.width, h: s.height };
  });
/** The board's rectangle in view. */
const rectOf = (v) => ({ x: -v.x, y: -v.y, width: v.w / v.z, height: v.h / v.z });

/** Distinct colours on a row of the painted page: the map is drawn when there are many. */
async function colours(page, box) {
  const png = await page.screenshot({ clip: box });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 7) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
    return seen.size;
  }, png.toString("base64"));
}

test("the window is the board by itself: no rail, no bar, no tool, no way back, saying whose eyes", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE]);
  const bar = page.getByTestId("board-tv-bar");
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("board-tv-as")).toHaveText("Vendo como Bia");
  // The board fills the page, over whatever the app draws.
  const box = await page.locator(".board-root").boundingBox();
  const vp = page.viewportSize();
  expect(box).toEqual({ x: 0, y: 0, width: vp.width, height: vp.height });
  // Tokens mode with no rail: no rail, no sub-rail, no top bar, no
  // Excalidraw tool, nothing of Jogar.
  for (const id of ["board-rail", "board-rail-sub", "board-scene-bar", "board-scene-bar-player", "board-scene-bar-window", "board-scene-bar-bring", "board-play", "board-play-stage"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator(".excalidraw .App-toolbar").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(".excalidraw .layer-ui__wrapper").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(".board-tokens-mode")).toHaveCount(1);
  // It shows the scene: fitted round it.
  const r = rectOf(await view(page));
  expect(r.x).toBeLessThanOrEqual(1);
  expect(r.x + r.width).toBeGreaterThanOrEqual(1399);
  // Esc gives nothing back, and nothing is selected by a click on the token.
  await page.keyboard.press("Escape");
  await expect(bar).toBeVisible();
  const tok = page.locator('[data-token-id="g1"], .board-token').first();
  if (await tok.count()) {
    const tb = await tok.boundingBox();
    await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
    expect(await page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual([]);
    await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
  }
  // A drag pans the board (Tokens mode's pan), and moves no element.
  const before = JSON.stringify(await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().map((e) => [e.id, e.x, e.y])));
  const v0 = await view(page);
  await page.mouse.move(vp.width / 2, vp.height / 2);
  await page.mouse.down();
  await page.mouse.move(vp.width / 2 - 120, vp.height / 2 - 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await view(page)).x - v0.x)).toBeGreaterThan(20);
  expect(JSON.stringify(await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().map((e) => [e.id, e.x, e.y])))).toBe(before);
});

test("no chrome of the app lies over the window: its corner and the board are the top of the page (scenario 15, 2026-11-18)", async ({ app, page }) => {
  const OTHER = { ...GROUP, id: "torre", label: "Torre", x: 2000, verso: { scene: { version: 1, grid: GRID } } };
  await openBoard(app, [GROUP, OTHER, MAP, ONE]);
  const bar = page.getByTestId("board-tv-bar");
  await expect(bar).toBeVisible();
  const b = await bar.boundingBox();
  const vp = page.viewportSize();
  const pts = [[b.x + 4, b.y + b.height / 2], [b.x + b.width / 2, b.y + b.height / 2], [b.x + b.width - 4, b.y + b.height / 2]];
  const boardPts = [[8, 8], [vp.width / 2, 8], [8, vp.height - 8], [vp.width - 8, vp.height - 8], [vp.width / 2, vp.height / 2]];
  const hits = await page.evaluate(([ps, qs]) => ({
    corner: ps.map(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="board-tv-bar"]') !== null),
    board: qs.map(([x, y]) => {
      const e = document.elementFromPoint(x, y);
      return e?.closest(".board-root") ? "board" : `${e?.tagName}.${e?.className}`;
    }),
  }), [pts, boardPts]);
  expect(hits.corner).toEqual([true, true, true]);
  expect(hits.board).toEqual(["board", "board", "board", "board", "board"]);
  // The pane's tabs and the app's frame are not drawn in this window at all.
  await expect(page.locator(".pane .tab-name").filter({ visible: true })).toHaveCount(0);
  for (const chrome of ["aside.right", ".work > .status-bar", "#ribbon"]) await expect(page.locator(chrome)).toBeHidden();
});

test("full screen is a button and F, said and toggled", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE]);
  const full = page.getByTestId("board-tv-full");
  await expect(full).toHaveAttribute("aria-pressed", "false");
  await expect(full).toHaveAttribute("aria-label", "Tela cheia");
  await full.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(full).toHaveAttribute("aria-label", "Sair da tela cheia");
  await page.locator(".board-tokens-mode").focus();
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(full).toHaveAttribute("aria-pressed", "false");
});

test("a window that changes size fits the scene again; a view moved since keeps what was in its middle", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "a phone's screen has one size");
  await page.setViewportSize({ width: 900, height: 600 });
  await openBoard(app, [GROUP, MAP, ONE]);
  const mid = async () => {
    const r = rectOf(await view(page));
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
  };
  await expect.poll(async () => (await mid()).x).toBeCloseTo(700, -1);
  const small = await view(page);
  await page.setViewportSize({ width: 1500, height: 950 });
  // Whole, in the middle, and larger: not in a corner at the old size.
  await expect.poll(async () => (await view(page)).z).toBeGreaterThan(small.z * 1.3);
  await expect.poll(async () => (await mid()).x).toBeCloseTo(700, -1);
  const big = await mid();
  expect(big.y).toBeCloseTo(500, -1);
  expect(big.w).toBeGreaterThanOrEqual(1400);
  expect(big.h).toBeGreaterThanOrEqual(1000);
  // Brought to a place by the game master: that place stays in the middle.
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await expect.poll(async () => (await mid()).x, { timeout: 4000 }).toBeCloseTo(200, -1);
  await page.waitForTimeout(500);
  const there = await view(page);
  await page.setViewportSize({ width: 1000, height: 640 });
  await expect.poll(async () => (await view(page)).w).toBeLessThan(there.w);
  await expect.poll(async () => (await mid()).x).toBeCloseTo(200, -1);
  expect((await mid()).y).toBeCloseTo(175, -1);
});

test("it lands on the scene it was opened for", async ({ app, page }) => {
  const OTHER = { ...GROUP, id: "torre", label: "Torre", x: 3000, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
  await openBoard(app, [GROUP, OTHER, MAP, ONE], { scene: "torre" });
  await expect(page.getByTestId("board-tv-bar")).toBeVisible();
  await expect.poll(async () => {
    const r = rectOf(await view(page));
    return r.x + r.width / 2;
  }).toBeCloseTo(3350, -1);
});

test("it follows the game master's bring at once: no question, no way back; a place off every scene moves nothing", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE]);
  const z0 = (await view(page)).z;
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await expect.poll(async () => (await view(page)).z, { timeout: 4000 }).toBeGreaterThan(z0 * 2);
  // No question and no way back: nobody stands at the TV.
  await expect(page.getByTestId("board-bring-ask")).toHaveCount(0);
  await expect(page.getByTestId("board-bring-back")).toHaveCount(0);
  await expect(page.getByTestId("board-tv-bar")).toBeVisible();
  const v1 = await view(page);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [9000, 9000, 300, 200], n: 2 } }));
  await page.waitForTimeout(700);
  expect(await view(page)).toEqual(v1);
});

test("with no scene served it waits and says so; the scene shows when it comes", async ({ app, page }) => {
  await openBoard(app, [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 50, height: 50 }], { live: false });
  await expect(page.getByTestId("board-tv-wait")).toBeVisible();
  await expect(page.getByTestId("board-tv-wait")).toContainText("Esperando o mestre mostrar uma cena");
  await app.writeOutside(BOARD, layout([GROUP, MAP, ONE]));
  await app.folderChanged([BOARD], true);
  await expect(page.getByTestId("board-tv-wait")).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(async () => rectOf(await view(page)).width).toBeGreaterThan(1300);
});

test("a plain board window (not the player window) has the rail and no corner of the TV", async ({ app, page }) => {
  await app.open("");
  await drawDungeon(page, "Mapa.png");
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside(BOARD, layout([GROUP, MAP, ONE]));
  await app.folderChanged(["Goblin.md", BOARD, "Mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await expect(page.getByTestId("board-tv-bar")).toHaveCount(0);
  // Outside a table on a server there is no player to choose: no button for it.
  await expect(page.getByTestId("board-scene-bar-window")).toHaveCount(0);
});

test.describe("@layout the TV's painted pixels, light and dark", () => {
  for (const scheme of ["light", "dark"]) {
    test(`${scheme}: the map is painted under the corner, nothing over it`, async ({ app, page }, info) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openBoard(app, [GROUP, MAP, ONE]);
      const vp = page.viewportSize();
      const corner = await page.getByTestId("board-tv-bar").boundingBox();
      // Inside the page, in its top right corner, small.
      expect(corner.x + corner.width).toBeLessThanOrEqual(vp.width);
      expect(corner.y).toBeGreaterThanOrEqual(0);
      expect(corner.width).toBeLessThan(vp.width * 0.9);
      expect(corner.height).toBeLessThan(80);
      // The corner's words are not cut.
      expect(await page.getByTestId("board-tv-as").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      // The map is drawn in the middle: many colours, not a blank page.
      await page.waitForTimeout(400);
      const mid = { x: Math.round(vp.width * 0.25), y: Math.round(vp.height * 0.35), width: Math.round(vp.width * 0.5), height: Math.round(vp.height * 0.3) };
      expect(await colours(page, mid)).toBeGreaterThan(6);
      if (OUT) await page.screenshot({ path: `${OUT}/tv-${scheme}-${info.project.name}.png` });
    });
  }
});
