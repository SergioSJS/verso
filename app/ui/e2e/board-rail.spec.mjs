// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The VTT mode rail (ADR 0124, steps R1 and R2) and the ping, in the
// browser harness, behind the switch it grows behind (this browser's,
// turned on here before the window loads):
//
// - the rail on the board's right edge once the board has a scene: the
//   game master's modes in the ADR's order (Iluminação with T13), Tokens chosen
//   at a table; a vertical toolbar named "Modos da mesa", roving focus,
//   the mode said politely and shown by aria-pressed and a frame;
// - T X M P N J G choose (Alt + the letter in Desenho), Esc never changes
//   the mode; the editors open as modes, their bars a sub-column with no
//   Concluir; the top bar keeps the switches and the session;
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
const MODES = ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"];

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
/** Every mode of the rail in its order, ⋯'s too (a phone's bar holds
 *  seven and ⋯ since Iluminação came, ADR 0124 item 9). */
const allModes = async (page) => {
  const more = page.getByTestId("board-rail-more");
  if ((await more.count()) === 0) return modes(page);
  await more.click();
  const all = await modes(page);
  await page.keyboard.press("Escape");
  return all;
};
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
  // The top bar: no mode and no tools any more; Desfazer; no Jogar, no switch (R7).
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar.getByTestId("board-scene-bar-ruler")).toHaveCount(0);
  await expect(bar.getByTestId("board-scene-bar-walls-edit")).toHaveCount(0);
  await expect(bar.locator(".tbar-btn[data-testid='board-scene-bar-play']")).toHaveCount(0);
  await expect(bar.getByTestId("board-play-undo")).toBeVisible();
  await page.getByTestId("board-scene-bar-more").click();
  await expect(page.getByTestId("board-scene-bar-more-menu")).toBeVisible();
  await expect(page.getByTestId("board-rail-switch")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-play")).toHaveCount(0);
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
  // Som has its tool since ADR 0124 item 11 (built 2026-11-20): Som da cena.
  await expect(page.getByTestId("board-sound-scene")).toBeVisible();
  // Its layer takes the keys, as Iluminação's does: back on the rail, Home.
  await page.getByTestId("board-rail-sound").focus();
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();
  await page.keyboard.press(" ");
  expect(await pressed(page)).toBe("tokens");
  // The mode chosen is framed, not only coloured: beside its tools, its
  // frame is the tab's outline, open on their side (the maintainer,
  // 2026-11-22; e2e/board-rail-tab.spec.mjs), and its icon filled.
  await expect(page.getByTestId("board-rail-sub")).toHaveAttribute("data-tab", "top");
  const frame = await first.evaluate((b) => ["Top", "Right", "Bottom", "Left"].map((s) => [getComputedStyle(b)[`border${s}Width`], getComputedStyle(b)[`border${s}Style`]]));
  expect(frame).toEqual([["1px", "solid"], ["1px", "solid"], ["1px", "solid"], ["0px", "solid"]]);
  expect(await first.evaluate((b) => getComputedStyle(b.querySelector(".vtt-ico path")).fill)).not.toBe("none");
});

test("a mode's letter typed while the focus goes to the mode before it is still the board's", async ({ app, page }) => {
  await furnish(app);
  const spot = await floor(app);
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.press("g");
  expect(await pressed(page)).toBe("teleport");
  // A busy window, made exact: J is handled and drawn, its layer gone
  // with the focus, and X comes before the focus is moved to Notas's
  // layer (a timer later). X fell on the page's body and was dropped
  // (Notas stayed; the battery of 2026-11-22, J then X).
  const at = await page.evaluate(async () => {
    const key = (k) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: `Key${k.toUpperCase()}`, bubbles: true, cancelable: true, composed: true }));
    key("j");
    for (let i = 0; i < 20 && document.activeElement !== document.body; i++) await Promise.resolve();
    const where = document.activeElement.tagName;
    key("x");
    return where;
  });
  expect(at).toBe("BODY");
  await expect.poll(() => pressed(page)).toBe("draw");
  // And the focus still reaches Desenho's surface, Excalidraw's.
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".excalidraw") !== null)).toBe(true);
});

