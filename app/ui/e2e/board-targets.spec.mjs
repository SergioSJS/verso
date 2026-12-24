// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Targets (ADR 0124's T, built 2026-11-21), in the browser harness:
//
// - in Tokens mode T with the pointer over a token toggles this person's
//   target on it: a mark in the token's top edge, named for a screen
//   reader, and a dashed ring round it; Shift + T adds a second; T over the
//   empty map, or Esc, lets go of them all; outside Tokens mode T still
//   chooses Tokens;
// - the token's HUD (the right button) has *Marcar como alvo*, pressed when
//   it is one;
// - at a table the targets are a presence (`targets`), never written to the
//   file; another person's are drawn in their colour, named;
// - solo (a folder of this computer, no table) the same, kept in the window;
// - the keyboard's way: with the pointer off the board, T targets the token
//   selected.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, pressed, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const TWO = () => {
  const b = boardOf();
  b.nodes.push({ id: "t3", type: "file", file: "Mundo/Heroina.md", x: 560, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } });
  return b;
};
const marks = (page, id) => page.locator(`.board-token-target[data-target-mark="${id}"]`);
/** The keys are the board's once it holds the focus: a click on its empty
 *  floor, as the rail's own spec gives them (`board-rail.spec.mjs`). */
const onBoard = async (app) => {
  const at = await app.toPage(12 * 70 + 35, 10 * 70 + 35);
  await app.page.mouse.click(at.x, at.y);
};
const sent = (page) => page.evaluate(() => window.__VERSO_TEST__.boardRoom?.awareness.getLocalState().targets ?? null);

test("T over a token targets it, Shift + T adds, T off the tokens and Esc let go", async ({ app, page }, info) => {
  await furnish(app, { board: TWO(), live: true });
  await onBoard(app);
  const a = await app.centerOf("t1");
  const b = await app.centerOf("t3");
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(1);
  await expect(marks(page, "t1")).toHaveAttribute("aria-label", /Seu alvo: Heroina/);
  await expect(page.locator('.board-token-targeted[data-targeted="t1"]')).toHaveCount(1);
  // The marker's initial on a mark big enough to read it (UX 8 of 2026-11-21).
  await expect(marks(page, "t1")).toHaveText(/^\S$/);
  expect((await marks(page, "t1").boundingBox()).width).toBeGreaterThanOrEqual(17);
  expect(await sent(page)).toEqual(["t1"]);
  // The mark stands on the token's top edge.
  const box = await page.locator('.board-card-slot[data-card="t1"]').boundingBox();
  const mark = await marks(page, "t1").boundingBox();
  expect(mark.y).toBeLessThan(box.y + 12);
  expect(mark.x + mark.width).toBeLessThanOrEqual(box.x + box.width + 8);
  await expect(page.getByTestId("board-rail-said")).toHaveText(/Alvo: Heroina/);
  await shoot(page, info, "targets-01-mine");
  // Plain T on another: it alone; Shift + T adds the first back.
  await page.mouse.move(b.x, b.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(0);
  await expect(marks(page, "t3")).toHaveCount(1);
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("Shift+T");
  await expect(marks(page, "t1")).toHaveCount(1);
  expect(await sent(page)).toEqual(["t3", "t1"]);
  // T on a target lets it go, the other kept.
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(0);
  await expect(marks(page, "t3")).toHaveCount(1);
  // T over the empty map: none.
  const floor = await app.toPage(12 * 70 + 35, 10 * 70 + 35);
  await page.mouse.move(floor.x, floor.y);
  await page.keyboard.press("t");
  await expect(page.locator(".board-token-target")).toHaveCount(0);
  expect(await sent(page)).toBeNull();
  // Esc, with nothing selected, lets go of them too; the mode stays.
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(1);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".board-token-target")).toHaveCount(0);
  expect(await pressed(page)).toBe("tokens");
  // Never written to the file.
  expect(await app.file(PATH)).not.toContain("targets");
  // With a token selected and the pointer over no token, T targets the
  // selection; Esc from the page in front (the focus off the board) lets
  // go too (Fable 2026-11-21 board-ui M2).
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { t3: true } } }));
  await page.mouse.move(floor.x, floor.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t3")).toHaveCount(1);
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
  // Drawn so first: an Esc before that lets go of the selection, not of the target.
  await page.waitForFunction(() => !Object.values(window.__VERSO_TEST__.board.getAppState().selectedElementIds).some(Boolean));
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Escape");
  await expect(page.locator(".board-token-target")).toHaveCount(0);
});

test("outside Tokens mode T still chooses Tokens", async ({ app, page }) => {
  await furnish(app);
  await onBoard(app);
  await page.keyboard.press("m");
  expect(await pressed(page)).toBe("measure");
  const a = await app.centerOf("t1");
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("t");
  expect(await pressed(page)).toBe("tokens");
  await expect(page.locator(".board-token-target")).toHaveCount(0);
});

test("the token's buttons have Marcar como alvo, pressed when it is one", async ({ app, page }) => {
  await furnish(app, { live: true });
  const a = await app.centerOf("t1");
  await page.mouse.click(a.x, a.y, { button: "right" });
  const btn = page.getByTestId("board-token-panel-target");
  await expect(btn).toHaveAttribute("aria-label", "Marcar como alvo");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(btn).toHaveAttribute("aria-label", "Desmarcar alvo");
  await expect(marks(page, "t1")).toHaveCount(1);
  await btn.click();
  await expect(marks(page, "t1")).toHaveCount(0);
});

test("another person's target is drawn in their colour and named", async ({ app, page }) => {
  await furnish(app, { live: true });
  await page.evaluate((p) => window.__harness.rooms.tell(p, "Bia", { targets: ["t1", "nao-existe"] }), PATH);
  const m = page.locator('.board-token-target[data-target-who="Bia"]');
  await expect(m).toHaveCount(1);
  // Named as the game master names the token: its note's name.
  await expect(m).toHaveAttribute("aria-label", "Alvo de Bia: Heroina");
  // Her mark a disc in her colour, ringed in white (UX 8 of 2026-11-21).
  expect(await m.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(21, 101, 192)");
  // Her initial and ring in white on her colour, in either theme: the
  // accent's ink is dark in the dark theme, and her disc is not the accent
  // (I3 of 2026-11-22).
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await m.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).borderTopColor]), scheme).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
  }
  await page.emulateMedia({ colorScheme: "light" });
  // Mine beside hers.
  await onBoard(app);
  const a = await app.centerOf("t1");
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(2);
  // She lets go: hers goes.
  await page.evaluate((p) => window.__harness.rooms.tell(p, "Bia", { targets: null }), PATH);
  await expect(m).toHaveCount(0);
  await expect(marks(page, "t1")).toHaveCount(1);
});

test("solo, with no table, targets are kept in the window", async ({ app, page }) => {
  await furnish(app, { solo: true });
  await onBoard(app);
  const a = await app.centerOf("t1");
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(1);
});

test("the keyboard's way: with the pointer off the board, T targets the token selected", async ({ app, page }) => {
  await furnish(app);
  const a = await app.centerOf("t1");
  await page.mouse.click(a.x, a.y);
  // The pointer leaves the board; the focus stays on it.
  await page.mouse.move(2, 2);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("t");
  await expect(marks(page, "t1")).toHaveCount(1);
});
