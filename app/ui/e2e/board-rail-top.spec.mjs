// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The top bar on the mode rail (ADR 0124 step R3, items 5 and 10):
//
// - in order: the scene chip, the game master's where line, the toggles
//   (Modo névoa, the walls shown, Pausar), the session (Desfazer · Trazer
//   todos aqui · Janela do jogador · ⋯);
// - the chip names the scene nearest the view's middle, also with one
//   scene; its menu lists the scenes (choosing one glides the board there)
//   and, for who runs the table, Trazer todos para cá, Pausar esta cena,
//   Grade… (the grid aligner), Destravar mapa / Travar mapa (the scene's
//   map lock, 2026-11-20) and Ajustes da cena…; Grade… is no longer in ⋯;
// - a player's bar is the chip (the scenes only), Desfazer and ⋯;
// - the where line on the rail is of the scene looked at;
// - the outline's scenes glide the board instead of opening Jogar;
// - at a desktop's and a phone's size the bar is one row and its menus lie
//   whole inside the window.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, inside, overlap, railBoxes, shoot } from "./board-rail-kit.mjs";

const PEOPLE = [
  { by_id: "acc-bia", name: "Bia", board: "Mundo/Cena.canvas", scene: "cena" },
  { by_id: "acc-caio", name: "Caio", board: null, scene: null },
];
const chip = (page) => page.getByTestId("board-scene-bar-scene");
const chipMenu = (page) => page.getByTestId("board-scene-bar-scene-menu");
// The chip's menu holds two choices, each after its own separator: the
// scenes, and the light's levels (ADR 0124, UX 5 of 2026-11-21).
const lightLevels = (page) => chipMenu(page).locator('[role="menuitemradio"][data-testid^="board-scene-bar-light-"]');
const sceneChoices = (page) => chipMenu(page).locator('[role="menuitemradio"]:not([data-testid^="board-scene-bar-light-"])');
const middle = async (app) => {
  const v = await app.view();
  return { x: v.width / (2 * v.zoom) - v.scrollX, y: v.height / (2 * v.zoom) - v.scrollY };
};
const entries = (page, testId) => page.getByTestId(testId).locator(".tbar-btn").evaluateAll((bs) => bs.map((b) => b.dataset.testid));

