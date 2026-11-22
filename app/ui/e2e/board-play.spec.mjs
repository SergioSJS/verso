// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board with a scene, played on (ADR 0124: one board for everyone, the
// mode rail, Jogar removed), and "Trazer todos aqui" (ADR 0121 item 13, T7b;
// ADR 0124 item 6, Juntar), as lesson 26 teaches them: a board with a scene
// opens in Tokens mode with its tokens drawn (the game master's hidden one
// said), a drag on the map pans it, Esc never changes the mode, and none of
// it writes the file. In a room, "Trazer todos aqui" tells a rectangle and a
// number (never an id), and when the game master brings this window its
// camera goes there (a jump with reduced motion), says so politely, waits
// for a drag in progress, and "Voltar para onde eu estava" returns. On a
// desktop and at a phone's size (390 × 844).

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const BOARD = "Cena.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 1400, height: 1000 };
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin", bar: false } } };
const HID = { id: "g2", type: "file", file: "Goblin.md", x: 420, y: 140, width: 70, height: 70, verso: { secret: true, token: { size: 1, name: "Emboscada" } } };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n";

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

async function openBoard(app, { live = false } = {}) {
  await app.open("");
  if (live) {
    await app.page.evaluate(() => (window.__harness.rooms.up = true));
    await app.page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mapa.png", PNG]);
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside(BOARD, layout({ nodes: [GROUP, MAP, ONE, HID], edges: [] }));
  await app.folderChanged(["Goblin.md", BOARD, "Mapa.png"], true);
  await expect(app.page.locator("#notes")).toContainText(BOARD);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

const pressed = (page) => page.getByTestId("board-rail").locator('.board-rail-btn[aria-pressed="true"]').getAttribute("data-mode");
const boardView = (page) => page.evaluate(() => {
  const s = window.__VERSO_TEST__.board.getAppState();
  return { x: s.scrollX, y: s.scrollY, z: s.zoom.value };
});
/** A free spot of the map (no token there), on the page, under the Tokens layer. */
async function floor(app, page) {
  const p = await app.toPage(700, 600);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".board-tokens-mode") !== null, [p.x, p.y]), "the map's spot is the Tokens layer's").toBe(true);
  return p;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    // Was Jogar's "Play opens on its own screen" (2026-11-17): the board is
    // the screen now. Jogar's own zoom keys and buttons (+ − 0, Mais) and
    // "Preparar gives the board back where Play was" went with Jogar.
    test("the board with a scene: Tokens mode, its tokens drawn (the hidden one said), a drag pans, Esc keeps the mode; the file is never touched", async ({ app, page }) => {
      await openBoard(app);
      const before = await app.file(BOARD);
      expect(await pressed(page)).toBe("tokens");
      // Both tokens: the game master's window draws the hidden one dimmed, and says so.
      await expect(page.getByTestId("board-token")).toHaveCount(2);
      await expect(page.locator('[data-testid="board-token"][data-token="g2"]')).toHaveClass(/is-hidden/);
      await expect(page.locator('[data-testid="board-token"][data-token="g2"]')).toHaveAttribute("aria-label", /escondido dos jogadores/);
      // A drag on the map moves the board's view, nothing else.
      const v0 = await boardView(page);
      const c = await floor(app, page);
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 40, c.y + 30, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => (await boardView(page)).x).toBeGreaterThan(v0.x);
      // Esc never changes the mode (a stray key would lose the table).
      await page.getByTestId("board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      expect(await pressed(page)).toBe("tokens");
      // Opened, panned, pressed: the file as it was, byte for byte.
      await page.waitForTimeout(600);
      expect(await app.file(BOARD)).toBe(before);
    });
  });
}

