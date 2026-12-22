// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The menu of what an editor has picked (board/pickedMenu.tsx, the round of
// 2026-12-22): a teleport point's, a light's, a sound source's, a wall's, a
// door's, several walls' — one narrow column for all, a thing on each line,
// beside what is picked and over neither it nor a token. It stood as a strip
// of buttons that grew sideways and wrapped over the token. Placed by its
// box, on a desktop and on a phone (`SHOTS=<dir>` keeps the pictures).

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, WALLS, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
const TABLE = { root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 };
const c = (cx, cy) => [cx * 70 + 35, cy * 70 + 35];
const POINTS = [
  { id: "tp-aaaaaaaa", at: c(4, 4), to: "tp-bbbbbbbb", shown: true },
  { id: "tp-bbbbbbbb", at: c(14, 3), to: "tp-aaaaaaaa" },
];
const LIGHTS = [{ id: "lt-aaaaaaaa", x: 6 * 70 + 35, y: 10 * 70 + 35, bright: 4.5, dim: 9, color: "#d97706" }];
const SOUNDS = [{ id: "sd-aaaaaaaa", x: 13 * 70 + 35, y: 10 * 70 + 35, src: "Mundo/rio.wav", radius: 6, volume: 60 }];
const token = (id, cx, cy) => ({ id, type: "file", file: "Mundo/Ana.md", x: cx * 70, y: cy * 70, width: 70, height: 70, verso: { token: { size: 1, name: id } } });
// One token on the teleport point, one to its right, where the menu would stand.
const TOKENS = [token("Ana", 4, 4), token("Orc", 6, 4)];

async function open(app, page) {
  await app.open("?vault=empty&table=owner");
  await page.evaluate(([t]) => {
    const h = window.__harness.campaign;
    h.tables = [t];
    h.players = [{ id: "acc-ana", name: "Ana" }];
    window.__harness.emit("campaign-changed", { paths: [] });
  }, [TABLE]);
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await page.evaluate(() => {
    // A second of silence: 8000 Hz, one channel, 8 bits.
    const n = 8000;
    const b = new Uint8Array(44 + n).fill(128);
    const v = new DataView(b.buffer);
    const s = (at, w) => [...w].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
    s(0, "RIFF"), v.setUint32(4, 36 + n, true), s(8, "WAVEfmt "), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 1, true), v.setUint32(24, n, true), v.setUint32(28, n, true), v.setUint16(32, 1, true), v.setUint16(34, 8, true), s(36, "data"), v.setUint32(40, n, true);
    window.__harness.core.put("Mundo/rio.wav", b);
  });
  await drawDungeon(page, "Mundo/cripta.png");
  const scene = { version: 1, map: "m1", grid: GRID, walls: WALLS, teleports: POINTS, lights: LIGHTS, sounds: SOUNDS };
  const nodes = [{ id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: W, height: H, verso: { scene } }, { id: "m1", type: "file", file: "Mundo/cripta.png", x: 0, y: 0, width: W, height: H }, ...TOKENS];
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", "Mundo/Cena.canvas", "Mundo/cripta.png", "Mundo/rio.wav"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The view with the board's point (x, y) at its middle. */
const lookAt = (page, x, y, zoom) =>
  page.evaluate(async ([x, y, zoom]) => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - x, scrollY: st.height / (2 * zoom) - y } });
    // Drawn there before the press: the layers hit by the camera of their last frame.
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  }, [x, y, zoom]);

const over = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;

/** Every row has its drawing (ADR 0126), and their words start at one x. */
async function iconed(rows, word = ":scope > .vtt-ico + span, :scope > .board-token-mark + span") {
  const got = await rows.evaluateAll((els, word) => els.map((e) => ({ text: e.textContent, d: e.querySelector("svg path")?.getAttribute("d") ?? "", x: Math.round(e.querySelector(word)?.getBoundingClientRect().left ?? -1) })), word);
  expect(got.length).toBeGreaterThan(0);
  expect(got.filter((r) => r.d === ""), "rows with no icon").toEqual([]);
  expect(new Set(got.map((r) => r.x)).size, JSON.stringify(got.map((r) => [r.text, r.x]))).toBe(1);
  return got.map((r) => r.text);
}

/** A field's words stand on one line, its value beside them or under them:
 *  never squeezed into a narrow column ("Bloqu-eia", "Meu / volume do /
 *  ambiente", 2026-12-22). Answers the fields whose value is under. */
async function unsqueezed(menu) {
  const got = await menu.locator(".board-picked-row.is-field").evaluateAll((els) =>
    els.map((e) => {
      const word = e.querySelector(".board-picked-word");
      const r = document.createRange();
      r.selectNodeContents(word);
      const lines = new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size;
      const [row, w, v] = [e, word, e.querySelector("input, select")].map((x) => x.getBoundingClientRect());
      return { text: word.textContent, lines, out: v.right > row.right + 0.5 || v.left < row.left - 0.5, over: v.left < w.right - 0.5 && v.top < w.bottom - 0.5, under: v.top >= w.bottom - 0.5 };
    }),
  );
  expect(got.filter((g) => g.lines !== 1 || g.out || g.over), "words squeezed by their value").toEqual([]);
  return got.filter((g) => g.under).map((g) => g.text);
}

