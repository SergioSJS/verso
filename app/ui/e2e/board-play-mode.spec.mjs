// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Prepare and Play (ADR 0121, the table's redesign, P0), against the harness:
// - on the board a token is never "entered" and Excalidraw draws no resize or
//   rotation handle for it: the mechanism (its `croppingElementId` naming the
//   token) is held here, so a later Excalidraw that changes it fails this
//   spec, not a game; a drag from where a corner handle would be resizes
//   nothing;
// - in Play a click selects a token and shows its panel, a second click soon
//   after opens its sheet beside the table, Esc lets go of the selection and
//   never leaves Play, Preparar does; a token far smaller than a finger is
//   still hit by one;
// - a table player opens the board straight into Play, and her Play has no
//   door, no wall and no hidden token (the canary of P0-4);
// - on a phone Play's bar keeps its verbs (the rest behind "Mais", in the same
//   order) and a token's panel is a sheet with its way out;
// - the acceptance gate's fixes (2026-11-17): one bar docked above the canvas
//   and the stage, one row, no jump between the modes (D5); the board's token
//   panel beside its token (D3); names from 20 px of token, a bar only from
//   34 px or selected (D4); on a phone a token always wins over a door at any
//   zoom, and Play never opens with a cell under 32 px (D1, D2); a player's
//   phone has no read-only line, a floating bar and "Meu token" (D9, D10).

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

test.describe("the gate's fixes on a desktop", () => {
  test("one docked bar in both modes, no jump; the board's panel beside its token; names in Play", async ({ app, page }, info) => {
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
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    const panel = await rect(page, '[data-testid="board-token-panel"]');
    const v = await app.view();
    const t = { l: (140 + v.scrollX) * v.zoom + v.left, t: (140 + v.scrollY) * v.zoom + v.top, s: 70 * v.zoom };
    const dx = Math.max(0, panel.x - (t.l + t.s), t.l - panel.r);
    const dy = Math.max(0, panel.y - (t.t + t.s), t.t - panel.b);
    expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(90);
    expect(panel.r).toBeLessThanOrEqual(canvas.r);
    await expect(page.locator('.board-card-slot[data-card="t1"] .board-token.is-selected')).toBeVisible();
    await page.keyboard.press("Escape");
    // D5: Play at the same place, the token where it was.
    await page.getByTestId("board-scene-bar-play").click();
    const tok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
    await expect(tok).toBeVisible();
    expect(Math.abs((await tok.boundingBox()).y - t.t)).toBeLessThan(2);
    const pbar = await rect(page, '[data-testid="board-play-bar"]');
    const stage = await rect(page, '[data-testid="board-play-stage"]');
    expect(pbar.b).toBeLessThanOrEqual(stage.y + 0.5);
    expect(await rowsOf(page, "board-play-bar")).toBe(1);
    // D4: at 50 % (35 px tokens) the name shows, the bar only when selected.
    await expect(page.locator('[data-testid="board-play-plate"]', { hasText: /Hero[íi]na/ })).toHaveCount(1);
    await expect(page.locator('[data-testid="board-play-plate-bar"]')).toHaveCount(0);
    await page.getByTestId("board-play-prepare").click();
    await expect(page.getByTestId("board-play")).toBeHidden();
  });
});

