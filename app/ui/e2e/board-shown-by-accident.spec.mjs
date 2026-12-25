// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What used to show the players things by accident (the play test of
// 2026-12-22): vision unticked and a scene unmade ask first, and offer to
// cover or to hide; a whole scene is hidden from its own chip's menu, and
// says so there, in the list and on its frame; and in Desenho the fog's
// invisible items take no press.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const file = async (app) => JSON.parse(await app.file(PATH));
const nodeOf = async (app, id) => (await file(app)).nodes.find((n) => n.id === id);
const fogOf = async (app) => ((await file(app)).verso?.drawing ?? []).filter((e) => e.customData?.verso?.fog && !e.isDeleted);

/** The board with vision on in Cripta. */
const seeing = () => {
  const b = boardOf({ two: true });
  b.nodes[0].verso.scene.vision = { scope: "party" };
  return b;
};
async function settings(page) {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  // The dialog, or first the grid's own panel, whose "more" opens it:
  // whichever comes, waited for (asked once, a slow Safari had neither yet).
  const [more, dialog] = [page.getByTestId("board-grid-more"), page.getByTestId("board-scene-dialog")];
  await expect(more.or(dialog).first()).toBeVisible();
  if (!(await dialog.isVisible())) await more.click();
  await expect(dialog).toBeVisible();
}

test("vision unticked at a table asks first: nothing changes on Cancel, and Cobrir tudo covers before it goes off", async ({ app, page }, info) => {
  await furnish(app, { board: seeing() });
  await settings(page);
  await page.getByTestId("board-scene-vision-on").uncheck();
  await page.getByTestId("board-scene-apply").click();
  const ask = page.getByTestId("board-scene-vision-off-ask");
  await expect(ask).toContainText(/os jogadores veem a cena inteira/);
  await shoot(page, info, "E-vision-off");
  await page.getByTestId("board-scene-vision-off-no").click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId("board-scene-dialog")).toBeVisible();
  expect((await nodeOf(app, "cena")).verso.scene.vision).toEqual({ scope: "party" });
  await page.getByTestId("board-scene-apply").click();
  await page.getByTestId("board-scene-vision-off-cover").click();
  await expect.poll(async () => (await nodeOf(app, "cena")).verso.scene.vision, { timeout: 8000 }).toBeUndefined();
  expect((await fogOf(app)).length).toBe(1);
});

test("Deixar de ser cena says what goes and what the players would see, and hides it all when told", async ({ app, page }, info) => {
  await furnish(app, { board: seeing() });
  await settings(page);
  await page.getByTestId("board-scene-unmake").click();
  const ask = page.getByTestId("board-scene-unmake-ask");
  await expect(ask).toContainText(/Os jogadores passam a ver tudo/);
  await expect(ask).toContainText(/somem com a grade/);
  await shoot(page, info, "E-unmake");
  await page.getByTestId("board-scene-unmake-no").click();
  expect((await nodeOf(app, "cena")).verso.scene).toBeTruthy();
  await page.getByTestId("board-scene-unmake").click();
  await page.getByTestId("board-scene-unmake-hide").click();
  await expect.poll(async () => (await nodeOf(app, "cena")).verso, { timeout: 8000 }).toEqual({ secret: true });
});

test("a whole scene is hidden from its chip's menu, marked there, in the list and on its frame, and shown again", async ({ app, page }, info) => {
  await furnish(app, { board: boardOf({ two: true }) });
  const chip = page.getByTestId("board-scene-bar-scene");
  const act = page.getByTestId("board-scene-bar-scene-hide");
  await chip.click();
  await expect(act).toContainText("Esconder esta cena dos jogadores");
  await act.click();
  await expect.poll(async () => (await nodeOf(app, "cena")).verso.secret, { timeout: 8000 }).toBe(true);
  await expect(page.locator('.board-hidden-mark[data-id="cena"]')).toContainText("a cena Cripta");
  // The sign stands inside the scene's corner: over it, it covered the
  // name's first letters ("[·]tacumba", the play test of 2026-12-22).
  expect(await page.locator('.board-hidden-mark[data-id="cena"]').evaluate((m) => m.querySelector("svg").getBoundingClientRect().top - m.getBoundingClientRect().top)).toBeGreaterThan(0);
  await expect(chip).toHaveAccessibleName(/Cripta, escondida dos jogadores/);
  await chip.click();
  await expect(page.getByTestId("board-scene-bar-scene-cena")).toContainText("escondida dos jogadores");
  await expect(page.getByTestId("board-scene-bar-scene-torre")).not.toContainText("escondida");
  await shoot(page, info, "E-hidden-scene");
  await expect(act).toContainText("Mostrar esta cena aos jogadores");
  await act.click();
  await expect.poll(async () => (await nodeOf(app, "cena")).verso.secret, { timeout: 8000 }).toBeUndefined();
  await expect(page.locator('.board-hidden-mark[data-id="cena"]')).toHaveCount(0);
});