test("Desenho clicked with the mouse: a tool's letter typed next picks the tool; chosen by a key, the focus stays on its button", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone") || info.project.name.startsWith("tablet"), "a mouse and a keyboard");
  await furnish(app);
  const tool = () => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type);
  await page.getByTestId("board-rail-draw").click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains("excalidraw"))).toBe(true);
  await page.keyboard.press("p");
  await expect.poll(tool).toBe("freedraw");
  await page.getByTestId("board-rail-tokens").click();
  await page.getByTestId("board-rail-draw").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("board-rail-draw")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(200);
  await expect(page.getByTestId("board-rail-draw")).toBeFocused();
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

test("Tokens mode: two pans in a row on a busy window add up, and the view is drawn when the button is let go", async ({ app, page }) => {
  await furnish(app);
  const spot = await floor(app);
  // A slow window, made exact: every event of both drags in one task, so
  // nothing is drawn between them. A pan's view is Excalidraw's state only
  // once React renders it, and React renders a pointer move's update in a
  // later task: a second press read the view from before the first drag
  // and put it back (-60 for -120; the battery of 2026-11-22 read a pan
  // back at its second move of six).
  const r = await page.evaluate(([x, y]) => {
    const api = window.__VERSO_TEST__.board;
    const layer = document.querySelector(".board-tokens-mode");
    const view = () => ({ x: api.getAppState().scrollX, y: api.getAppState().scrollY, z: api.getAppState().zoom.value });
    const ev = (type, cx, cy, buttons) =>
      layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons, clientX: cx, clientY: cy }));
    const before = view();
    const moved = () => {
      const v = view();
      return [Math.round((v.x - before.x) * before.z), Math.round((v.y - before.y) * before.z)];
    };
    const out = [];
    for (let k = 0; k < 2; k++) {
      ev("pointerdown", x, y, 1);
      for (let i = 1; i <= 6; i++) ev("pointermove", x - 10 * i, y - (40 / 6) * i, 1);
      ev("pointerup", x - 60, y - 40, 0);
      out.push(moved());
    }
    return out;
  }, [spot.x, spot.y]);
  expect(r).toEqual([
    [-60, -40],
    [-120, -80],
  ]);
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

test("a note's card opens beside in Tokens mode", async ({ app, page }) => {
  await furnish(app);
  await app.show("pista");
  await app.settledView();
  const c = await app.centerOf("pista");
  await page.mouse.click(c.x, c.y);
  await expect(page.locator(".pane .leaf:not([hidden]):not(:has(.board-root))", { hasText: "Uma pegada no barro" }).first()).toBeVisible();
});

