// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An access that changed somewhere in the folder (ADR 0113) reaches every
// window; each open file is read again only when what the person may do with
// it changed (`src/screen/accessFollow.ts`). Every one was, so a note the
// game master revealed took everyone's board off the screen, with the token
// picked, what could be undone and the seat in its room (the play test of
// 2026-12-22).

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const PISTA = "Mundo/Pista.md";
const HEROINA = "Mundo/Heroina.md";

/** The access of `path`, as another window's change of it arrives. */
const give = (page, path, whole, rows = []) =>
  page.evaluate(
    ([p, w, r]) => {
      window.__harness.campaign.sets.set(p, { whole: w, rows: new Map(r) });
      window.__harness.emit("campaign-changed", { paths: [] });
      window.__harness.emit("access-changed", { paths: [] });
    },
    [path, whole, rows],
  );

/** The board as it is now, to be told from one mounted anew, a token picked on it. */
const hold = (page) =>
  page.evaluate(() => {
    const t = window.__VERSO_TEST__;
    window.__was = { board: t.board, room: t.boardRoom, canvas: document.querySelector("canvas.interactive") };
    t.board.updateScene({ appState: { selectedElementIds: { t1: true } } });
  });
const same = (page) =>
  page.evaluate(() => {
    const t = window.__VERSO_TEST__;
    const was = window.__was;
    return { board: t.board === was.board, room: t.boardRoom === was.room, canvas: document.querySelector("canvas.interactive") === was.canvas, picked: Object.keys(t.board.getAppState().selectedElementIds) };
  });
const KEPT = { board: true, room: true, canvas: true, picked: ["t1"] };

test("the game master reveals a note: the board he runs stays as it is", async ({ app, page }) => {
  await furnish(app, { board: boardOf(), live: true });
  await hold(page);
  await give(page, PISTA, "see");
  await page.waitForTimeout(1200);
  expect(await same(page)).toEqual(KEPT);
  await give(page, PISTA, "none");
  await page.waitForTimeout(1200);
  expect(await same(page)).toEqual(KEPT);
});

test("a player's board stays while a note on it is revealed and hidden, and its card follows", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf(), live: true, reader: true });
  await give(page, PISTA, "none");
  const card = page.locator(".board-card").filter({ hasText: "Uma pegada no barro." });
  await expect(card).toHaveCount(0);
  await hold(page);
  await give(page, PISTA, "see");
  await expect(card).toHaveCount(1);
  expect(await same(page)).toEqual(KEPT);
  // Hidden again: nothing of it stays on the board she has open.
  await give(page, PISTA, "none");
  await expect(card).toHaveCount(0);
  expect(await same(page)).toEqual(KEPT);
});

test("a right given on the open note makes it hers to write, and taken, hers to read again", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf(), mine: false, rail: false });
  await give(page, HEROINA, "see");
  await app.quickOpen("Heroina");
  const text = page.locator(".cm-content").last();
  await expect(text).toHaveAttribute("aria-readonly", "true");
  await give(page, HEROINA, "see", [["acc-ana", "edit"]]);
  await expect(text).not.toHaveAttribute("aria-readonly", "true");
  await give(page, HEROINA, "see");
  await expect(text).toHaveAttribute("aria-readonly", "true");
});

test("a player is not told the name of a part her version of the note has not", async ({ app, page }) => {
  // A heading in a secret block: her note comes without it, whole.
  const board = boardOf();
  board.nodes.find((n) => n.id === "pista").subpath = "#A traidora";
  await furnish(app, { board, seat: "player" });
  await give(page, PISTA, "see");
  const card = page.locator(".board-card").filter({ hasText: "Uma pegada no barro." });
  await expect(card.locator(".board-card-title")).toHaveText("Pista");
  await expect(page.locator("body")).not.toContainText("traidora");
  // The canvas takes the pointer: the card's title is hovered where it lies.
  const title = await card.locator(".board-card-title").boundingBox();
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
  await page.waitForTimeout(900);
  await expect(page.locator("body")).not.toContainText("traidora");
});

test("a player's page of a folder follows what is given in it, and lets go when nothing of it is left", async ({ app, page }, info) => {
  await furnish(app, { seat: "player", board: boardOf(), rail: false });
  for (const n of ["Carta", "Mapa rasgado"]) await app.writeOutside(`Mundo/Entregas/${n}.md`, `# ${n}\n`);
  await app.folderChanged(["Mundo/Entregas/Carta.md", "Mundo/Entregas/Mapa rasgado.md"], true);
  await give(page, "Mundo/Entregas/Mapa rasgado.md", "none");
  await give(page, "Mundo/Entregas/Carta.md", "see");
  if (/phone/.test(info.project.name)) await page.getByRole("button", { name: "Arquivos" }).first().click();
  const summary = page.locator('#notes summary[data-folder="Mundo/Entregas"]');
  if (!(await summary.isVisible())) await page.locator('#notes summary[data-folder="Mundo"]').click();
  await summary.locator("button.folder-page").click();
  const leaf = page.locator(".leaf:not([hidden])").filter({ has: page.locator(".folder-meta") });
  await expect(leaf.locator(".folder-meta")).toHaveText(/^1 nota · /);
  // Another note of it given: the page counts it and lists it, as the tree does.
  await give(page, "Mundo/Entregas/Mapa rasgado.md", "see");
  await expect(leaf.locator(".folder-meta")).toHaveText(/^2 notas · /);
  await expect(leaf.locator(".folder-base-container")).toContainText("Mapa rasgado");
  // All taken back: the folder is none of hers, and its name goes from the tab.
  for (const n of ["Carta", "Mapa rasgado"]) await give(page, `Mundo/Entregas/${n}.md`, "none");
  await expect(page.locator(".leaf.unshared:not([hidden])")).toContainText("Esta pasta não é mais compartilhada com você");
  await expect(page.locator(".tab-list .tab", { hasText: "Entregas" })).toHaveCount(0);
  // Nor does a later change of the lists bring anything into it.
  await app.folderChanged(["Mundo/Heroina.md"], true);
  await page.waitForTimeout(500);
  await expect(page.locator(".leaf.unshared:not([hidden])")).toHaveCount(1);
});