test("the game master's bar: the chip, the switches, the session; the chip's menu goes, brings, pauses and opens the scene's settings", async ({ app, page }, info) => {
  await furnish(app, { board: boardOf({ two: true }) });
  const bar = page.getByTestId("board-scene-bar");
  // The order of item 5: the chip first, then the switches, then the session, then ⋯.
  const got = await entries(page, "board-scene-bar");
  expect(got[0]).toBe("board-scene-bar-scene");
  const at = (id) => got.indexOf(id);
  // (Trazer todos aqui needs a room: the server's suite has it, e2e-server/board-rail.spec.mjs.)
  for (const id of ["board-scene-bar-walls", "board-scene-bar-pause", "board-play-undo", "board-scene-bar-window", "board-scene-bar-more"]) expect(at(id), id).toBeGreaterThan(0);
  expect(at("board-scene-bar-walls")).toBeLessThan(at("board-scene-bar-pause"));
  expect(at("board-scene-bar-pause")).toBeLessThan(at("board-play-undo"));
  expect(at("board-play-undo")).toBeLessThan(at("board-scene-bar-window"));
  expect(at("board-scene-bar-window")).toBeLessThan(at("board-scene-bar-more"));
  // No tools and no Chamar todos on the rail's bar (Trazer todos aqui is the one call).
  for (const id of ["board-scene-bar-ruler", "board-scene-bar-walls-edit", "board-scene-bar-fog", "board-scene-bar-call-all"]) await expect(bar.getByTestId(id)).toHaveCount(0);
  // Grade… left ⋯ for the chip's menu.
  await page.getByTestId("board-scene-bar-more").click();
  await expect(page.getByTestId("board-scene-bar-more-menu").getByTestId("board-scene-bar-settings")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The chip names the scene in view.
  await expect(chip(page)).toHaveAccessibleName("Cena: Cripta");
  await chip(page).click();
  const menu = chipMenu(page);
  await expect(menu.getByRole("menuitemradio", { name: "Cripta" })).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("menuitemradio", { name: "Torre" })).toHaveAttribute("aria-checked", "false");
  const acts = await menu.getByRole("menuitem").evaluateAll((xs) => xs.map((x) => x.textContent.trim()));
  expect(acts).toEqual(["Pausar esta cena", "Esconder esta cena dos jogadores", "Clima ›", "Grade…", "Destravar mapa", "Renomear a cena…", "Duplicar a cena, escondida", "Ajustes da cena…"]);
  // The light's levels one choice, the scene's checked (ADR 0124, UX 5 and M1 of 2026-11-21).
  await expect(lightLevels(page)).toHaveText(["Dia", "Penumbra", "Escuro"]);
  await expect(menu.getByTestId("board-scene-bar-light-daylight")).toHaveAttribute("aria-checked", "true");
  await shoot(page, info, "top-01-chip-menu");
  // Ir: the board glides to the Torre, the chip names it.
  const before = await app.view();
  await menu.getByRole("menuitemradio", { name: "Torre" }).click();
  await app.settledView(before);
  const m = await middle(app);
  expect(m.x).toBeGreaterThan(3000);
  expect(m.x).toBeLessThan(3700);
  await expect(chip(page)).toHaveAccessibleName("Cena: Torre");
  // Pausar esta cena: the scene named, the bar's switch pressed too.
  await chip(page).click();
  await chipMenu(page).getByTestId("board-scene-bar-scene-pause").click();
  await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada, só você move: Torre");
  await expect(page.getByTestId("board-scene-bar-pause")).toHaveAttribute("aria-pressed", "true");
  await chip(page).click();
  // Paused, the menu says what a press does now (2026-12-22: it still said "Pausar").
  await expect(chipMenu(page).getByTestId("board-scene-bar-scene-pause")).toHaveText("Continuar a cena");
  await chipMenu(page).getByTestId("board-scene-bar-scene-pause").click();
  await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
  // Ajustes da cena…: the scene's dialog.
  await chip(page).click();
  await chipMenu(page).getByTestId("board-scene-bar-scene-settings").click();
  await expect(page.getByTestId("board-scene-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-scene-dialog")).toHaveCount(0);
  // Grade…: the grid aligner's strip.
  await chip(page).click();
  await chipMenu(page).getByTestId("board-scene-bar-settings").click();
  await expect(page.getByTestId("board-grid-strip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-grid-strip")).toBeHidden();
});

test("one scene: the chip still names it and holds its acts", async ({ app, page }) => {
  await furnish(app);
  await expect(chip(page)).toHaveAccessibleName("Cena: Cripta");
  await chip(page).click();
  await expect(sceneChoices(page)).toHaveCount(1);
  await expect(chipMenu(page).getByTestId("board-scene-bar-scene-settings")).toBeVisible();
});

// QA of 2026-11-20 (F13): the bar's switches in the rail's order, Modo
// névoa · paredes · Pausar (the rail-off bar it was found on went with R7).
test("the bar's switches in the rail's order", async ({ app, page }) => {
  const board = boardOf();
  board.nodes[0].verso.scene.vision = {};
  await furnish(app, { board });
  const toggles = await page.getByTestId("board-scene-bar").locator("[data-group='toggles']").evaluateAll((bs) => bs.map((b) => b.dataset.testid));
  expect(toggles).toEqual(["board-scene-bar-fog-mode", "board-scene-bar-walls", "board-scene-bar-pause"]);
});

