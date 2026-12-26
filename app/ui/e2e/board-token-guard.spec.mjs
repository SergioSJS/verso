// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's guard of a token and Tokens mode (ADR 0121 P0, the table's
// redesign; ADR 0124 item 13: board-play-mode.spec.mjs's guard cases, its
// Jogar cases on the board since Jogar was removed in R7), against the
// harness:
// - in Desenho a token is never "entered" and Excalidraw draws no resize or
//   rotation handle for it: the mechanism (its `croppingElementId` naming
//   the token) is held here, so a later Excalidraw that changes it fails
//   this spec, not a game; a drag from where a corner handle would be
//   resizes nothing (board/tokenGuard.ts);
// - in Tokens mode a click selects a token, the right button (a finger's
//   second tap) shows its HUD round it, Esc lets go of the HUD then the
//   selection and never changes the mode; a token far smaller than a finger
//   is still hit by one;
// - a table player lands on the board in Tokens mode, and her page has no
//   door, no wall and no hidden token (the canary of P0-4, Jogar's before);
// - the game master's board has the walls switch, the doors and Pausar in
//   the top bar (on a phone behind ⋯, in the bar's order);
// - the arrows and W A S D move the selected token one cell a press, the
//   HUD's buttons included, the map still;
// - Delete never takes a token off in Tokens mode; the HUD's Tirar do board
//   does, said over the board, and Desfazer puts it back;
// - the acceptance gate's fixes (2026-11-17): one bar docked above the
//   canvas, one row (now the tab's own header row, 2026-11-20); the token's
//   panel beside its token (D3); names from 20 px of token (D4).
//
// Jogar's own cases that went with it (no board twin): "Preparar leaves",
// Play's "no jump between the modes" (one board, no second view), and
// "Play opens with cells of 32 px at least" (Jogar's opening zoom; a
// player's landing on the board is landCam's, e2e/board-rail-play.spec.mjs);
// a token winning over a door at a low zoom on a phone is the board's in
// e2e/board-touch-reach.spec.mjs.
// "Delete in Preparar" went with Preparar: in Tokens mode Delete is refused
// (R2) and in Desenho a token is untouchable (answer 5, Travar); the HUD's
// Tirar do board, with its line and Desfazer, is the way, tested below.

import { test, expect } from "./fixtures.mjs";
import { hudRound } from "./hud.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
// A second door right beside the token (zqnear): on a phone at a low zoom a
// tap on the token once landed on such a door (the gate's D1).
const WALLS = { version: 1, segments: [{ id: "zqwall", line: [700, 0, 700, 1000] }, { id: "zqdoor", line: [700, 420, 700, 490], door: { secret: true } }, { id: "zqnear", line: [215, 140, 215, 210], door: {} }] };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, walls: WALLS } } };
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";
const GOB = "---\ntipo: criatura\n---\n# Zqgoblin\n";

const board = (dir) => ({
  nodes: [
    GROUP,
    { id: "t1", type: "file", file: `${dir}Heroina.md`, x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    { id: "zqhidden", type: "file", file: `${dir}Goblin.md`, x: 980, y: 420, width: 70, height: 70, color: "1", verso: { token: { size: 1 }, secret: true } },
  ],
  edges: [],
});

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

async function openBoard(app, dir = "") {
  await app.writeOutside(`${dir}Heroina.md`, NOTE);
  await app.writeOutside(`${dir}Goblin.md`, GOB);
  await app.writeOutside(`${dir}Cena.canvas`, layout(board(dir)));
  await app.folderChanged([`${dir}Heroina.md`, `${dir}Goblin.md`, `${dir}Cena.canvas`], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

async function furnishTable(app, who) {
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

const state = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const t = window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1");
    return { cropping: s.croppingElementId ?? null, entered: s.activeEmbeddable?.state === "active", w: t.width, h: t.height, angle: t.angle, selected: Object.keys(s.selectedElementIds) };
  });

const rect = (page, sel) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; });
/** The rows a bar's buttons sit on (one row: 1). */
const rowsOf = (page, testId) => page.getByTestId(testId).evaluate((b) => new Set([...b.querySelectorAll("button, select")].map((e) => Math.round(e.getBoundingClientRect().top / 8))).size);