test("in Desenho a press on the scene's border under a fog that covers it all picks the scene, with no padlock", async ({ app, page }) => {
  // The scene taller than its map: its border stands alone at the foot.
  const board = seeing();
  board.nodes[0].height = 1300;
  await furnish(app, { board });
  await settings(page);
  await page.getByTestId("board-scene-vision-on").uncheck();
  await page.getByTestId("board-scene-apply").click();
  await page.getByTestId("board-scene-vision-off-cover").click();
  await expect.poll(async () => (await fogOf(app)).length, { timeout: 8000 }).toBe(1);
  await page.getByTestId("board-rail-draw").click();
  const state = () => page.evaluate(() => { const s = window.__VERSO_TEST__.board.getAppState(); return { picked: Object.keys(s.selectedElementIds).filter((k) => s.selectedElementIds[k]), lock: s.activeLockedId }; });
  // The left border, away from the corners and from any token.
  const at = await app.toPage(0, 1150);
  await page.mouse.click(at.x, at.y);
  await expect.poll(state).toEqual({ picked: ["cena"], lock: null });
  // The fog did not move with the press.
  const [fog] = await fogOf(app);
  expect(fog.x).toBe(0);
});

// The maintainer, 2026-12-23: deleting a scene with fog asks first, as
// Deixar de ser cena does — whatever deletes it.
test("a scene with fog or vision asks before it is deleted: on Cancel all stays, and no player hears of it", async ({ app, page }, info) => {
  await furnish(app, { board: seeing() });
  const pick = async () => {
    await page.locator(".board-canvas .excalidraw").focus();
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
  };
  await page.getByTestId("board-rail-draw").click();
  const before = await file(app);
  const saves = async () => (await app.calls("write_text")).length + (await app.calls("collab_update")).length;
  await pick();
  const had = await saves();
  await page.keyboard.press("Delete");
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Apagar a cena “Cripta”?");
  await expect(ask).toContainText("Os jogadores passam a ver tudo");
  await expect(ask).toContainText("O que está dentro fica no board.");
  await shoot(page, info, "E-scene-delete");
  await page.waitForTimeout(1500);
  expect(await saves()).toBe(had);
  await ask.getByRole("button", { name: "Cancelar" }).click();
  await expect(ask).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect((await nodeOf(app, "cena")).verso).toEqual(before.nodes.find((n) => n.id === "cena").verso);
  expect((await file(app)).nodes.map((n) => n.id).sort()).toEqual(before.nodes.map((n) => n.id).sort());
  await pick();
  await page.keyboard.press("Delete");
  await ask.getByRole("button", { name: "Apagar a cena" }).click();
  await expect.poll(() => nodeOf(app, "cena"), { timeout: 8000 }).toBeUndefined();
  await expect(page.getByTestId("board-token-gone")).toContainText("Cripta");
  await page.getByTestId("board-token-gone-undo").click();
  await expect.poll(async () => (await nodeOf(app, "cena"))?.verso.scene.vision, { timeout: 8000 }).toEqual({ scope: "party" });
});

test("a scene with neither fog nor vision goes without a question", async ({ app, page }) => {
  await furnish(app, { board: boardOf({ two: true }) });
  await page.getByTestId("board-rail-draw").click();
  await page.locator(".board-canvas .excalidraw").focus();
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
  await page.keyboard.press("Delete");
  await expect.poll(() => nodeOf(app, "cena"), { timeout: 8000 }).toBeUndefined();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});