/** The menu is one column, inside the screen, over no `clear` box (the board's units). */
async function column(app, page, menu, clear, phone) {
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.width, "a narrow column").toBeLessThan(phone ? 330 : 290);
  const rows = await menu.locator(".board-picked-row").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  expect(rows.length).toBeGreaterThan(1);
  rows.forEach((r, i) => {
    if (i) expect(r.top, "each on its own line").toBeGreaterThanOrEqual(rows[i - 1].bottom - 0.5);
    expect(Math.abs(r.left - rows[0].left)).toBeLessThan(1);
    if (phone) expect(Math.round(r.height)).toBeGreaterThanOrEqual(44);
  });
  await iconed(menu.locator(".board-picked-row"), ".board-picked-word");
  await unsqueezed(menu);
  // What removes it is the last line.
  await expect(menu.locator(".board-picked-row").last()).toHaveClass(/is-danger/);
  for (const [x, y, w, h] of clear) {
    const a = await app.toPage(x, y);
    const b = await app.toPage(x + w, y + h);
    expect(over(box, { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }), `over what stands at ${x}, ${y}`).toBe(false);
  }
}

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test.beforeEach(async ({}, info) => {
      test.skip(/^(phone|tablet)/.test(info.project.name), "its own sizes");
    });
    const zoom = phone ? 0.6 : 1;
    const shot = async (page, name, info) => OUT && info.project.name === "chromium" && (await page.waitForTimeout(400), await page.screenshot({ path: `${OUT}/picked-${phone ? "phone" : "desk"}-${name}.png` }));
    const press = async (app, page, x, y) => {
      const p = await app.toPage(x, y);
      if (phone) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
    };
    const TOKEN_BOXES = TOKENS.map((t) => [t.x, t.y, 70, 70]);

    test("a teleport point's, a light's, a sound's, a wall's and a door's menu is a column beside it, over no token", async ({ app, page }, info) => {
      await open(app, page);
      await app.railMode("teleport");
      await lookAt(page, 5 * 70, 5 * 70, zoom);
      await press(app, page, ...POINTS[0].at);
      const tp = page.getByTestId("board-tp-picked");
      await column(app, page, tp, TOKEN_BOXES, phone);
      await expect(tp).toContainText(/ida e volta com Cripta/i);
      await shot(page, "teleport", info);
      // The arrows go from line to line; Esc lets the point go.
      if (!phone) {
        await page.getByTestId("board-tp-point-shown").focus();
        await page.keyboard.press("ArrowDown");
        await expect(page.getByTestId("board-tp-way")).toBeFocused();
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowUp");
        await expect(page.getByTestId("board-tp-remove")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(tp).toHaveCount(0);
      }

      await app.railMode("light");
      await lookAt(page, LIGHTS[0].x, LIGHTS[0].y, zoom);
      await press(app, page, LIGHTS[0].x, LIGHTS[0].y);
      await column(app, page, page.getByTestId("board-light-picked"), [[LIGHTS[0].x - 10, LIGHTS[0].y - 10, 20, 20]], phone);
      await shot(page, "light", info);

      await app.railMode("sound");
      await lookAt(page, SOUNDS[0].x, SOUNDS[0].y, zoom);
      await press(app, page, SOUNDS[0].x, SOUNDS[0].y);
      await column(app, page, page.getByTestId("board-sound-picked"), [[SOUNDS[0].x - 10, SOUNDS[0].y - 10, 20, 20]], phone);
      await shot(page, "sound", info);
      await page.getByTestId("board-sound-scene").click();
      await expect(page.getByTestId("board-sound-scene-pop")).toBeVisible();
      expect(await unsqueezed(page.getByTestId("board-sound-scene-pop"))).toEqual(["Meu volume do ambiente"]);
      await shot(page, "sound-scene", info);
      await page.keyboard.press("Escape");

      await app.railMode("walls");
      await page.getByTestId("board-walls-mode-select").click();
      await lookAt(page, 5 * 70, 3 * 70, zoom);
      // The room's upright wall, then its door (a phone's column beside a
      // wall may have to stand over a token: it never hides the wall).
      const tokens = phone ? [] : TOKEN_BOXES;
      await press(app, page, 70, 3 * 70);
      await column(app, page, page.getByTestId("board-walls-picked"), [[68, 70, 4, 350], ...tokens], phone);
      await shot(page, "wall", info);
      await press(app, page, 7 * 70, 2.5 * 70);
      await column(app, page, page.getByTestId("board-walls-picked"), [[7 * 70 - 2, 140, 4, 70], ...tokens], phone);
      await expect(page.getByTestId("board-walls-open")).toHaveText("Abrir a porta");
      await shot(page, "door", info);
    });

    // No side of the light has room for its menu, which stands over it: the
    // tap that picked the light opened its colours (2026-12-22).
    test("the tap that picks a thing presses no line of the menu that opens under the finger", async ({ app, page }) => {
      test.skip(!phone, "a finger's");
      await page.setViewportSize({ width: 360, height: 600 });
      await open(app, page);
      await app.railMode("light");
      await lookAt(page, LIGHTS[0].x, LIGHTS[0].y, zoom);
      await page.evaluate(() => {
        window.__pressed = [];
        for (const t of ["mousedown", "click"]) document.addEventListener(t, (e) => e.target.closest?.(".board-picked") && window.__pressed.push([t, e.defaultPrevented]), false);
      });
      await press(app, page, LIGHTS[0].x, LIGHTS[0].y);
      const menu = page.getByTestId("board-light-picked");
      await expect(menu).toBeVisible();
      const at = await app.toPage(LIGHTS[0].x, LIGHTS[0].y);
      expect(over(await menu.boundingBox(), { x: at.x - 4, y: at.y - 4, width: 8, height: 8 }), "the menu stands over the light").toBe(true);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.__pressed)).toEqual([]);
      expect(await menu.evaluate((m) => m.contains(document.activeElement))).toBe(false);
      // A press of its own does what the line says.
      await menu.getByTestId("board-light-flicker").tap();
      await expect(menu.getByTestId("board-light-flicker")).toBeChecked();
      await menu.getByTestId("board-light-nocolor").tap();
      await expect(menu.getByTestId("board-light-nocolor")).toHaveCount(0);
      await expect(menu.getByTestId("board-light-hues")).toHaveCount(0);
    });

    // The right-click menus had words alone, and the editors' ⋯ their own look (2026-12-22).
    test("the board's other menus have an icon on every row: the map, a door, several tokens, a token, the scene, the fog", async ({ app, page }, info) => {
      test.skip(phone, "a mouse's right button; the phone's sheets are the same rows");
      await open(app, page);
      const rows = page.getByTestId("board-empty-menu").getByRole("menuitem");
      const right = async (x, y) => {
        const p = await app.toPage(x, y);
        await page.mouse.click(p.x, p.y, { button: "right" });
        await expect(rows.first()).toBeVisible();
      };
      await lookAt(page, 7 * 70, 5 * 70, 1);
      await right(3 * 70, 2 * 70);
      expect(await iconed(rows)).toEqual(expect.arrayContaining(["Mover mapa", "Colar", "Marcar ponto"]));
      await shot(page, "menu-map", info);
      await page.keyboard.press("Escape");
      await right(7 * 70, 2.5 * 70);
      expect(await iconed(rows)).toEqual(["Abrir a porta", "Trancar"]);
      await shot(page, "menu-door", info);
      await page.keyboard.press("Escape");

      // Several tokens: what removes them is last, after a line, in red.
      const [a, b] = [await app.toPage(...POINTS[0].at), await app.toPage(...c(6, 4))];
      await page.mouse.click(a.x, a.y);
      await page.keyboard.down("Shift");
      await page.mouse.click(b.x, b.y);
      await page.keyboard.up("Shift");
      await right(...c(6, 4));
      expect((await iconed(rows)).length).toBeGreaterThan(2);
      await expect(rows.last()).toHaveClass(/is-danger/);
      expect(await rows.last().evaluate((e) => e.previousElementSibling?.className)).toBe("vtt-menu-sep");
      await shot(page, "menu-tokens", info);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");

      // One token's own menu, and its list of lights.
      await page.mouse.click(b.x, b.y, { button: "right" });
      await page.getByTestId("board-token-panel-menu").click();
      const own = page.getByTestId("board-token-panel-menu-list");
      await iconed(own.locator(".vtt-menu-item"));
      await page.getByTestId("board-token-panel-light").click();
      await iconed(own.locator(".vtt-menu-item"));
      await shot(page, "menu-light", info);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");

      // The scene's chip, and its weather.
      await page.getByTestId("board-scene-bar-scene").click();
      const chip = page.getByTestId("board-scene-bar-scene-menu");
      await iconed(chip.locator(".vtt-menu-item"));
      await shot(page, "menu-scene", info);
      await page.getByTestId("board-scene-bar-weather").click();
      await iconed(chip.locator(".vtt-menu-item"));
      await shot(page, "menu-weather", info);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");

      await app.railMode("fog");
      await page.getByTestId("board-fog-more").click();
      await iconed(page.getByTestId("board-fog-more-menu").getByRole("menuitem"));
      await shot(page, "menu-fog", info);
    });

    test("in the dark theme too", async ({ app, page }, info) => {
      test.skip(!OUT, "a picture");
      await page.emulateMedia({ colorScheme: "dark" });
      await open(app, page);
      await app.railMode("teleport");
      await lookAt(page, 5 * 70, 5 * 70, zoom);
      await press(app, page, ...POINTS[0].at);
      await shot(page, "teleport-dark", info);
      if (phone) return;
      await app.railMode("light");
      await lookAt(page, LIGHTS[0].x, LIGHTS[0].y, zoom);
      await press(app, page, LIGHTS[0].x, LIGHTS[0].y);
      await shot(page, "light-dark", info);
    });
  });
}