/** Bia's (t1's) HUD in Tokens mode: a right click, a finger's second tap. */
async function hudOn(app, page, phone) {
  const c = await app.centerOf("t1");
  if (phone) {
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(700);
    await page.touchscreen.tap(c.x, c.y);
  } else await page.mouse.click(c.x, c.y, { button: "right" });
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
}
const picked = (page) => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds).filter((k) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[k]));
const boardToken = (page, id) => page.locator(`[data-testid="board-token"][data-token="${id}"]`);
/** A top bar's icon: on the row, or behind its ⋯ where the row is short. */
async function barAct(page, id) {
  const b = page.getByTestId("board-scene-bar").getByTestId(id);
  if ((await b.count()) > 0 && (await b.isVisible())) return b;
  await page.getByTestId("board-scene-bar-more").click();
  return page.getByTestId("board-scene-bar-more-menu").getByTestId(id);
}

test.describe("the gate's fixes on a desktop", () => {
  test("one docked bar, one row, above the canvas; the token's panel beside its token, its name in it at 50 %", async ({ app, page }, info) => {
    test.skip(info.project.name !== "chromium", "measured once");
    await app.open("");
    await openBoard(app);
    // D5: one row, above the canvas.
    const bar = await rect(page, '[data-testid="board-scene-bar"]');
    const canvas = await rect(page, ".board-canvas");
    expect(bar.b).toBeLessThanOrEqual(canvas.y + 0.5);
    expect(await rowsOf(page, "board-scene-bar")).toBe(1);
    // D3: the panel within 90 px of the token, inside the pane.
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 100, scrollY: 100, zoom: { value: 0.5 } } }));
    await page.waitForTimeout(200);
    await hudOn(app, page, false);
    const panel = await rect(page, '[data-testid="board-token-panel"]');
    const v = await app.view();
    const t = { l: (140 + v.scrollX) * v.zoom + v.left, t: (140 + v.scrollY) * v.zoom + v.top, s: 70 * v.zoom };
    const dx = Math.max(0, panel.x - (t.l + t.s), t.l - panel.r);
    const dy = Math.max(0, panel.y - (t.t + t.s), t.t - panel.b);
    expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(90);
    expect(panel.r).toBeLessThanOrEqual(canvas.r);
    await expect(page.locator('.board-card-slot[data-card="t1"] .board-token.is-selected')).toBeVisible();
    // D4: at 50 % (35 px tokens) the name shows — in the HUD, the token
    // acted on (a token is pure at rest, 2026-11-24: no plate under it).
    await expect(page.getByTestId("board-token-panel-name")).toHaveText(/Hero[íi]na/);
    await expect(page.locator("[data-token-plate], .board-play-plate")).toHaveCount(0);
  });
});