test.describe("on the board (Prepare)", () => {
  test("a token is never entered, and shows no handle: a drag from a corner resizes nothing", async ({ app, page }, info) => {
    test.skip(info.project.name !== "chromium" && info.project.name !== "webkit", "a mouse's handles");
    await app.open("");
    await openBoard(app);
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await expect.poll(() => state(page)).toMatchObject({ cropping: "t1", entered: false, selected: ["t1"] });
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    // Excalidraw's shape properties never show for a token.
    await expect(page.locator(".board-canvas .selected-shape-actions-container")).toBeHidden();
    // A second click, as Excalidraw enters an embeddable: still not entered.
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(200);
    expect((await state(page)).entered).toBe(false);
    // Where the south-east handle would be: a drag there resizes nothing.
    const v = await app.view();
    const corner = await app.toPage(140 + 70 + 6 / v.zoom, 140 + 70 + 6 / v.zoom);
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 60, corner.y + 60, { steps: 5 });
    await page.mouse.up();
    const after = await state(page);
    expect([after.w, after.h, after.angle]).toEqual([70, 70, 0]);
    // A double click opens the token's sheet beside the board.
    await page.mouse.dblclick(c.x, c.y);
    await expect(page.locator(".leaf:not([hidden])", { hasText: "Heroína" }).first()).toBeVisible();
  });
});

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "Play on a phone" : "Play on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("a click selects a token and shows its panel; Esc lets it go and stays; Preparar leaves", async ({ app, page }, info) => {
      await app.open("");
      await openBoard(app);
      if (phone) await app.boardVerb("play", "board-scene-bar-play");
      else await page.getByTestId("board-scene-bar-play").click();
      const play = page.getByTestId("board-play");
      await expect(play).toBeVisible();
      await expect(page.getByTestId("board-play-prepare")).toBeVisible();
      // No Excalidraw over Play: its toolbar is under it.
      const t = page.locator('[data-testid="board-play-token"][data-token="t1"]');
      const b = await t.boundingBox();
      if (phone) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      const panel = play.getByTestId("board-token-panel");
      await expect(panel).toBeVisible();
      await expect(panel).toContainText("Heroina");
      await expect(t).toHaveAttribute("aria-pressed", "true");
      // Round the token, on a phone too (the ring fits): Esc lets it go.
      await hudRound(page, t, '[data-testid="board-play-stage"]', play);
      if (process.env.SHOTS && phone && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/hud-play-phone.png` });
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(play).toBeVisible();
      // A token smaller than a fingertip on screen is still hit (44 px on touch, 28 with a mouse).
      await page.getByTestId("board-play-stage").focus();
      const z = async () => Number(await page.getByTestId("board-play-stage").getAttribute("data-zoom"));
      for (let i = 0; i < 12 && (await z()) * 70 > 12; i++) await page.keyboard.press("-");
      const small = await t.boundingBox();
      expect(small.width).toBeLessThan(16);
      const off = { x: small.x + small.width / 2 + 11, y: small.y + small.height / 2 };
      if (phone) await page.touchscreen.tap(off.x, off.y);
      else await page.mouse.click(off.x, off.y);
      await expect(panel).toBeVisible();
      // Preparar gives the board back.
      await page.getByTestId("board-play-prepare").click();
      await expect(play).toBeHidden();
    });

    test("the game master's Play has the walls switch, the doors and the quick fog verbs", async ({ app, page }) => {
      await furnishTable(app, "owner");
      await openBoard(app, "Mundo/");
      if (phone) await app.boardVerb("play", "board-scene-bar-play");
      else await page.getByTestId("board-scene-bar-play").click();
      await expect(page.getByTestId("board-play")).toBeVisible();
      await expect(page.getByTestId("board-play-walls")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".board-play .board-door")).toHaveCount(2);
      await page.getByTestId("board-play-walls").click();
      await expect(page.locator(".board-play .board-door")).toHaveCount(0);
      await page.getByTestId("board-play-walls").click();
      await expect(page.locator(".board-play .board-door")).toHaveCount(2);
      // The hidden token: drawn for him, dimmed, said.
      await expect(page.locator('[data-testid="board-play-token"][data-token="zqhidden"]')).toHaveClass(/is-hidden/);
      // On a phone the pause is behind ⋯, in the bar's order (2026-11-18).
      if (phone) await page.getByTestId("board-play-more").click();
      await expect(page.getByTestId("board-play-pause")).toBeVisible();
    });

    if (phone)
      test("a token wins over a door at any zoom; Play opens with cells of 32 px at least", async ({ app, page }) => {
        await furnishTable(app, "owner");
        await openBoard(app, "Mundo/");
        // A door right beside the token: the press near both goes to the token.
        await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.12 } } }));
        await app.boardVerb("play", "board-scene-bar-play");
        await expect(page.getByTestId("board-play")).toBeVisible();
        const stage = page.getByTestId("board-play-stage");
        expect(Number(await stage.getAttribute("data-zoom")) * 70).toBeGreaterThanOrEqual(32 - 0.01);
        const t = page.locator('[data-testid="board-play-token"][data-token="t1"]');
        const sb = await stage.boundingBox();
        const tb = await t.boundingBox();
        expect(tb.x + tb.width / 2).toBeGreaterThan(sb.x);
        expect(tb.x + tb.width / 2).toBeLessThan(sb.x + sb.width);
        // Out to the whole scene (17 % or so): taps on the token never toggle a door.
        await page.getByTestId("board-play-more").click();
        await page.getByTestId("board-play-fit").click();
        const near = page.locator('.board-play .board-door[data-door="zqnear"]');
        const nearWas = await near.getAttribute("data-state");
        const door = page.locator('.board-play .board-door[data-door="zqdoor"]');
        const was = await door.getAttribute("data-state");
        const b = await t.boundingBox();
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        await expect(t).toHaveAttribute("aria-pressed", "true");
        await expect(near).toHaveAttribute("data-state", nearWas);
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("board-play").getByTestId("board-token-panel")).toHaveCount(0);
        // A tap on the door, no token near: it opens.
        const d = await door.boundingBox();
        expect(d.width).toBeLessThanOrEqual(34);
        await page.touchscreen.tap(d.x + d.width / 2, d.y + d.height / 2);
        await expect(door).not.toHaveAttribute("data-state", was);
      });

    test("a table player lands in Play; nothing of a wall, a door or a hidden token is in its page", async ({ app, page }) => {
      await furnishTable(app, "player");
      await openBoard(app, "Mundo/");
      const play = page.getByTestId("board-play");
      await expect(play).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("board-play-prepare")).toHaveAccessibleName(/Ver o board/);
      await expect(page.locator('[data-testid="board-play-token"][data-token="t1"]')).toBeVisible();
      // The canary: no door, no wall's switch, no hidden token, no word of them.
      await expect(page.locator(".board-play .board-door, .board-play [data-door]")).toHaveCount(0);
      await expect(page.getByTestId("board-play-walls")).toHaveCount(0);
      await expect(page.getByTestId("board-play-fog")).toHaveCount(0);
      await expect(play.locator('[data-token="zqhidden"]')).toHaveCount(0);
      const html = await play.evaluate((e) => e.outerHTML);
      for (const w of ["zqwall", "zqdoor", "zqnear", "zqhidden", "Zqgoblin"]) expect(html).not.toContain(w);
      // No canvas for walls either (the gate's D16), and her bar's verbs.
      await expect(page.locator(".board-play-walls")).toHaveCount(0);
      if (phone) {
        // D9: no read-only line, the bar floats over the stage (not a row above it).
        await expect(page.locator(".leaf:not([hidden]) .flags")).toBeHidden();
        await expect(page.getByTestId("board-play-bar")).toHaveClass(/is-phone/);
        const bar = await page.getByTestId("board-play-bar").boundingBox();
        const stage = await page.getByTestId("board-play-stage").boundingBox();
        expect(bar.y + bar.height).toBeGreaterThan(stage.y + 8);
        for (const id of ["board-play-prepare", "board-play-mine", "board-play-more"]) {
          const b = await page.getByTestId(id).boundingBox();
          expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
        }
      }
      // D10: "Meu token" brings her token to the middle after a pan away.
      await page.getByTestId("board-play-stage").focus();
      for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
      await page.getByTestId("board-play-mine").click();
      await expect.poll(async () => {
        const s = await page.getByTestId("board-play-stage").boundingBox();
        const b = await page.locator('[data-testid="board-play-token"][data-token="t1"]').boundingBox();
        return Math.round(Math.hypot(b.x + b.width / 2 - (s.x + s.width / 2), b.y + b.height / 2 - (s.y + s.height / 2)));
      }).toBeLessThan(3);
      // "Ver o board" leaves, and Play is not forced on her again.
      await page.getByTestId("board-play-prepare").click();
      await expect(play).toBeHidden();
      await page.waitForTimeout(500);
      await expect(play).toBeHidden();
    });
  });
}

// The keys move the selected token (the maintainer's test of 2026-11-18:
// "WASD e/ou setas não está movendo o token" after a click on a token in
// Play): once a token is selected by a click, on the board or in Play, the
// arrows and W A S D move it one cell a press, wherever the focus is in the
// board or Play, the HUD's buttons included; a click on a HUD button leaves
// the keys working; Excalidraw's own nudge never runs (exactly one cell).
const at = (page) => page.evaluate(() => { const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1"); return { x: e.x, y: e.y }; });
/** Each key one cell, away from the door beside the token (zqnear, x 215). */
async function eightKeys(page) {
  const steps = [["ArrowLeft", 70, 140], ["ArrowRight", 140, 140], ["ArrowUp", 140, 70], ["ArrowDown", 140, 140], ["a", 70, 140], ["d", 140, 140], ["w", 140, 70], ["s", 140, 140]];
  for (const [key, x, y] of steps) {
    await page.keyboard.press(key);
    await expect.poll(() => at(page), { message: key }).toEqual({ x, y });
  }
}

test.describe("the keys move a token selected by a click", () => {
  test("on the board: the arrows and W A S D one cell a press, after a click on a HUD button too", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    await eightKeys(page);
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

  test("in Play, the game master: a click, then each key one cell; the map does not move; the HUD round the token", async ({ app, page }, info) => {
    await app.open("");
    await openBoard(app);
    await page.getByTestId("board-scene-bar-play").click();
    const tok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
    await expect(tok).toBeVisible();
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const play = page.getByTestId("board-play");
    await expect(play.getByTestId("board-token-panel")).toBeVisible();
    await hudRound(page, tok, '[data-testid="board-play-stage"]', play);
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/hud-play-desktop.png` });
    const stage = page.getByTestId("board-play-stage");
    const scroll = await stage.getAttribute("data-scroll");
    await eightKeys(page);
    expect(await stage.getAttribute("data-scroll")).toBe(scroll);
    // After a click on the HUD's ⋯, the keys still move it.
    await play.getByTestId("board-token-panel-menu").click();
    await play.getByTestId("board-token-panel-menu").click();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => at(page)).toEqual({ x: 140, y: 70 });
    // Esc lets it go: the arrows move the map again, not the token.
    await page.keyboard.press("Escape");
    await expect(play.getByTestId("board-token-panel")).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => stage.getAttribute("data-scroll")).not.toBe(scroll);
    expect(await at(page)).toEqual({ x: 140, y: 70 });
  });

  test("in Play, a table player: a click on her token, then each key one cell; her HUD only her sheet", async ({ app, page }) => {
    await furnishTable(app, "player");
    await openBoard(app, "Mundo/");
    await expect(page.getByTestId("board-play")).toBeVisible({ timeout: 10_000 });
    const tok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const play = page.getByTestId("board-play");
    await expect(play.getByTestId("board-token-panel")).toBeVisible();
    await expect(play.getByTestId("board-token-panel-menu")).toHaveCount(0);
    await expect(play.getByTestId("board-token-panel-hide")).toHaveCount(0);
    await hudRound(page, tok, '[data-testid="board-play-stage"]', play);
    await eightKeys(page);
  });
});

