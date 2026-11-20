// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The VTT mode rail (ADR 0124, steps R1 and R2) and the ping, in the
// browser harness, behind the switch it grows behind (this browser's,
// turned on here before the window loads):
//
// - the rail on the board's right edge once the board has a scene: the
//   game master's modes in the ADR's order (no Iluminação), Tokens chosen
//   at a table; a vertical toolbar named "Modos da mesa", roving focus,
//   the mode said politely and shown by aria-pressed and a frame;
// - T X M P N J G choose (Alt + the letter in Desenho), Esc never changes
//   the mode; the editors open as modes, their bars a sub-column with no
//   Concluir; the top bar keeps the switches and the session, ⋯ holds Jogar;
// - Tokens mode: a left click selects (the square box), the right button
//   opens the token's buttons, a drag shows the path and the distance in
//   the scene's units and moves the token (judged), the map pans, Delete
//   deletes nothing, Excalidraw gets no pointer;
// - a press held still on the map, or K, pings: a ring and the name for
//   about two seconds;
// - a player's rail is Tokens · Desenho · Medir · Notas;
// - on a phone the rail is a bottom bar in the same order, 44 px a button.
//
// With SHOTS=<dir>, in Chromium, the rail on desktop and phone, the drag's
// ruler, the buttons on a right click and a ping are photographed there.

import { test, expect } from "./fixtures.mjs";
import { drawDungeon, WALLS } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = {
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS } } },
    { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 1400, height: 980 },
    { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    { id: "pista", type: "file", file: "Mundo/Pista.md", x: 1500, y: 100, width: 260, height: 160 },
  ],
  edges: [],
};
const MODES = ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "sound"];

/** A board in Obsidian's own layout (another is asked about when saved). */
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

async function furnish(app, seat = "owner") {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open(`?vault=empty&table=${seat}`);
  await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Mundo/Pista.md", "# Pista\n\nUma pegada no barro.\n");
  await drawDungeon(app.page, "Mundo/mapa.png");
  await app.writeOutside("Mundo/Cena.canvas", layout(BOARD));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Pista.md", "Mundo/Cena.canvas", "Mundo/mapa.png"], true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

const modes = (page) => page.getByTestId("board-rail").locator(":scope > .board-rail-btn[data-mode], :scope .board-rail-menu [data-testid^='board-rail-']").evaluateAll((bs) => bs.map((b) => b.dataset.mode ?? b.dataset.testid.replace("board-rail-", "")));
const pressed = (page) => page.getByTestId("board-rail").locator('.board-rail-btn[aria-pressed="true"]').getAttribute("data-mode");
const el = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === i && !e.isDeleted) ?? null, id);
const selection = (page) => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds));
const shoot = async (page, info, name) => {
  if (OUT && info.project.name === "chromium") await page.screenshot({ path: `${OUT}/${name}.png` });
};
/** A free spot of the map, away from the token, on the page. */
const floor = (app) => app.toPage(12 * 70 + 35, 10 * 70 + 35);