test("a player's rail: Tokens · Desenho · Medir · Notas", async ({ app, page }) => {
  await furnish(app, "player");
  const got = await modes(page);
  expect(got).toEqual(["tokens", "draw", "measure", "notes"]);
  expect(await pressed(page)).toBe("tokens");
  // Her Tokens mode has no tools of its own: no second rail.
  await expect(page.getByTestId("board-rail-sub")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the rail is a bottom bar in the same order, 44 px a button", async ({ app, page }, info) => {
    await furnish(app);
    const rail = page.getByTestId("board-rail");
    await expect(rail).toHaveClass(/is-phone/);
    await expect(rail).toHaveAttribute("aria-orientation", "horizontal");
    expect(await allModes(page)).toEqual(MODES);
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
  expect(await allModes(page)).toEqual(MODES);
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

// The Mac review of 2026-11-20 (M5a): at 1180 px wide the undo island cut
// the first letter of the foot's line (the board's tools at the top, the
// line at the very foot, between the zoom-and-undo island and help). Here
// the left island is made as wide as it reaches under the line's start:
// the line keeps clear of it, whole; and at every desktop width too.
test("the foot's line clear of the bottom islands", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "the desktop projects");
  await page.setViewportSize({ width: 1920, height: 900 });
  await furnish(app);
  const foot = page.locator(".board-edit-foot").first();
  await expect(foot).toBeVisible();
  await expect(page.locator(".excalidraw .footer-center .board-ex-tools")).toHaveCount(0);
  const islands = page.locator(".excalidraw .layer-ui__wrapper__footer-left > *, .excalidraw .layer-ui__wrapper__footer-right > *");
  const clear = async (w) => {
    const fb = await foot.boundingBox();
    for (const isl of await islands.all()) {
      if (!(await isl.isVisible())) continue;
      const ib = await isl.boundingBox();
      expect(overlap(fb, ib), `${w} px: the foot's line over a bottom island: ${JSON.stringify({ fb, ib })}`).toBe(false);
    }
    expect(inside(fb, await page.locator(".board-canvas").boundingBox()), `${w} px: the foot's line inside the board`).toBe(true);
    expect(await foot.locator(".board-edit-hint").evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${w} px: the line whole`).toBe(true);
  };
  // The zoom-and-undo island reaching 120 px under the line's start (a narrow pane's case).
  const fb = await foot.boundingBox();
  await page.locator(".excalidraw .layer-ui__wrapper__footer-left > *").first().evaluate((el, to) => {
    const r = el.getBoundingClientRect();
    el.style.width = `${Math.round(to - r.left)}px`;
    el.style.maxWidth = "none";
  }, fb.x + 120);
  await page.waitForTimeout(300);
  await clear("a wide island");
  if (OUT) await page.screenshot({ path: `${OUT}/foot-island-${info.project.name}.png` });
  await page.locator(".excalidraw .layer-ui__wrapper__footer-left > *").first().evaluate((el) => {
    el.style.width = "";
    el.style.maxWidth = "";
  });
  for (let w = 860; w <= 2000; w += 60) {
    await page.setViewportSize({ width: w, height: 820 });
    await page.waitForTimeout(150);
    await clear(w);
  }
});

// ---------------------------------------------------------------------------
// The sub-rail (the maintainer, 2026-11-19: "os botões que abrem a partir do
// primeiro trilho deveriam abrir um novo trilho logo ao lado, coladinho do
// primeiro, e não uma janela gigante ocupando espaço"): a mode's tools are a
// second narrow column of icons flush against the rail's left side (a row
// just above the bottom bar on a phone), their options small pop-outs, the
// counts in tooltips; a mode with no tools has none.

const sub = (page) => page.getByTestId("board-rail-sub");
const flatNow = async (page) => (await page.getByTestId("board-rail").getAttribute("class")).includes("is-phone");
const subTools = (page) => sub(page).locator("[data-sub-item]").evaluateAll((bs) => bs.map((b) => b.dataset.testid));
const shootSub = async (page, info, what) => {
  if (OUT) await page.screenshot({ path: `${OUT}/sub-${info.project.name}-${what}.png` });
};
/** Polled until a sub-rail's box stops moving (a mode just chosen). */
const settledSub = async (page) => {
  let last = "";
  await expect
    .poll(async () => {
      const b = await sub(page).boundingBox();
      const now = JSON.stringify(b && [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
};

/** The sub-rail at this size: narrow, flush beside the rail (a row just above
 *  it on a phone), icons only and named, nothing cut off, nothing over the
 *  rail, the foot's line, the board's own tools or the map's middle. */
async function subFits(page, what) {
  await settledSub(page);
  const flat = await flatNow(page);
  const canvas = await page.locator(".board-canvas").boundingBox();
  const r = await page.getByTestId("board-rail").boundingBox();
  const s = await sub(page).boundingBox();
  await expect(sub(page)).toHaveAttribute("role", "toolbar");
  await expect(sub(page)).toHaveAttribute("aria-orientation", flat ? "horizontal" : "vertical");
  if (flat) {
    expect(s.height, `${what}: the row's height`).toBeLessThanOrEqual(48);
    expect(s.y + s.height, `${what}: the row above the bar`).toBeLessThanOrEqual(r.y + 1);
    expect(r.y - (s.y + s.height), `${what}: the row just above the bar`).toBeLessThanOrEqual(12);
  } else {
    expect(s.width, `${what}: the sub-rail's width`).toBeLessThanOrEqual(48);
    expect(Math.abs(s.x + s.width - r.x), `${what}: flush against the rail`).toBeLessThanOrEqual(1.5);
    // Level with the rail, unless the chosen mode's button lies lower than
    // the column reaches: then it is moved down to reach past it, one tab
    // with it (the maintainer, 2026-11-22; e2e/board-rail-tab.spec.mjs).
    if ((await sub(page).getAttribute("data-tab")) === "mid") {
      const a = await page.getByTestId("board-rail").locator(".board-rail-btn.is-on").boundingBox();
      expect(s.y + s.height, `${what}: the column reaches past its button`).toBeGreaterThanOrEqual(a.y + a.height + 3);
    } else expect(Math.abs(s.y - r.y), `${what}: level with the rail`).toBeLessThanOrEqual(2);
  }
  expect(inside(s, canvas), `${what}: inside the board`).toBe(true);
  expect(overlap(s, r), `${what}: over the rail`).toBe(false);
  // No head: the chosen mode's icon is not repeated at the column's top (the
  // maintainer's shot of 2026-11-22: the column and the button are one tab);
  // every part of the column is a tool or a group of them, the first tool
  // at the column's very start.
  await expect(sub(page).locator('.board-sub-head, [data-testid="board-sub-head"]')).toHaveCount(0);
  const loose = await sub(page).locator(".board-sub-col > *").evaluateAll((cs) => cs.filter((c) => !c.matches("[data-sub-item]") && !c.querySelector("[data-sub-item]")).length);
  expect(loose, `${what}: a part of the column that is no tool`).toBe(0);
  const first = await sub(page).locator("[data-sub-item]").first().boundingBox();
  const last = await sub(page).locator("[data-sub-item]").last().boundingBox();
  // On a phone a row of one tool is centred in its least width: nothing before it but the margin after it.
  if (flat) expect(first.x - s.x - Math.max(0, s.x + s.width - (last.x + last.width) - 8), `${what}: the first tool at the row's start`).toBeLessThanOrEqual(8);
  else expect(first.y - s.y, `${what}: the first tool at the column's top`).toBeLessThanOrEqual(8);
  // Nothing cut off: the column scrolls nothing away.
  const cut = await sub(page).locator(".board-sub-col").evaluate((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1);
  expect(cut, `${what}: a tool cut off`).toBe(false);
  // Icons only, each named; every one inside the sub-rail and painted.
  for (const b of await sub(page).locator("[data-sub-item]").all()) {
    const box = await b.boundingBox();
    expect(inside(box, s), `${what}: a tool outside its rail`).toBe(true);
    expect((await b.innerText()).trim(), `${what}: words on an icon`).toBe("");
    expect((await b.getAttribute("aria-label")) ?? "", `${what}: a tool with no name`).not.toBe("");
    const painted = await b.evaluate((e) => {
      const g = e.querySelector("svg, .board-edit-swatch, .board-sub-dot");
      const rb = g?.getBoundingClientRect();
      return !!rb && rb.width >= 4 && rb.height >= 4;
    });
    expect(painted, `${what}: an icon not drawn`).toBe(true);
  }
  // The foot's line, the board's own tools: never over it nor the rail.
  for (const f of await page.locator(".board-edit-foot").all()) {
    if (!(await f.isVisible())) continue;
    const fb = await f.boundingBox();
    expect(overlap(fb, s), `${what}: the foot's line over the sub-rail`).toBe(false);
    expect(overlap(fb, r), `${what}: the foot's line over the rail`).toBe(false);
    expect(inside(fb, canvas), `${what}: the foot's line cut off`).toBe(true);
  }
  for (const isl of await page.locator(".excalidraw .Island").all()) {
    if (!(await isl.isVisible())) continue;
    expect(overlap(await isl.boundingBox(), s), `${what}: the board's tools over the sub-rail`).toBe(false);
  }
  // The map's middle stays clear.
  const mid = await page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y);
    return e?.closest(".board-sub, .board-rail, .board-edit-foot, .board-sub-pop") ? e.className : null;
  }, [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2]);
  expect(mid, `${what}: the map's middle covered`).toBeNull();
  return { s, r, canvas, flat };
}

/** A press on a board point, let go where it was. */
const tapAt = async (app, page, bx, by) => {
  const p = await app.toPage(bx, by);
  await page.mouse.click(p.x, p.y);
};
/** A drag between two board points. */
const dragOn = async (app, page, [ax, ay], [bx, by]) => {
  const a = await app.toPage(ax, ay);
  const b = await app.toPage(bx, by);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
};

test("@layout the sub-rail: a narrow column flush beside the rail, each tool works, nothing overlaps", async ({ app, page }, info) => {
  test.setTimeout(120_000);
  await furnish(app);

  // Tokens: ＋ Token and Mover livre, icons beside the rail.
  expect(await subTools(page)).toEqual(["board-rail-add-token", "board-rail-free"]);
  await subFits(page, "tokens");
  await shootSub(page, info, "tokens");
  const free = page.getByTestId("board-rail-free");
  await expect(free).toHaveAttribute("aria-pressed", "false");
  await free.click();
  await expect(free).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-sub-said")).toHaveText("Mover livre: ligado");
  await free.click();
  await expect(free).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("board-rail-add-token").click();
  const field = page.getByRole("combobox", { name: "Token de qual nota?" });
  // A phone's keyboard is not raised by itself.
  if (!info.project.use.isMobile) await expect(field).toBeFocused();
  await field.fill("Pista");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Pista");
  await field.press("Enter");
  await expect.poll(async () => (await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => !e.isDeleted && e.customData?.canvas?.file === "Mundo/Pista.md" && e.customData.canvas.verso?.token).length))).toBe(1);

  // Paredes: five tools; a wall drawn with Desenhar; the count in the tooltip.
  await page.getByTestId("board-rail-walls").click();
  // At a table the board is served: ⋯ holds "Start again from the file".
  expect(await subTools(page)).toEqual(["board-walls-mode-draw", "board-walls-mode-half", "board-walls-mode-door", "board-walls-mode-select", "board-walls-mode-toggle", "board-walls-more"]);
  await subFits(page, "walls");
  const walls0 = await page.getByTestId("board-walls-text").textContent();
  await page.getByTestId("board-walls-mode-door").click();
  await expect(page.getByTestId("board-walls")).toHaveAttribute("data-mode", "door");
  await expect(page.getByTestId("board-sub-said")).toHaveText("Porta");
  await page.getByTestId("board-walls-mode-draw").click();
  await expect(page.getByTestId("board-walls-mode-draw")).toHaveAttribute("aria-pressed", "true");
  await tapAt(app, page, 9 * 70, 12 * 70);
  await tapAt(app, page, 11 * 70, 12 * 70);
  await page.keyboard.press("Escape");
  const n = (t) => Number(/^(\d+)/.exec(t)[1]);
  await expect.poll(async () => n(await page.getByTestId("board-walls-text").textContent())).toBe(n(walls0) + 1);
  if (!info.project.use.hasTouch) {
    // The count, which the column's head carried, is the chosen mode's tooltip.
    await page.getByTestId("board-rail-walls").hover();
    await expect(page.getByTestId("bar-tip")).toContainText(/\d+ paredes?, \d+ portas?/);
  }
  await shootSub(page, info, "walls");

  // Névoa: cover / reveal, the four shapes, ⋯; a rectangle painted; the brush's size a pop-out.
  await page.getByTestId("board-rail-fog").click();
  expect(await subTools(page)).toEqual(["board-fog-cover", "board-fog-reveal", "board-fog-shape-rect", "board-fog-shape-poly", "board-fog-shape-brush", "board-fog-shape-cells", "board-fog-more"]);
  await subFits(page, "fog");
  await page.getByTestId("board-fog-shape-rect").click();
  await page.getByTestId("board-fog-cover").click();
  await expect(page.getByTestId("board-fog-cover")).toHaveAttribute("aria-pressed", "true");
  const alpha = () =>
    page.evaluate(([x, y]) => {
      const s = window.__VERSO_TEST__.board.getAppState();
      const c = document.querySelector('[data-testid="board-scene-grid"]');
      const z = s.zoom.value * (window.devicePixelRatio || 1);
      const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z) - 3, Math.round((y + s.scrollY) * z) - 3, 6, 6).data;
      let a = 0;
      for (let i = 3; i < d.length; i += 4) a += d[i];
      return a / (d.length / 4);
    }, [4 * 70, 8 * 70]);
  const before = await alpha();
  await dragOn(app, page, [3 * 70, 7 * 70], [5 * 70, 9 * 70]);
  await expect(page.getByTestId("board-fog-said")).toHaveText(/1 área coberta/);
  await expect.poll(alpha, { message: "the fog painted where the rectangle was" }).toBeGreaterThan(before + 20);
  await page.getByTestId("board-fog-shape-brush").click();
  expect(await subTools(page)).toContain("board-fog-size-open");
  await subFits(page, "fog-brush");
  await page.getByTestId("board-fog-size-open").click();
  const pop = page.getByTestId("board-fog-size-pop");
  await expect(pop).toBeVisible();
  await expect(page.getByTestId("board-fog-size")).toBeFocused();
  const pb = await pop.boundingBox();
  const { s: fs, r: fr, canvas, flat } = await subFits(page, "fog-brush-open");
  expect(inside(pb, canvas), "the size's pop-out inside the board").toBe(true);
  expect(await pop.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && Array.from(e.querySelectorAll("*")).every((c) => c.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)), "the size's pop-out cuts its contents").toBe(true);
  expect(overlap(pb, fs), "the pop-out over its sub-rail").toBe(false);
  expect(overlap(pb, fr), "the pop-out over the rail").toBe(false);
  if (flat) expect(pb.y + pb.height).toBeLessThanOrEqual(fs.y);
  else expect(pb.x + pb.width).toBeLessThanOrEqual(fs.x);
  const size0 = Number(await page.getByTestId("board-fog-size").inputValue());
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Number(await page.getByTestId("board-fog-size").inputValue())).toBe(size0 + 8);
  await shootSub(page, info, "fog-brush");
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(page.getByTestId("board-fog-size-open")).toBeFocused();
  await dragOn(app, page, [8 * 70, 3 * 70], [10 * 70, 3 * 70]);
  await expect(page.getByTestId("board-fog-said")).toHaveText(/2 áreas cobertas/);
  // ⋯: its menu beside it, inside the board.
  await page.getByTestId("board-fog-more").click();
  const menu = page.getByTestId("board-fog-more-menu");
  await expect(menu.getByTestId("board-fog-reveal-all")).toBeVisible();
  const mb = await menu.boundingBox();
  expect(inside(mb, canvas), "the ⋯ menu inside the board").toBe(true);
  // Painted on paper, not see-through.
  expect(await menu.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect(await menu.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(overlap(mb, fs), "the ⋯ menu over its sub-rail").toBe(false);
  await shootSub(page, info, "fog-more");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // Teleporte: two switches; two points placed.
  await page.getByTestId("board-rail-teleport").click();
  expect(await subTools(page)).toEqual(["board-tp-oneway", "board-tp-shown"]);
  await subFits(page, "teleport");
  const one = page.getByTestId("board-tp-oneway");
  const was = await one.getAttribute("aria-pressed");
  await one.click();
  await expect(one).toHaveAttribute("aria-pressed", was === "true" ? "false" : "true");
  await one.click();
  await expect(one).toHaveAttribute("aria-pressed", was);
  await tapAt(app, page, 2 * 70 + 35, 9 * 70 + 35);
  await expect(page.getByTestId("board-teleports")).toHaveAttribute("data-pending", "1");
  await tapAt(app, page, 6 * 70 + 35, 11 * 70 + 35);
  await expect(page.getByTestId("board-tp-count")).toHaveText("2 pontos");
  await shootSub(page, info, "teleport");

  // Medir: Régua · Área (ADR 0121 item 3), then the ruler's two tools, off until something is measured.
  await page.getByTestId("board-rail-measure").click();
  expect(await subTools(page)).toEqual(["board-measure-ruler", "board-measure-area", "board-ruler-back", "board-ruler-clear"]);
  await subFits(page, "measure");
  await expect(page.getByTestId("board-ruler-clear")).toBeDisabled();
  await dragOn(app, page, [3 * 70 + 35, 8 * 70 + 35], [6 * 70 + 35, 8 * 70 + 35]);
  await expect(page.getByTestId("board-ruler-text")).toHaveText(/4,5\s?m/);
  await expect(page.getByTestId("board-ruler-clear")).toBeEnabled();
  await shootSub(page, info, "measure");
  await page.getByTestId("board-ruler-clear").click();
  await expect(page.getByTestId("board-ruler-text")).toHaveText("Nenhuma medida");

  // Notas has its tools since R8 (e2e/board-rail-notes.spec.mjs); Som its Som da cena since ADR 0124 item 11 (e2e/board-sound.spec.mjs).
  await page.getByTestId("board-rail-notes").click();
  await expect(page.getByTestId("board-rail-notes")).toHaveAttribute("aria-pressed", "true");
  await expect(sub(page)).toBeVisible();
  await shootSub(page, info, "notes");
  // On a phone Som is behind the bar's ⋯ since Iluminação came (seven and ⋯).
  await app.railMode("sound");
  await expect(sub(page)).toBeVisible();
  expect(await subTools(page)).toEqual(["board-sound-scene"]);
});