// R7 (ADR 0124 item 13, migration): the switch the rail grew behind is
// gone, and an "off" this browser kept from it is ignored — nobody loses
// the rail (the M5b test of the switch heard from another window went with
// the switch).
test("a remembered \"off\" of the old switch is ignored: the rail is there, and no switch in ⋯", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.removeItem("verso.board.rail"));
  await furnish(app, { rail: false });
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "verso.board.rail", oldValue: "1", newValue: null })));
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await page.getByTestId("board-scene-bar-more").click();
  await expect(page.getByTestId("board-scene-bar-more-menu")).toBeVisible();
  await expect(page.getByTestId("board-rail-switch")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-play")).toHaveCount(0);
});

// The Mac review of 2026-11-20 (M5c): three scenes named alike were listed
// with nothing to tell them apart. Each is numbered in the board's reading
// order, in the chip and its menu.
test("scenes named alike are numbered in the chip's menu", async ({ app, page }) => {
  const board = boardOf({ two: true });
  const torre = board.nodes.find((n) => n.id === "torre");
  torre.label = "Cripta";
  await furnish(app, { board });
  await expect(chip(page)).toHaveAccessibleName("Cena: Cripta (1)");
  await chip(page).click();
  await expect(sceneChoices(page)).toHaveText(["Cripta (1)", "Cripta (2)"]);
});

// Her ⋯ held only the rail's switch: with the switch gone (R7) it holds
// nothing, and an empty ⋯ is not drawn (no dead button).
test("a player's bar: the chip with the scenes only and Desfazer", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  const got = await entries(page, "board-scene-bar-player");
  expect(got).toEqual(["board-scene-bar-scene", "board-play-undo"]);
  await chip(page).click();
  await expect(chipMenu(page).getByRole("menuitemradio")).toHaveCount(2);
  await expect(chipMenu(page).getByRole("menuitem")).toHaveCount(0);
});

test("the where line on the rail is of the scene looked at", async ({ app, page }) => {
  await furnish(app, { board: boardOf({ two: true }) });
  await page.evaluate((p) => window.__harness.where.told(p, "Mundo"), PEOPLE);
  await expect(page.getByTestId("board-play-where-here").or(page.getByTestId("board-play-where-chip"))).toHaveText(/Nesta cena: Bia|1 aqui · 1 fora/);
  await chip(page).click();
  const before = await app.view();
  await chipMenu(page).getByRole("menuitemradio", { name: "Torre" }).click();
  await app.settledView(before);
  await expect(page.getByTestId("board-play-where-here").or(page.getByTestId("board-play-where-chip"))).toHaveText(/Nesta cena: ninguém|0 aqui · 2 fora/);
});

test("the outline's scenes glide the board, never open Jogar", async ({ app, page }) => {
  await furnish(app, { board: boardOf({ two: true }) });
  const row = page.locator('[data-scene-row="torre"]');
  await page.getByTestId("board-tool-outline").click();
  await expect(row).toHaveText("Ir para Torre");
  const before = await app.view();
  await row.click();
  await app.settledView(before);
  expect((await middle(app)).x).toBeGreaterThan(3000);
  await expect(page.getByTestId("board-play")).toHaveCount(0);
  await expect(chip(page)).toHaveAccessibleName("Cena: Torre");
});

test("@layout the top bar at this size: one row, its chip's menu whole in the window", async ({ app, page }, info) => {
  await furnish(app, { board: boardOf({ two: true }) });
  const bar = page.getByTestId("board-scene-bar");
  expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  const b = await railBoxes(page);
  expect(overlap(b.bar, b.rail)).toBe(false);
  const vp = page.viewportSize();
  const win = { x: 0, y: 0, width: vp.width, height: vp.height };
  expect(inside(await chip(page).boundingBox(), win)).toBe(true);
  await chip(page).click();
  const menu = await chipMenu(page).boundingBox();
  expect(inside(menu, win), "the chip's menu inside the window").toBe(true);
  // Each item whole in the window and painted on top (a phone's sheet lay
  // under the rail's bottom bar: its last item could not be tapped).
  for (const it of await chipMenu(page).locator(".vtt-menu-item").all()) {
    const box = await it.boundingBox();
    expect(inside(box, win)).toBe(true);
    expect(await it.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== null && e.contains(top);
    }), `${await it.textContent()} on top`).toBe(true);
  }
  await shoot(page, info, "top-02-layout");
  // ⋯'s items too.
  await page.keyboard.press("Escape");
  await page.getByTestId("board-scene-bar-more").click();
  for (const it of await page.getByTestId("board-scene-bar-more-menu").locator(".vtt-menu-item").all()) {
    expect(inside(await it.boundingBox(), win)).toBe(true);
    expect(await it.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== null && e.contains(top);
    })).toBe(true);
  }
  await shoot(page, info, "top-03-more");
});