test("the rail: the modes in order on the right, Tokens at a table, keys, focus and words", async ({ app, page }, info) => {
  await furnish(app);
  const rail = page.getByTestId("board-rail");
  await expect(rail).toHaveAttribute("role", "toolbar");
  await expect(rail).toHaveAttribute("aria-orientation", "vertical");
  await expect(rail).toHaveAttribute("aria-label", "Modos da mesa");
  expect(await modes(page)).toEqual(MODES);
  expect(await pressed(page)).toBe("tokens");
  // On the right edge of the board.
  const r = await rail.boundingBox();
  const canvas = await page.locator(".board-canvas").boundingBox();
  expect(canvas.x + canvas.width - (r.x + r.width)).toBeLessThan(24);
  expect(r.height).toBeGreaterThan(r.width * 3);
  // The top bar: no mode and no tools any more; Desfazer; Jogar behind ⋯.
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar.getByTestId("board-scene-bar-ruler")).toHaveCount(0);
  await expect(bar.getByTestId("board-scene-bar-walls-edit")).toHaveCount(0);
  await expect(bar.locator(".tbar-btn[data-testid='board-scene-bar-play']")).toHaveCount(0);
  await expect(bar.getByTestId("board-play-undo")).toBeVisible();
  await page.getByTestId("board-scene-bar-more").click();
  await expect(page.getByTestId("board-rail-switch")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-scene-bar-more-menu").getByTestId("board-scene-bar-play")).toBeVisible();
  await page.keyboard.press("Escape");
  await shoot(page, info, "rail-01-desktop");

  // The keys, on the board.
  const spot = await floor(app);
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.press("p");
  expect(await pressed(page)).toBe("walls");
  await expect(page.getByTestId("board-rail-sub")).toBeVisible();
  await expect(page.getByTestId("board-walls-done")).toHaveCount(0);
  await expect(page.getByTestId("board-rail-said")).toHaveText("Modo Paredes");
  // The sub-column stands just left of the rail.
  const sub = await page.getByTestId("board-rail-sub").boundingBox();
  expect(sub.x + sub.width).toBeLessThanOrEqual(r.x + 2);
  expect(Math.abs(sub.y - r.y)).toBeLessThan(40);
  await shoot(page, info, "rail-02-walls");
  // Esc never changes the mode.
  await page.locator(".board-walls").focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  expect(await pressed(page)).toBe("walls");
  await page.keyboard.press("m");
  expect(await pressed(page)).toBe("measure");
  await expect(page.locator(".board-ruler")).toBeVisible();
  await expect(page.locator(".board-walls")).toHaveCount(0);
  await expect(page.getByTestId("board-ruler-done")).toHaveCount(0);
  await page.keyboard.press("n");
  expect(await pressed(page)).toBe("fog");
  await page.keyboard.press("g");
  expect(await pressed(page)).toBe("teleport");
  await page.keyboard.press("j");
  expect(await pressed(page)).toBe("notes");
  // Desenho: Excalidraw's toolbar is back, and its letters are its own.
  await page.keyboard.press("x");
  expect(await pressed(page)).toBe("draw");
  await expect(page.locator(".App-menu_top .shapes-section")).toBeVisible();
  await page.keyboard.press("t");
  expect(await pressed(page)).toBe("draw");
  await page.keyboard.press("Alt+t");
  expect(await pressed(page)).toBe("tokens");
  await expect(page.locator(".App-menu_top .shapes-section")).toBeHidden();

  // Roving focus: one tab stop, ↑ ↓ Home End, Enter chooses.
  const first = page.getByTestId("board-rail-tokens");
  await first.focus();
  await expect(rail.locator('.board-rail-btn[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("board-rail-draw")).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByTestId("board-rail-sound")).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await pressed(page)).toBe("sound");
  await expect(page.getByTestId("board-rail-note")).toBeVisible();
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();
  await page.keyboard.press(" ");
  expect(await pressed(page)).toBe("tokens");
  // The mode chosen is framed, not only coloured.
  const frame = await first.evaluate((b) => getComputedStyle(b).borderTopWidth);
  expect(parseFloat(frame)).toBeGreaterThanOrEqual(2);
});

test("Tokens mode: a click selects, the right button opens its buttons, a drag shows the way and moves it", async ({ app, page }, info) => {
  await furnish(app);
  const at = await app.centerOf("t1");
  // A left click selects: the square box, no buttons.
  await page.mouse.click(at.x, at.y);
  expect(await selection(page)).toEqual(["t1"]);
  await expect(page.locator(".board-token.is-selected")).toHaveCount(1);
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
  // The right button: its floating buttons.
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
  await shoot(page, info, "rail-03-hud");
  // Esc: the buttons, then the selection; the mode stays.
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
  expect(await selection(page)).toEqual(["t1"]);
  // Delete deletes nothing here.
  await page.keyboard.press("Delete");
  await page.keyboard.press("Backspace");
  expect(await el(page, "t1")).not.toBeNull();
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
  expect(await pressed(page)).toBe("tokens");

  // A drag: the path and the distance in metres, then the move.
  const v = await app.view();
  const step = 70 * v.zoom;
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(at.x + (2 * step * i) / 8, at.y);
  await expect(page.getByTestId("board-tokens-ruler")).toBeVisible();
  await expect(page.getByTestId("board-tokens-distance")).toHaveText(/^3(,0)?\s?m$/);
  await shoot(page, info, "rail-04-drag-ruler");
  await page.mouse.up();
  await expect(page.getByTestId("board-tokens-ruler")).toHaveCount(0);
  await expect.poll(async () => (await el(page, "t1"))?.x).toBe(420);
  expect((await el(page, "t1")).y).toBe(280);
  expect(await selection(page)).toEqual(["t1"]);
  // The rail's arrows move its focus, never the token selected.
  await page.getByTestId("board-rail-tokens").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("board-rail-draw")).toBeFocused();
  await page.waitForTimeout(300);
  expect((await el(page, "t1")).y).toBe(280);

  // Anything else pans; Excalidraw gets no pointer (no box, no element).
  const spot = await floor(app);
  const before = await app.view();
  const count = (await app.scene()).length;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".board-tokens-mode") !== null, [spot.x, spot.y]);
  expect(top).toBe(true);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x - 60, spot.y - 40, { steps: 6 });
  await page.mouse.up();
  const after = await app.view();
  expect(Math.round((after.scrollX - before.scrollX) * before.zoom)).toBe(-60);
  expect(Math.round((after.scrollY - before.scrollY) * before.zoom)).toBe(-40);
  expect((await app.scene()).length).toBe(count);
  expect(await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().selectionElement)).toBeNull();
});

