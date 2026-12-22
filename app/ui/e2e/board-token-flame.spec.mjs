// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's light shown and put out (the real-Mac review of 2026-11-23: a
// goblin's torch lit a room and nothing on the board said so). The game
// master sees a flame at the corner of a token that carries a light; a
// click puts it out (`off`, its radii kept) and lights it again; the token
// selected shows its reach. A player is shown no flame.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const withTorch = () => {
  const b = boardOf();
  const t1 = b.nodes.find((n) => n.id === "t1");
  t1.verso.token.light = { bright: 2, dim: 4 };
  return b;
};
const lightInFile = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "t1").verso.token.light;

test("the game master's flame puts a token's light out and lights it again, its radii kept", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  const flame = page.locator('.board-token-flame[data-token="t1"]');
  await expect(flame).toBeVisible();
  await expect(flame).toHaveAttribute("aria-pressed", "true");
  await expect(flame).toHaveAccessibleName("Apagar a luz de Heroína");
  await flame.click();
  await expect(flame).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => lightInFile(app)).toEqual({ bright: 2, dim: 4, off: true });
  await flame.click();
  await expect(flame).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lightInFile(app)).toEqual({ bright: 2, dim: 4 });
});

test("the token selected shows its light's reach; a player is shown no flame", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  await expect(page.locator('.board-token-flame[data-token="t1"]')).toBeVisible();
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ appState: { selectedElementIds: { t1: true } } });
  });
  const dim = page.locator('[data-testid="board-token-reach"] circle[data-ring="dim"]');
  await expect.poll(async () => Number(await dim.getAttribute("r"))).toBeGreaterThan(10);
  await furnish(app, { seat: "player", board: withTorch() });
  await expect(page.locator(".board-token-flame")).toHaveCount(0);
});

// The play test of 2026-12-22: at 24 % the flame's 16 px stood over the whole
// token, and a goblin with a torch could not be dragged.
test("on a token drawn small the flame is a sign: the press and the drag are the token's", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  const flame = page.locator('.board-token-flame[data-token="t1"]');
  const zoomTo = (z) =>
    page.evaluate((value) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value }, scrollX: s.width / 2 / value - 700, scrollY: s.height / 2 / value - 500 } });
    }, z);
  await zoomTo(0.3);
  await expect(flame).toHaveClass(/is-sign/);
  expect((await flame.boundingBox()).width).toBeLessThanOrEqual(8);
  const token = await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const e = a.getSceneElements().find((x) => x.id === "t1");
    const at = (x, y) => [(x + s.scrollX) * s.zoom.value + s.offsetLeft, (y + s.scrollY) * s.zoom.value + s.offsetTop];
    return { corner: at(e.x + e.width * 0.65, e.y + e.height * 0.25), to: at(e.x + e.width * 0.65 - 140, e.y + e.height * 0.25 - 140) };
  });
  await page.mouse.move(...token.corner);
  await page.mouse.down();
  await page.mouse.move(...token.to, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1").x)).toBe(140);
  expect(await lightInFile(app)).toEqual({ bright: 2, dim: 4 });
  // Large again, it is a button.
  await zoomTo(1);
  await expect(flame).not.toHaveClass(/is-sign/);
  await flame.click();
  await expect(flame).toHaveAttribute("aria-pressed", "false");
});

// 2026-12-22: the menu of a right click opened under the tokens' flames,
// which stood on its words and took its clicks.
test("a menu opened over a flame is over it: its item takes the click", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  const flame = page.locator('.board-token-flame[data-token="t1"]');
  await expect(flame).toBeVisible();
  const f = await flame.boundingBox();
  // On the empty floor just up and left of the flame: the menu covers it.
  await page.mouse.click(f.x - 40, f.y - 60, { button: "right" });
  const menu = page.getByTestId("board-empty-menu");
  await expect(menu).toBeVisible();
  const m = await menu.boundingBox();
  const at = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  expect(at.x > m.x && at.x < m.x + m.width && at.y > m.y && at.y < m.y + m.height, "the menu lies over the flame").toBe(true);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".board-empty-menu") !== null, at)).toBe(true);
});

// The real-Mac review of 2026-11-24: the flame stayed where its token had
// been and caught up only once the move stopped. On the board a drag in
// Tokens mode holds the token where it stands (a ghost travels, the drop is
// the move); the arrows move it a cell a press. The flame is placed from the
// cards as they are now, in the frame the token is drawn in, never from the
// board's elements read again 300 ms after the last change (view.tsx).

/** Once the token stands at `at` on the board (it may take frames to
 *  land), whether its flame's middle lies inside the token's box within a
 *  few frames more (never the 300 ms the old flame waited for the moves to
 *  rest): a cell away, beside or under its old place, it does not. */
const flameOnTokenAt = (page, at) =>
  page.evaluate(
    ([x, y]) =>
      new Promise((done) => {
        let landing = 120;
        let after = 10;
        const look = () => {
          const a = window.__VERSO_TEST__.board;
          const e = a.getSceneElements().find((el) => el.id === "t1");
          if (!e || e.x !== x || e.y !== y) {
            if (--landing === 0) done("never landed");
            else requestAnimationFrame(look);
            return;
          }
          const s = a.getAppState();
          const z = s.zoom.value;
          const left = (e.x + s.scrollX) * z + s.offsetLeft;
          const top = (e.y + s.scrollY) * z + s.offsetTop;
          const f = document.querySelector('.board-token-flame[data-token="t1"]')?.getBoundingClientRect();
          const mx = f ? f.x + f.width / 2 : NaN;
          const my = f ? f.y + f.height / 2 : NaN;
          const on = mx > left && mx < left + e.width * z && my > top && my < top + e.height * z;
          if (on) done(true);
          else if (--after === 0) done(false);
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    at,
  );

test("the flame travels with its token: held while a drag's ghost goes, at the drop, and at every step of the arrows", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  await expect(page.locator('.board-token-flame[data-token="t1"]')).toBeVisible();
  await expect.poll(() => flameOnTokenAt(page, [280, 280])).toBe(true);

  // A drag, not yet let go: the token held where it stands, its flame on it.
  const from = await app.centerOf("t1");
  const to = await app.toPage(175, 175);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await expect(page.getByTestId("board-tokens-ruler")).toBeVisible();
  expect(await flameOnTokenAt(page, [280, 280])).toBe(true);
  // Let go, inside the room: the token moves, and its flame with it.
  await page.mouse.up();
  expect(await flameOnTokenAt(page, [140, 140])).toBe(true);

  // A walk with the arrows, a cell a press round a square: the flame on
  // the token at each step.
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await page.getByTestId("board-tokens-mode").focus();
  for (const [key, x, y] of [["ArrowRight", 210, 140], ["ArrowDown", 210, 210], ["ArrowLeft", 140, 210], ["ArrowUp", 140, 140]]) {
    await page.keyboard.press(key);
    expect(await flameOnTokenAt(page, [x, y]), key).toBe(true);
  }
});