test("the sub-rail's keys: → enters it from the rail, ↑ ↓ rove, ← goes back; tools are said", async ({ app, page }) => {
  await furnish(app);
  await page.getByTestId("board-rail-walls").click();
  const rail = page.getByTestId("board-walls-mode-draw");
  await page.getByTestId("board-rail-walls").focus();
  await page.keyboard.press("ArrowRight");
  await expect(rail).toBeFocused();
  await expect(sub(page).locator('[data-sub-item][tabindex="0"]')).toHaveCount(1);
  await expect(sub(page)).toHaveAttribute("aria-label", "Paredes e portas");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("board-walls-mode-half")).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByTestId("board-walls-more")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rail).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("board-walls-mode-toggle")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("board-walls")).toHaveAttribute("data-mode", "toggle");
  await expect(page.getByTestId("board-sub-said")).toHaveText("Abrir e fechar");
  // ← back to the rail, on the mode; → again lands on the tool kept.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("board-rail-walls")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("board-walls-mode-toggle")).toBeFocused();
  // The count is the toolbar's description.
  const desc = await sub(page).evaluate((e) => document.getElementById(e.getAttribute("aria-describedby"))?.textContent);
  expect(desc).toMatch(/\d+ paredes?, \d+ portas?/);
  // Som has its tool (ADR 0124 item 11): → enters on Som da cena, ← goes back.
  await page.getByTestId("board-rail-sound").click();
  await expect(sub(page)).toBeVisible();
  await page.getByTestId("board-rail-sound").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("board-sound-scene")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("board-rail-sound")).toBeFocused();
});