// The map lock (the maintainer, 2026-11-20, ADR 0124 fork 1): the game
// master's switch per scene, locked by default; in the chip's menu and the
// scene's settings; written in the scene's record, so it is the board's
// state, never a mode's.
test("the map lock: locked by default; Destravar mapa in the chip's menu and Mapa travado in the scene's settings write the scene", async ({ app, page }) => {
  await furnish(app);
  const sceneNow = async () => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes.find((n) => n.id === "cena").verso.scene;
  expect((await sceneNow()).mapLock).toBeUndefined();
  await chip(page).click();
  const item = chipMenu(page).getByTestId("board-scene-bar-map-lock");
  await expect(item).toHaveText(/Destravar mapa/);
  await item.click();
  await expect.poll(async () => (await sceneNow()).mapLock, { timeout: 8000 }).toBe("off");
  await chip(page).click();
  await expect(chipMenu(page).getByTestId("board-scene-bar-map-lock")).toHaveText(/Travar mapa/);
  await page.keyboard.press("Escape");
  // The scene's settings show it unlocked; ticked again, it is locked.
  await chip(page).click();
  await chipMenu(page).getByTestId("board-scene-bar-scene-settings").click();
  const box = page.getByTestId("board-scene-map-lock");
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => (await sceneNow()).mapLock, { timeout: 8000 }).toBeUndefined();
  // A player's chip holds no lock (she never moves a map).
});

test("a player's chip has no map lock", async ({ app, page }) => {
  await furnish(app, { seat: "player" });
  await chip(page).click();
  await expect(chipMenu(page).getByTestId("board-scene-bar-map-lock")).toHaveCount(0);
});

// The maintainer's iPad (2026-12-23, 970 px upright, the table's panel open):
// what acts on a picked token stood on two rows, half empty, over the ☰.
test("a board narrowed by the panel beside it: what acts on a picked token is one row, clear of the menu; with none picked it is away @layout", async ({ app, page }) => {
  test.skip(await app.isPhone(), "a phone's board has it in the ⋯ sheet");
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  await page.setViewportSize({ width: touch ? 970 : 1050, height: 1000 });
  await furnish(app);
  if (await page.locator("body.no-right").count()) await page.locator("#toggle-right").click();
  const tools = page.locator(".board-ex-tools");
  await expect(page.locator(".excalidraw--mobile")).toHaveCount(1);
  const pick = (ids) => page.evaluate((ids) => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: ids } }), ids);
  await pick({});
  await expect.poll(async () => (await tools.boundingBox())?.width ?? 0, "away while nothing is picked").toBeLessThanOrEqual(2);
  await pick({ t1: true });
  await expect(tools.getByTestId("board-tool-front")).toBeVisible();
  await expect(tools.locator(".board-ex-insert")).toBeHidden();
  const box = await tools.boundingBox();
  expect(box.height, "one row").toBeLessThan(64);
  expect(overlap(box, await page.locator(".main-menu-trigger").boundingBox()), "over the ☰").toBe(false);
  // Desenho has what is inserted too.
  await page.locator('.board-rail-btn[data-mode="draw"]').click();
  await expect(tools.locator(".board-ex-insert button").first()).toBeVisible();
});