// A token taken off the board says so, with its Desfazer (the maintainer's
// test of 2026-11-18: a character's token vanished): by the Delete key in
// Preparar or the panel's "Tirar do board" in Play alike, one line over the
// board and over Play; Desfazer puts it back in one step. In Play no key
// deletes anything.
test.describe("a token taken off the board", () => {
  const live = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === i), id);

  test("Delete in Preparar: the line, then Desfazer puts it back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    const c = await app.centerOf("t1");
    await page.mouse.click(c.x, c.y);
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
    await page.keyboard.press("Delete");
    await expect.poll(() => live(page, "t1")).toBe(false);
    const line = page.getByTestId("board-token-gone");
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("role", "status");
    await expect(line).toContainText("Heroina saiu do board");
    // Desfazer with the app's icon (the gate of 2026-11-18).
    await expect(line.getByRole("button", { name: "Desfazer" }).locator("svg.vtt-ico")).toHaveCount(1);
    await line.getByRole("button", { name: "Desfazer" }).click();
    await expect.poll(() => live(page, "t1")).toBe(true);
    await expect(line).toHaveCount(0);
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.some((n) => n.id === "t1"), { timeout: 8000 }).toBe(true);
  });

  test("in Play Delete and Backspace take nothing off; the panel's Tirar do board does, said over Play, and comes back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await page.getByTestId("board-scene-bar-play").click();
    const tok = page.locator('[data-testid="board-play-token"][data-token="t1"]');
    await expect(tok).toBeVisible();
    // A click where the token is (the stage takes the pointer and hits it).
    const click = async () => {
      const b = await tok.boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    await click();
    const play = page.getByTestId("board-play");
    await expect(play.getByTestId("board-token-panel")).toBeVisible();
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    // A focus left on the board under Play deletes nothing either.
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("Delete");
    await page.waitForTimeout(400);
    expect(await live(page, "t1")).toBe(true);
    await expect(page.getByTestId("board-token-gone")).toHaveCount(0);
    // The panel's verb, in Play.
    await click();
    // Tirar do board, last in the ⋯ menu, asks first.
    await play.getByTestId("board-token-panel-menu").click();
    await play.getByTestId("board-token-panel-remove").click();
    await expect(play.getByTestId("board-token-panel-menu-list")).toContainText("Tirar Heroina do board?");
    await play.getByTestId("board-token-panel-remove-no").click();
    expect(await live(page, "t1")).toBe(true);
    await play.getByTestId("board-token-panel-remove").click();
    await play.getByTestId("board-token-panel-remove-yes").click();
    await expect.poll(() => live(page, "t1")).toBe(false);
    const line = page.getByTestId("board-token-gone");
    await expect(line).toBeVisible();
    // Over Play, not under it: the line is what lies at its own middle.
    const box = await line.boundingBox();
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="board-token-gone"]'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
    await line.getByRole("button", { name: "Desfazer" }).click();
    await expect(tok).toBeVisible();
    await expect(page.getByTestId("board-play")).toBeVisible();
  });
});