test("a board with no scene has no rail, no table bar and no Trazer todos aqui", async ({ app, page }) => {
  await app.open("");
  await app.writeOutside(BOARD, layout({ nodes: [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 50, height: 50 }], edges: [] }));
  await app.folderChanged([BOARD], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect(page.getByTestId("board-rail")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-bring")).toHaveCount(0);
  await expect(page.getByTestId("board-rail-bring")).toHaveCount(0);
});

test("the game master brings everyone here: a rectangle and a number, never an id, put down again", async ({ app, page }) => {
  await openBoard(app, { live: true });
  await page.getByTestId("board-scene-bar-bring").click();
  const sent = await page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.getLocalState().bring);
  expect(Object.keys(sent).sort()).toEqual(["n", "rect"]);
  expect(sent.rect).toHaveLength(4);
  expect(sent.rect.every(Number.isFinite)).toBe(true);
  expect(sent.rect[2]).toBeGreaterThan(0);
  expect(JSON.stringify(sent)).not.toMatch(/g1|g2|cena|foto/);
  // Put down after a few seconds, so a window that comes later is not moved by it.
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.getLocalState().bring ?? null), { timeout: 8000 }).toBeNull();
  // The selected element is the place, a hidden one never; the rail's foot is the same act.
  await app.select("g1");
  await page.getByTestId("board-rail-bring").click();
  const one = await page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.getLocalState().bring.rect);
  expect(one[2]).toBeLessThan(400);
  expect(one[0]).toBeLessThan(140);
  await app.select("g2");
  await page.getByTestId("board-scene-bar-bring").click();
  const hid = await page.evaluate(() => window.__VERSO_TEST__.boardRoom.awareness.getLocalState().bring.rect);
  expect(hid[0] + hid[2]).toBeGreaterThan(0);
  expect(hid[2]).toBeGreaterThan(400);
});

test("when the game master brings this window, the camera goes there, is said politely, and Back returns", async ({ app, page }) => {
  await openBoard(app, { live: true });
  const home = await boardView(page);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [1000, 600, 300, 200], n: 1 } }));
  const said = page.getByTestId("board-bring-said");
  await expect(said).toHaveText("O mestre moveu a sua visão.");
  // The place is in view, and the camera is no longer where it was.
  await expect
    .poll(async () => {
      const v = await boardView(page);
      const r = await page.evaluate(() => document.querySelector(".excalidraw").getBoundingClientRect());
      return [-v.x <= 1000 + 1, -v.x + r.width / v.z >= 1300 - 1, -v.y <= 600 + 1, -v.y + r.height / v.z >= 800 - 1];
    }, { timeout: 4000 })
    .toEqual([true, true, true, true]);
  // The same call again is not a new one; a new number is. The way back stays the first place.
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [1000, 600, 300, 200], n: 1 } }));
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [0, 0, 300, 200], n: 2 } }));
  await page.getByTestId("board-bring-back").click();
  await expect(said).toHaveText("");
  await expect
    .poll(async () => {
      const v = await boardView(page);
      return Math.abs(v.x - home.x) < 1 && Math.abs(v.y - home.y) < 1 && Math.abs(v.z - home.z) < 0.001;
    }, { timeout: 4000 })
    .toBe(true);
  // What is not a bring moves nothing. The glide back ends within a pixel of
  // home before it rests: wait until two reads apart agree, so `still` is the
  // view at rest and not the glide's last frames under a loaded run.
  let still = await boardView(page);
  await expect
    .poll(async () => {
      await page.waitForTimeout(150);
      const v = await boardView(page);
      const same = v.x === still.x && v.y === still.y && v.z === still.z;
      still = v;
      return same;
    }, { timeout: 4000 })
    .toBe(true);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [1, 2, 0, 5], n: 3 } }));
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: "aqui", n: 4 }));
  await page.waitForTimeout(600);
  expect(await boardView(page)).toEqual(still);
  await expect(page.getByTestId("board-bring-back")).toHaveCount(0);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("the camera jumps at once, and the Dismiss button leaves the way back", async ({ app, page }) => {
    await openBoard(app, { live: true });
    const home = await boardView(page);
    await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [1000, 600, 300, 200], n: 1 } }));
    await expect(page.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.");
    // No glide: the camera is already there on the next frame.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const v = await boardView(page);
    expect(v.z).toBeGreaterThan(home.z);
    await page.getByTestId("board-bring-dismiss").click();
    await expect(page.getByTestId("board-bring-back")).toHaveCount(0);
    expect(await boardView(page)).toEqual(v);
  });
});

// Jogar's "a viewer in the play view is moved inside the scene, and a place
// off the scene hands over to the board" went with Jogar: there is no play
// view to hand over from; the board's camera going to the place is the test
// above ("when the game master brings this window…").

test("a drag in progress is not dropped by the camera: the move waits for the pointer", async ({ app, page }) => {
  await openBoard(app, { live: true });
  const z0 = (await boardView(page)).z;
  // A pan begun in Tokens mode, the pointer still down.
  const c = await floor(app, page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 20, c.y + 10, { steps: 3 });
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await page.waitForTimeout(500);
  expect((await boardView(page)).z).toBeCloseTo(z0, 3);
  await page.mouse.up();
  await expect.poll(async () => (await boardView(page)).z, { timeout: 4000 }).toBeGreaterThan(z0 * 2);
});