test.describe("in Desenho (the guard)", () => {
  test("a token is never entered, and shows no handle: a drag from a corner resizes nothing", async ({ app, page }, info) => {
    test.skip(info.project.name !== "chromium" && info.project.name !== "webkit", "a mouse's handles");
    await app.open("");
    await openBoard(app);
    await app.railMode("draw");
    await app.select("t1");
    await expect.poll(() => state(page)).toMatchObject({ cropping: "t1", entered: false, selected: ["t1"] });
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    // Excalidraw's shape properties never show for a token.
    await expect(page.locator(".board-canvas .selected-shape-actions-container")).toBeHidden();
    // A second click, as Excalidraw enters an embeddable: still not entered.
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(200);
    expect((await state(page)).entered).toBe(false);
    // Where the south-east handle would be: a drag there resizes nothing.
    await app.select("t1");
    const v = await app.view();
    const corner = await app.toPage(140 + 70 + 6 / v.zoom, 140 + 70 + 6 / v.zoom);
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 60, corner.y + 60, { steps: 5 });
    await page.mouse.up();
    const after = await state(page);
    expect([after.w, after.h, after.angle]).toEqual([70, 70, 0]);
  });

  // Atlas bug hunt 2026-12-03: two tokens selected kept Excalidraw's
  // handles, not drawn, and a drag from the selection's corner resized both.
  test("two tokens selected: no handle either, a drag from the selection's corner resizes nothing", async ({ app, page }, info) => {
    test.skip(info.project.name !== "chromium" && info.project.name !== "webkit", "a mouse's handles");
    await app.open("");
    await openBoard(app);
    await app.railMode("draw");
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { t1: true, zqhidden: true } } }));
    await expect.poll(() => state(page)).toMatchObject({ cropping: "t1" });
    const v = await app.view();
    // The two boxes' corner: zqhidden's south-east (980 + 70, 420 + 70).
    const corner = await app.toPage(1050 + 6 / v.zoom, 490 + 6 / v.zoom);
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 60, corner.y + 60, { steps: 5 });
    await page.mouse.up();
    const sizes = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.id === "t1" || e.id === "zqhidden").map((e) => [e.width, e.height, e.angle]));
    expect(sizes).toEqual([[70, 70, 0], [70, 70, 0]]);
  });
});

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "Tokens mode on a phone" : "Tokens mode on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("a click selects a token, the right button (a second tap) its HUD round it; Esc lets go and the mode stays; a small token still hit; a double click opens its sheet", async ({ app, page }, info) => {
      await app.open("");
      await openBoard(app);
      const rail = page.getByTestId("board-rail");
      await expect(rail).toHaveAttribute("data-mode", "tokens");
      const t = boardToken(page, "t1");
      // The token in the pane's middle at 100 % (Jogar opened with cells of
      // 32 px at least, centred on the scene).
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - 175, scrollY: s.height / 2 - 175 } });
      });
      await page.waitForTimeout(200);
      await hudOn(app, page, phone);
      const panel = page.getByTestId("board-token-panel");
      await expect(panel).toContainText("Heroina");
      expect(await picked(page)).toEqual(["t1"]);
      // Round the token, on a phone too (the ring fits).
      await hudRound(page, t, ".board-canvas");
      if (process.env.SHOTS && phone && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/hud-tokens-phone.png` });
      // Esc: the HUD, then the selection; never the mode.
      await page.locator(".board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect.poll(() => picked(page)).toEqual([]);
      await expect(rail).toHaveAttribute("data-mode", "tokens");
      // A token smaller than a fingertip on screen is still hit (44 px on touch, 28 with a mouse).
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const z = 0.16;
        a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - 175, scrollY: s.height / (2 * z) - 175 } });
      });
      await page.waitForTimeout(200);
      const small = await t.boundingBox();
      expect(small.width).toBeLessThan(16);
      const off = { x: small.x + small.width / 2 + 11, y: small.y + small.height / 2 };
      if (phone) await page.touchscreen.tap(off.x, off.y);
      else await page.mouse.click(off.x, off.y);
      await expect.poll(() => picked(page)).toEqual(["t1"]);
      // A double click (a double tap) opens its sheet beside the board.
      await page.waitForTimeout(700);
      const c = await app.centerOf("t1");
      if (phone) {
        await page.touchscreen.tap(c.x, c.y);
        await page.touchscreen.tap(c.x, c.y);
      } else await page.mouse.dblclick(c.x, c.y);
      await expect(page.locator(".leaf:not([hidden])", { hasText: "Heroína" }).first()).toBeVisible();
    });

    test("the game master's board has the walls switch, the doors and Pausar in the top bar", async ({ app, page }) => {
      await furnishTable(app, "owner");
      await openBoard(app, "Mundo/");
      const doors = page.locator(".board-root .board-door");
      await expect(doors).toHaveCount(2);
      let walls = await barAct(page, "board-scene-bar-walls");
      await expect(walls).toHaveAttribute("aria-pressed", "true");
      await walls.click();
      await expect(doors).toHaveCount(0);
      walls = await barAct(page, "board-scene-bar-walls");
      await walls.click();
      await expect(doors).toHaveCount(2);
      // The hidden token: drawn for him, said.
      await expect(boardToken(page, "zqhidden")).toHaveClass(/is-hidden/);
      // Pausar: on the row, or behind ⋯ in the bar's order on a phone.
      await expect(await barAct(page, "board-scene-bar-pause")).toBeVisible();
    });

    test("a table player lands on the board in Tokens mode; nothing of a wall, a door or a hidden token is in its page", async ({ app, page }) => {
      await furnishTable(app, "player");
      await openBoard(app, "Mundo/");
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await expect(page.getByTestId("board-play")).toHaveCount(0);
      await expect(boardToken(page, "t1")).toBeVisible();
      // The canary: no door, no wall's switch, no fog's, no hidden token, no word of them.
      await expect(page.locator(".board-door, [data-door]")).toHaveCount(0);
      await expect(page.getByTestId("board-scene-bar-walls")).toHaveCount(0);
      await expect(page.getByTestId("board-scene-bar-fog-mode")).toHaveCount(0);
      await expect(page.getByTestId("board-rail-walls")).toHaveCount(0);
      await expect(page.getByTestId("board-rail-fog")).toHaveCount(0);
      await expect(page.locator('[data-token="zqhidden"]')).toHaveCount(0);
      // The board's page (the tab's text face holds the file this harness
      // served whole: the server's cut is e2e-server's and Rust's).
      const html = await page.locator(".board-root").evaluate((e) => e.outerHTML);
      for (const w of ["zqwall", "zqdoor", "zqnear", "zqhidden", "Zqgoblin"]) expect(html).not.toContain(w);
      expect(await page.evaluate(() => document.body.outerHTML)).not.toContain("escondido dos jogadores");
      if (phone) {
        // D9: no read-only line.
        await expect(page.locator(".leaf:not([hidden]) .flags")).toBeHidden();
      }
      // D10: "Meu token" brings her token to the middle after a pan away.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { scrollX: s.scrollX - 600, scrollY: s.scrollY - 300 } });
      });
      const mine = page.getByTestId("board-rail-mine");
      if (await mine.isVisible()) await mine.click();
      else {
        await page.getByTestId("board-rail-more").click();
        await page.getByTestId("board-rail-menu").getByTestId("board-rail-mine").click();
      }
      await expect.poll(async () => {
        const s = await page.locator(".board-canvas").boundingBox();
        const b = await boardToken(page, "t1").boundingBox();
        return Math.round(Math.hypot(b.x + b.width / 2 - (s.x + s.width / 2), b.y + b.height / 2 - (s.y + s.height / 2)));
      }, { timeout: 5000 }).toBeLessThan(40);
    });
  });
}

// The keys move the selected token (the maintainer's test of 2026-11-18:
// "WASD e/ou setas não está movendo o token" after a click on a token in
// Play): once a token is selected by a click, the arrows and W A S D move it
// one cell a press, wherever the focus is in the board, the HUD's buttons
// included; a click on a HUD button leaves the keys working; Excalidraw's
// own nudge never runs (exactly one cell); the map stays still.
const at = (page) => page.evaluate(() => { const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1"); return { x: e.x, y: e.y }; });
/** Each key one cell, away from the door beside the token (zqnear, x 215). */
async function eightKeys(page) {
  const steps = [["ArrowLeft", 70, 140], ["ArrowRight", 140, 140], ["ArrowUp", 140, 70], ["ArrowDown", 140, 140], ["a", 70, 140], ["d", 140, 140], ["w", 140, 70], ["s", 140, 140]];
  for (const [key, x, y] of steps) {
    await page.keyboard.press(key);
    await expect.poll(() => at(page), { message: key }).toEqual({ x, y });
  }
}
const scrollOf = (page) => page.evaluate(() => { const s = window.__VERSO_TEST__.board.getAppState(); return `${s.scrollX},${s.scrollY},${s.zoom.value}`; });

test.describe("the keys move a token selected by a click", () => {
  test("the game master: the arrows and W A S D one cell a press, the map still; after a click on a HUD button too; the HUD round the token", async ({ app, page }, info) => {
    await app.open("");
    await openBoard(app);
    await hudOn(app, page, false);
    await hudRound(page, boardToken(page, "t1"), ".board-canvas");
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/hud-tokens-desktop.png` });
    await page.locator(".board-tokens-mode").focus();
    const scroll = await scrollOf(page);
    await eightKeys(page);
    expect(await scrollOf(page)).toBe(scroll);
    // A click on the HUD's ⋯ (twice: open, closed) leaves the keys on the board.
    await page.getByTestId("board-token-panel-menu").click();
    await page.getByTestId("board-token-panel-menu").click();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => at(page)).toEqual({ x: 70, y: 140 });
    // A HUD button reached by Tab keeps the arrows too.
    await page.getByTestId("board-token-panel-open").focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual({ x: 140, y: 140 });
    // Inside the ⋯ menu the arrows are the menu's.
    await page.getByTestId("board-token-panel-menu").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("board-token-panel-settings")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(200);
    expect(await at(page)).toEqual({ x: 140, y: 140 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("board-token-panel-menu-list")).toHaveCount(0);
  });

  test("a table player: a click on her token, then each key one cell; her HUD only her sheet", async ({ app, page }) => {
    await furnishTable(app, "player");
    await openBoard(app, "Mundo/");
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await hudOn(app, page, false);
    await expect(page.getByTestId("board-token-panel-menu")).toHaveCount(0);
    await expect(page.getByTestId("board-token-panel-hide")).toHaveCount(0);
    await hudRound(page, boardToken(page, "t1"), ".board-canvas");
    await page.locator(".board-tokens-mode").focus();
    await eightKeys(page);
  });
});

