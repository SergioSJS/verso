// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A door's menu in Tokens mode, for who runs the scene (the play test of
// 2026-12-22): a right click on a door opened the empty board's menu, and a
// door could be locked in the wall editor alone, in the middle of a fight.
// A right click, a finger held on it, or the menu key on its button offers
// open, shut, lock and unlock, and showing a secret door to the players.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const doors = () => {
  const b = boardOf({ token: false });
  b.nodes.find((n) => n.id === "cena").verso.scene.walls = {
    version: 1,
    segments: [
      { id: "d1", line: [420, 350, 420, 490], door: {} },
      { id: "d2", line: [630, 350, 630, 490], door: { secret: true } },
    ],
  };
  return b;
};
const door = (page, id) => page.getByTestId("board-doors").locator(`[data-door="${id}"]`);
const middle = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const lines = (page) => page.getByTestId("board-empty-menu").getByRole("menuitem").allTextContents();
const act = (page, id) => page.getByTestId(`board-empty-menu-door-${id}`).click();

test("a right click on a door: locked, unlocked, opened and shut; a secret one shown", async ({ app, page }, info) => {
  test.skip(!/chromium|webkit/.test(info.project.name) || /phone|tablet/.test(info.project.name), "a mouse's");
  await furnish(app, { seat: "owner", board: doors() });
  const d1 = door(page, "d1");
  await expect(d1).toHaveAttribute("data-state", "shut");
  const at = await middle(d1);
  const menu = async () => {
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(page.getByRole("menu", { name: "Porta" })).toBeVisible();
    return lines(page);
  };
  expect(await menu()).toEqual(["Abrir a porta", "Trancar"]);
  await act(page, "lock");
  await expect(d1).toHaveAttribute("data-state", "locked");
  expect(await menu()).toEqual(["Abrir a porta", "Destrancar"]);
  await act(page, "unlock");
  await expect(d1).toHaveAttribute("data-state", "shut");
  await menu();
  await act(page, "open");
  await expect(d1).toHaveAttribute("data-state", "open");
  // An open door is shut and locked in one act.
  expect(await menu()).toEqual(["Fechar a porta", "Fechar e trancar"]);
  await act(page, "lock");
  await expect(d1).toHaveAttribute("data-state", "locked");
  // The secret one: shown to the players without opening it.
  const d2 = door(page, "d2");
  await expect(d2).toHaveAttribute("data-state", "secret");
  const s = await middle(d2);
  await page.mouse.click(s.x, s.y, { button: "right" });
  expect(await lines(page)).toEqual(["Abrir a porta", "Trancar", "Revelar aos jogadores"]);
  await act(page, "reveal");
  await expect(d2).toHaveAttribute("data-state", "shut");
  // Off a door the board's own menu, as before.
  await page.mouse.click(at.x + 90, at.y, { button: "right" });
  await expect(page.getByTestId("board-empty-menu-ping")).toBeVisible();
});

test("the menu key on a door's button opens the same menu, focus in it", async ({ app, page }, info) => {
  test.skip(!/chromium/.test(info.project.name), "one engine");
  await furnish(app, { seat: "owner", board: doors() });
  await door(page, "d1").focus();
  // What the menu key and ⇧F10 raise on the button focused.
  await door(page, "d1").dispatchEvent("contextmenu");
  await expect(page.getByRole("menuitem", { name: "Abrir a porta" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(door(page, "d1")).toHaveAttribute("data-state", "locked");
});

test("a finger held on a door opens its menu @layout", async ({ app, page }, info) => {
  test.skip(!/phone/.test(info.project.name), "a phone's");
  await furnish(app, { seat: "owner", board: doors() });
  const d1 = door(page, "d1");
  await expect(d1).toBeVisible();
  const at = await middle(d1);
  const layer = page.getByTestId("board-tokens-mode");
  const press = { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX: at.x, clientY: at.y, bubbles: true };
  await layer.evaluate((el) => (el.setPointerCapture = () => undefined));
  await layer.dispatchEvent("pointerdown", press);
  await expect(page.getByRole("menu", { name: "Porta" })).toBeVisible({ timeout: 5000 });
  await layer.dispatchEvent("pointerup", { ...press, buttons: 0 });
  await act(page, "lock");
  await expect(d1).toHaveAttribute("data-state", "locked");
});

test("a wall another window draws while the menu stands open is kept, and a line does what it says", async ({ app, page }, info) => {
  test.skip(!/chromium/.test(info.project.name) || Boolean(info.project.use.hasTouch), "a mouse's");
  await furnish(app, { seat: "owner", board: doors() });
  const d1 = door(page, "d1");
  await expect(d1).toHaveAttribute("data-state", "shut");
  const at = await middle(d1);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.getByRole("menu", { name: "Porta" })).toBeVisible();
  const walls = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "cena").customData.canvas.verso.scene.walls.segments.map((s) => s.id));
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        if (e.id !== "cena") return e;
        const customData = structuredClone(e.customData);
        customData.canvas.verso.scene.walls.segments.push({ id: "w9", line: [300, 300, 400, 300] });
        return { ...e, customData, version: e.version + 1, versionNonce: 7 };
      }),
    });
  });
  await expect.poll(walls).toEqual(["d1", "d2", "w9"]);
  await act(page, "lock");
  await expect(d1).toHaveAttribute("data-state", "locked");
  expect(await walls()).toEqual(["d1", "d2", "w9"]);
});