test("a ping: a press held still on the map, or K, shows a ring and the name for about two seconds", async ({ app, page }, info) => {
  await furnish(app);
  const spot = await floor(app);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await expect(page.getByTestId("board-ping")).toHaveCount(1, { timeout: 2000 });
  await expect(page.getByTestId("board-ping")).toContainText("Você");
  await expect(page.getByTestId("board-ping-said")).toHaveText("Você marcou um ponto.");
  const ring = await page.getByTestId("board-ping").boundingBox();
  expect(Math.abs(ring.x - spot.x)).toBeLessThan(3);
  expect(Math.abs(ring.y - spot.y)).toBeLessThan(3);
  await shoot(page, info, "rail-05-ping");
  await page.mouse.up();
  // The hold was a ping, not a click: nothing selected, the view where it was.
  expect(await selection(page)).toEqual([]);
  await expect(page.getByTestId("board-ping")).toHaveCount(0, { timeout: 4000 });
  // K pings where the pointer is.
  const other = await app.toPage(5 * 70, 9 * 70);
  await page.mouse.move(other.x, other.y);
  await page.keyboard.press("k");
  await expect(page.getByTestId("board-ping")).toHaveCount(1);
  const k = await page.getByTestId("board-ping").boundingBox();
  expect(Math.abs(k.x - other.x)).toBeLessThan(3);
  // Off any scene there is nothing to ping.
  await expect(page.getByTestId("board-ping")).toHaveCount(0, { timeout: 4000 });
  const out = await app.toPage(1600, 600);
  await page.mouse.move(out.x, out.y);
  await page.keyboard.press("k");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("board-ping")).toHaveCount(0);
});

test("a note's card opens beside in Tokens mode; the rail switched off gives the old bar back", async ({ app, page }) => {
  await furnish(app);
  await app.show("pista");
  await app.settledView();
  const c = await app.centerOf("pista");
  await page.mouse.click(c.x, c.y);
  await expect(page.locator(".pane .leaf:not([hidden]):not(:has(.board-root))", { hasText: "Uma pegada no barro" }).first()).toBeVisible();
  await page.getByTestId("board-scene-bar-more").first().click();
  await page.getByTestId("board-rail-switch").click();
  await expect(page.getByTestId("board-rail")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-ruler")).toBeVisible();
  await expect(page.locator(".board-tokens-mode")).toHaveCount(0);
});

test("a player's rail: Tokens · Desenho · Medir · Notas", async ({ app, page }) => {
  await furnish(app, "player");
  const got = await modes(page);
  expect(got).toEqual(["tokens", "draw", "measure", "notes"]);
  expect(await pressed(page)).toBe("tokens");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the rail is a bottom bar in the same order, 44 px a button", async ({ app, page }, info) => {
    await furnish(app);
    const rail = page.getByTestId("board-rail");
    await expect(rail).toHaveClass(/is-phone/);
    await expect(rail).toHaveAttribute("aria-orientation", "horizontal");
    expect(await modes(page)).toEqual(MODES);
    const r = await rail.boundingBox();
    const canvas = await page.locator(".board-canvas").boundingBox();
    expect(Math.abs(canvas.y + canvas.height - (r.y + r.height))).toBeLessThan(4);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(390);
    for (const b of await rail.locator(".board-rail-btn").all()) {
      const box = await b.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await shoot(page, info, "rail-06-phone");
    await page.getByTestId("board-rail-walls").tap();
    expect(await pressed(page)).toBe("walls");
    const sub = await page.getByTestId("board-rail-sub").boundingBox();
    expect(sub.y + sub.height).toBeLessThanOrEqual(r.y + 1);
    await shoot(page, info, "rail-07-phone-walls");
  });
});

/** Two boxes overlap (by more than a pixel). */
const overlap = (a, b) => a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
/** `a` lies inside `b` (within a pixel). */
const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;

/** The rail at one size (the maintainer, 2026-11-19: "TEM QUE TER
 *  RESPONSIVIDADE"): the same order, nothing cut off or over anything. */