// A token taken off the board says so, with its Desfazer (the maintainer's
// test of 2026-11-18: a character's token vanished): the HUD's "Tirar do
// board" asks first, then one line over the board; Desfazer puts it back in
// one step. In Tokens mode no key deletes anything (ADR 0124 R2).
test.describe("a token taken off the board", () => {
  const live = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === i), id);

  test("in Tokens mode Delete and Backspace take nothing off; the HUD's Tirar do board does, said over the board, and Desfazer puts it back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await hudOn(app, page, false);
    await page.locator(".board-tokens-mode").focus();
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    // A focus left on Excalidraw under the Tokens layer deletes nothing either.
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("Delete");
    await page.waitForTimeout(400);
    expect(await live(page, "t1")).toBe(true);
    await expect(page.getByTestId("board-token-gone")).toHaveCount(0);
    // Tirar do board, last in the HUD's ⋯ menu, asks first.
    if (!(await page.getByTestId("board-token-panel").isVisible())) await hudOn(app, page, false);
    await page.getByTestId("board-token-panel-menu").click();
    await page.getByTestId("board-token-panel-remove").click();
    await expect(page.getByTestId("board-token-panel-menu-list")).toContainText("Tirar Heroina do board?");
    await page.getByTestId("board-token-panel-remove-no").click();
    expect(await live(page, "t1")).toBe(true);
    await page.getByTestId("board-token-panel-remove").click();
    await page.getByTestId("board-token-panel-remove-yes").click();
    await expect.poll(() => live(page, "t1")).toBe(false);
    const line = page.getByTestId("board-token-gone");
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("role", "status");
    await expect(line).toContainText("Heroina saiu do board");
    // Over the board: the line is what lies at its own middle.
    const box = await line.boundingBox();
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="board-token-gone"]'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
    // Desfazer with the app's icon (the gate of 2026-11-18).
    await expect(line.getByRole("button", { name: "Desfazer" }).locator("svg.vtt-ico")).toHaveCount(1);
    await line.getByRole("button", { name: "Desfazer" }).click();
    await expect.poll(() => live(page, "t1")).toBe(true);
    await expect(boardToken(page, "t1")).toBeVisible();
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.some((n) => n.id === "t1"), { timeout: 8000 }).toBe(true);
  });
});
