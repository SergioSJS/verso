// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play view and "Bring everyone here" (ADR 0121 item 13, steps T7a and
// T7b), as lesson 26's "The play view" teaches them: "Open the scene" shows
// the scene's map, grid and tokens on a screen of its own, moved by drag,
// wheel and keys (arrows, + and −, 0), closed by Esc, and never writes the
// file; the game master's hidden token is drawn dimmed and said. In a room,
// "Bring everyone here" tells a rectangle and a number (never an id), and
// when a friend brings this window it moves the camera (a jump with reduced
// motion), says so politely, waits for a drag in progress, and "Back to where
// I was" returns. At a phone's size (390 x 844) all of it is reached from the
// ⋯ sheet and touched.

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
}

/** Open the scene: a button on a desktop, a verb of the ⋯ sheet on a phone. */
async function openScene(page, phone) {
  if (phone) {
    await page.locator(".pane.focused .phone-title").click();
    const verb = page.locator('.phone-sheet-board [data-verb="play"]');
    await expect(verb).toBeVisible();
    await verb.click();
  } else {
    await page.getByTestId("board-scene-bar-play").click();
  }
  await expect(page.getByTestId("board-play")).toBeVisible();
}

const stage = (page) => page.getByTestId("board-play-stage");
const scroll = async (page) => (await stage(page).getAttribute("data-scroll")).split(",").map(Number);
const zoom = async (page) => Number(await stage(page).getAttribute("data-zoom"));
const boardView = (page) => page.evaluate(() => {
  const s = window.__VERSO_TEST__.board.getAppState();
  return { x: s.scrollX, y: s.scrollY, z: s.zoom.value };
});

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("Play opens on its own screen: map, grid, tokens; keys move it; Esc stays; Preparar gives the board back where Play was; the file is never touched", async ({ app, page }) => {
      await openBoard(app);
      const before = await app.file(BOARD);
      await openScene(page, size !== null);
      await expect(page.getByTestId("board-play")).toBeFocused();
      await expect(page.getByTestId("board-play-map-view")).toBeVisible();
      await expect(page.getByTestId("board-play-grid")).toBeVisible();
      // Both tokens: the game master's window draws the hidden one dimmed, and says so.
      await expect(page.getByTestId("board-play-token")).toHaveCount(2);
      await expect(page.locator('[data-testid="board-play-token"].is-hidden')).toContainText("escondido dos jogadores");
      await expect(page.getByTestId("board-play-said")).toHaveText("2 tokens na cena");
      // Opened where the board was looking (or fitted); 0 fits the whole scene.
      await stage(page).focus();
      await page.keyboard.press("0");
      const box = await stage(page).boundingBox();
      await expect.poll(async () => 1400 * (await zoom(page))).toBeLessThanOrEqual(box.width + 1);
      const z0 = await zoom(page);
      expect(1400 * z0).toBeLessThanOrEqual(box.width + 1);
      expect(1000 * z0).toBeLessThanOrEqual(box.height + 1);
      // The keys, with the stage focused: zoom, move, fit again.
      await stage(page).focus();
      await page.keyboard.press("+");
      await expect.poll(() => zoom(page)).toBeGreaterThan(z0);
      const x0 = (await scroll(page))[0];
      await page.keyboard.press("ArrowRight");
      await expect.poll(async () => (await scroll(page))[0]).toBeLessThan(x0);
      await page.keyboard.press("0");
      await expect.poll(() => zoom(page)).toBeCloseTo(z0, 3);
      // The buttons do the same, by a finger or a click (on a phone behind "Mais").
      if (size) await page.getByTestId("board-play-more").click();
      await page.getByTestId("board-play-in").click();
      await expect.poll(() => zoom(page)).toBeGreaterThan(z0);
      if (size) await page.getByTestId("board-play-more").click();
      await page.getByTestId("board-play-fit").click();
      await expect.poll(() => zoom(page)).toBeCloseTo(z0, 3);
      // A drag moves the map.
      const s0 = await scroll(page);
      const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 40, c.y + 30, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => (await scroll(page))[0]).toBeGreaterThan(s0[0]);
      // Esc never leaves Play (a stray key would lose the table).
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-play")).toBeVisible();
      // Preparar gives the board back, looking where Play was: the same middle.
      const [sx, sy] = await scroll(page);
      const z1 = await zoom(page);
      const mid = { x: box.width / (2 * z1) - sx, y: box.height / (2 * z1) - sy };
      await page.getByTestId("board-play-prepare").click();
      await expect(page.getByTestId("board-play")).toBeHidden();
      const b = await boardView(page);
      const vw = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().width);
      const vh = await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().height);
      expect(Math.abs(vw / (2 * b.z) - b.x - mid.x)).toBeLessThan(2);
      expect(Math.abs(vh / (2 * b.z) - b.y - mid.y)).toBeLessThan(2);
      expect(await app.file(BOARD)).toBe(before);
    });
  });
}

test("a board with no scene has no play view", async ({ app, page }) => {
  await app.open("");
  await app.writeOutside(BOARD, layout({ nodes: [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 50, height: 50 }], edges: [] }));
  await app.folderChanged([BOARD], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect(page.getByTestId("board-scene-bar-play")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-bring")).toHaveCount(0);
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
  // The selected element is the place, a hidden one never.
  await app.select("g1");
  await page.getByTestId("board-scene-bar-bring").click();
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
  // What is not a bring moves nothing.
  const still = await boardView(page);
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

test("a viewer in the play view is moved inside the scene, and a place off the scene hands over to the board", async ({ app, page }) => {
  await openBoard(app, { live: true });
  await openScene(page, false);
  const z0 = await zoom(page);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await expect.poll(() => zoom(page), { timeout: 4000 }).toBeGreaterThan(z0 * 2);
  await expect(page.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.");
  await page.getByTestId("board-bring-back").click();
  await expect.poll(() => zoom(page), { timeout: 4000 }).toBeCloseTo(z0, 3);
  // A place beyond the scene: the board takes them there.
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [5000, 5000, 300, 200], n: 2 } }));
  await expect(page.getByTestId("board-play")).toBeHidden({ timeout: 4000 });
});

test("a drag in progress is not dropped by the camera: the move waits for the pointer", async ({ app, page }) => {
  await openBoard(app, { live: true });
  await openScene(page, false);
  const box = await stage(page).boundingBox();
  const z0 = await zoom(page);
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 110, { steps: 3 });
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await page.waitForTimeout(500);
  expect(await zoom(page)).toBeCloseTo(z0, 3);
  await page.mouse.up();
  await expect.poll(() => zoom(page), { timeout: 4000 }).toBeGreaterThan(z0 * 2);
});