async function railAtThisSize(app, page, info, tag) {
  await furnish(app);
  const name = `rail-L-${info.project.name}-${tag}`;
  const shotL = async (what) => {
    if (OUT) await page.screenshot({ path: `${OUT}/${name}-${what}.png` });
  };
  const canvas = await page.locator(".board-canvas").boundingBox();
  const rail = page.getByTestId("board-rail");
  const r = await rail.boundingBox();
  expect(inside(r, canvas), "the rail inside the board").toBe(true);
  expect(await modes(page)).toEqual(MODES);
  for (const b of await rail.locator(":scope > .board-rail-btn").all()) {
    const box = await b.boundingBox();
    expect(inside(box, r)).toBe(true);
  }
  // The top bar: one row, nothing cut, never over the rail.
  const bar = page.getByTestId("board-scene-bar");
  const bb = await bar.boundingBox();
  expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  expect(overlap(bb, r)).toBe(false);
  // Tokens' sub-column and the line at the foot: beside the rail, never over it.
  const sub = await page.getByTestId("board-rail-sub").boundingBox();
  expect(inside(sub, canvas)).toBe(true);
  expect(overlap(sub, r), "the sub-column over the rail").toBe(false);
  const foot = await page.locator(".board-edit-foot").first().boundingBox();
  if (foot) {
    expect(overlap(foot, r), "the foot's line over the rail").toBe(false);
    expect(inside(foot, canvas)).toBe(true);
  }
  await shotL("tokens");
  // A token's buttons: the right button, or a second tap on a finger.
  const at = await app.centerOf("t1");
  if (info.project.use.hasTouch) {
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(500);
    await page.touchscreen.tap(at.x, at.y);
  } else {
    await page.mouse.click(at.x, at.y);
    await page.mouse.click(at.x, at.y, { button: "right" });
  }
  await expect(page.getByTestId("board-token-panel")).toBeVisible();
  const hud = await page.getByTestId("board-token-panel").boundingBox();
  expect(overlap(hud, r), "the token's buttons over the rail").toBe(false);
  await shotL("hud");
  // A ping, by K at the token.
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("k");
  await expect(page.getByTestId("board-ping")).toHaveCount(1);
  await shotL("ping");
  // Walls: its controls beside the rail (or a row above it), nothing cut.
  await page.getByTestId("board-rail-walls").click();
  await expect(page.getByTestId("board-rail-walls")).toHaveAttribute("aria-pressed", "true");
  const ws = await page.getByTestId("board-rail-sub").boundingBox();
  expect(inside(ws, canvas), "the walls' controls inside the board").toBe(true);
  expect(overlap(ws, await rail.boundingBox()), "the walls' controls over the rail").toBe(false);
  const wf = await page.locator(".board-edit-foot").first().boundingBox();
  if (wf) expect(overlap(wf, ws), "the walls' line over its controls").toBe(false);
  // The board's top-right tools (two rows on a tablet with a token selected) never cover the rail nor its column.
  await page.waitForTimeout(200);
  for (const isl of await page.locator(".excalidraw .Island").all()) {
    if (!(await isl.isVisible())) continue;
    const ib = await isl.boundingBox();
    expect(overlap(ib, await rail.boundingBox()), "the top-right tools over the rail").toBe(false);
    expect(overlap(ib, await page.getByTestId("board-rail-sub").boundingBox()), "the top-right tools over the walls' controls").toBe(false);
  }
  await shotL("walls");
  // Desenho: Excalidraw's own toolbar, never under the rail.
  await page.getByTestId("board-rail-draw").click();
  const tools = page.locator(".excalidraw .App-menu_top .shapes-section, .excalidraw .App-bottom-bar .App-toolbar").first();
  await expect(tools).toBeVisible();
  expect(overlap(await tools.boundingBox(), await rail.boundingBox()), "Excalidraw's toolbar under the rail").toBe(false);
  await shotL("draw");
}

test("@layout the rail at this size: the same order, nothing cut off or overlapping", async ({ app, page }, info) => {
  await railAtThisSize(app, page, info, "own");
});

for (const [w, h] of [
  [1024, 700],
  [1920, 1080],
]) {
  test.describe(`at ${w} × ${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test("the rail at a desktop's width: the same order, nothing cut off or overlapping", async ({ app, page }, info) => {
      test.skip(!["chromium", "webkit"].includes(info.project.name), "the desktop projects");
      await railAtThisSize(app, page, info, `${w}x${h}`);
    });
  });
}
