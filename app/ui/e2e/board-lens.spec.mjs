// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *See as player* on a board (ADR 0110 item 13; the play test of 2026-12-22:
// the game master who checked what a player sees was told she sees nothing).
// The page's board is hers, live, and only for looking: the camera lands on
// her token, no line says she has none, no tip teaches how to move, and an
// act is answered with why nothing happens. What the server serves it is
// `crates/verso-server/src/tests_lens_play.rs`. And the window that opens it
// says so, not that the browser blocked it.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, layout, shoot } from "./board-rail-kit.mjs";

const T1 = { x: 280, y: 280, width: 70, height: 70 };
const onScreen = async (app, b) => {
  const v = await app.view();
  return { x: (b.x + v.scrollX) * v.zoom, y: (b.y + v.scrollY) * v.zoom, width: b.width * v.zoom, height: b.height * v.zoom, vw: v.width, vh: v.height };
};
const place = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.id === "t1").map((e) => [e.x, e.y])[0]);

test("@layout her board as she sees it: on her token, no line that she has none, no tip, nothing moves", async ({ app, page }, info) => {
  await page.addInitScript(() => localStorage.removeItem("verso.board.rail.help"));
  await furnish(app, { seat: "player", board: boardOf({ two: true }), live: true, lens: "acc-ana" });
  await expect.poll(async () => {
    const s = await onScreen(app, T1);
    return s.x >= 0 && s.y >= 0 && s.x + s.width <= s.vw && s.y + s.height <= s.vh && s.width >= 35 && s.width <= 97;
  }).toBe(true);
  await page.waitForTimeout(400);
  await expect(page.getByTestId("board-rail-alone")).toHaveCount(0);
  await expect(page.getByTestId("board-rail-help")).toHaveCount(0);
  await expect(page.getByTestId("board-rail-mine")).toBeVisible();
  await shoot(page, info, "lens-board");
  // A drag of her token: it stays, and the line says why.
  const before = await place(page);
  const s = await onScreen(app, T1);
  const box = await page.locator(".board-canvas .excalidraw").boundingBox();
  const from = { x: box.x + s.x + s.width / 2, y: box.y + s.y + s.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("board-move-said")).toHaveText("Esta janela é só para olhar: nada aqui se move nem se escreve.");
  expect(await place(page)).toEqual(before);
  // No one in the room, and nothing sent: not even its pointer.
  for (const cmd of ["collab_awareness", "collab_update", "collab_canvas", "collab_save", "table_here"]) expect(await app.calls(cmd), cmd).toEqual([]);
});

test("her window that opens is said opened; one the browser kept shut is said blocked", async ({ app, page }) => {
  await app.open("?vault=empty&table=owner&page=web");
  await app.writeOutside("Mundo/Abertura.md", "# Abertura\n");
  await app.folderChanged(["Mundo/Abertura.md"], true);
  await page.evaluate(() => {
    window.__harness.campaign.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    window.__harness.emit("campaign-changed", { paths: [] });
    // What `window.open` answers, by the standard: null when `noopener` is
    // asked for, and when the browser keeps the window shut.
    window.__opened = [];
    window.__blocks = false;
    window.open = (url, _name, features = "") => {
      const w = { opener: window };
      window.__opened.push(w);
      return window.__blocks || /noopener|noreferrer/.test(features) ? null : w;
    };
  });
  await page.locator('#notes summary[data-folder="Mundo"] button.folder-page').click();
  const dash = page.getByRole("region", { name: "Painel da mesa" });
  const see = async () => {
    await dash.getByRole("button", { name: "Ver como jogador" }).click();
    await page.getByRole("menuitem", { name: "Bia" }).click();
  };
  await see();
  await expect(page.locator("#status")).toHaveText("A mesa como Bia vê abriu em outra janela.");
  expect(await page.evaluate(() => window.__opened[0].opener), "no way back to this page").toBeNull();
  await page.evaluate(() => (window.__blocks = true));
  await see();
  await expect(page.locator("#status")).toHaveText("O navegador não abriu a janela: permita janelas deste endereço.");
});

test("two boards open in tabs: the players' menu opens under the button of the board in front", async ({ app, page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "a phone has no player window");
  await furnish(app, { live: true });
  await app.writeOutside("Mundo/Torre.canvas", layout(boardOf()));
  await app.folderChanged(["Mundo/Torre.canvas"], true);
  // Kept, so that the next one takes a tab of its own.
  await page.getByRole("tab", { name: /Cena\.canvas/ }).dblclick();
  await app.quickOpen("Torre");
  await app.boardReady();
  await app.settledView();
  const button = page.locator('[data-testid="board-scene-bar-window"]:visible');
  await expect(button).toHaveCount(1);
  // The tab behind keeps its own button in the page, of no size.
  await expect(page.getByTestId("board-scene-bar-window")).toHaveCount(2);
  await page.evaluate(() => window.addEventListener("verso:play-window", (e) => (window.__asked = e.detail)));
  await button.click();
  const asked = await page.evaluate(() => window.__asked);
  const b = await button.boundingBox();
  expect(asked.board).toBe("Mundo/Torre.canvas");
  expect(Math.abs(asked.at.x - b.x)).toBeLessThan(2);
  expect(Math.abs(asked.at.y - (b.y + b.height))).toBeLessThan(2);
});