// ---------------------------------------------------------------------------
// The grid aligner (ADR 0121 item 2) on the rail (the merge of 2026-11-20):
// the scene chip's Grade… (R3; it was the rail's ⋯) opens the aligner's strip, no dialog; while it is
// open the rail and its sub-rail step aside (on a phone the sheet would lie
// over them) and its keys are the aligner's, never a mode's; Pronto writes
// once and gives the rail back where it was.
test("@layout the scene chip's Grade… opens the grid aligner: the rail steps aside, its keys are the aligner's, Pronto gives it back", async ({ app, page }) => {
  await furnish(app);
  const rail = page.getByTestId("board-rail");
  expect(await pressed(page)).toBe("tokens");
  await expect(page.getByTestId("board-rail-sub")).toBeVisible();
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  const strip = page.getByTestId("board-grid-strip");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("board-scene-dialog")).toHaveCount(0);
  // The rail and the sub-rail out of the strip's way, at every size.
  await expect(rail).toBeHidden();
  await expect(page.getByTestId("board-rail-sub")).toBeHidden();
  // Its keys: a nudge, and a mode's letter that changes no mode and leaves
  // the strip open.
  await page.getByTestId("board-grid-align").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("p");
  await page.keyboard.press("m");
  await expect(strip).toBeVisible();
  await page.getByTestId("board-grid-done").click();
  await expect(strip).toBeHidden();
  const grid = async () => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes.find((n) => n.id === "cena").verso.scene.grid;
  await expect.poll(async () => (await grid()).origin[0], { timeout: 8000 }).toBeCloseTo(10, 0);
  expect((await grid()).size).toBe(70);
  await expect(rail).toBeVisible();
  // Again: + makes the cell one larger (Tokens mode kept every single
  // character from the board); Esc writes nothing.
  const before = await app.file("Mundo/Cena.canvas");
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await expect(strip).toBeVisible();
  await expect(rail).toBeHidden();
  // Aligned once (Pronto wrote its anchor), Alinhar opens folded (2026-11-26); the keys still step the grid.
  await expect(page.getByTestId("board-grid-tools")).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("board-grid-tools").click();
  await page.getByTestId("board-grid-align").focus();
  await page.keyboard.press("Shift+Equal");
  await expect.poll(async () => Number(await page.getByTestId("board-grid-cell").inputValue())).toBeCloseTo(71, 0);
  await page.keyboard.press("Escape");
  await expect(strip).toBeHidden();
  await page.waitForTimeout(600);
  expect(await app.file("Mundo/Cena.canvas")).toBe(before);
  // The rail back, in the mode it had.
  await expect(rail).toBeVisible();
  expect(await pressed(page)).toBe("tokens");
  await expect(page.getByTestId("board-rail-sub")).toBeVisible();
});

// The real-app retest of 2026-11-22: Excalidraw's panel of the selection's
// properties (Opacidade, Camadas, Ações) stayed open over the board after
// the switch from Desenho to Tokens, until Esc. Away in every mode but Desenho.
test("the selection's properties panel of Desenho is away once the mode is Tokens", async ({ app, page }, info) => {
  test.skip(/phone/.test(info.project.name), "a computer's and a tablet's panel");
  await furnish(app);
  await app.railMode("draw");
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const was = a.getSceneElementsIncludingDeleted();
    const box = { id: "caixa", type: "rectangle", x: 1600, y: 400, width: 120, height: 80, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 11, version: 1, versionNonce: 11, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: null };
    a.updateScene({ elements: [...was, box], appState: { selectedElementIds: { caixa: true } }, captureUpdate: "IMMEDIATELY" });
  });
  const panel = page.locator(".excalidraw .selected-shape-actions, .excalidraw .compact-shape-actions").first();
  await expect(panel).toBeVisible();
  await app.railMode("tokens");
  await expect(panel).toBeHidden();
});
