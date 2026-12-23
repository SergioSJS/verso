// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Notas mode (ADR 0124 step R8): its tools gathered from what the board
// already does with notes, in a second rail beside the first —
// Alfinete · Nova nota aqui · Cartão · Esconder · Revelar… (the last with
// a table's secret pins). A click on a card selects it (its note opens
// beside); Esconder makes it secret, and back. A player who may draw has
// Cartão only. Every tool whole and over nothing at a desktop's and a
// phone's size.

import { test, expect } from "./fixtures.mjs";
import { furnish, inside, overlap, railBoxes, shoot } from "./board-rail-kit.mjs";

const subTools = (page) => page.getByTestId("board-rail-sub").locator("[data-sub-item]").evaluateAll((bs) => bs.map((b) => b.dataset.testid));
const nodes = async (app) => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes;
const live = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => !e.isDeleted).map((e) => ({ id: e.id, node: e.customData?.canvas ?? null })));
const pick = async (page, name) => {
  // Asked in the mode's own words: a card's, or a pin's.
  const field = page.locator(".quick:not([hidden])").getByRole("combobox", { name: /Que nota ou arquivo pôr no board\?|O que fixar no mapa\?/ });
  await field.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await field.press("Enter");
};
/** The view's middle on the Cripta's map. */
const onMap = (page) => page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: -700 + 400, scrollY: -500 + 300, zoom: { value: 1 } } }));

test("Notas: its tools beside the rail; Cartão, Alfinete and Nova nota aqui place notes; a click selects a card and Esconder hides it", async ({ app, page }, info) => {
  await furnish(app);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("j");
  await expect(page.getByTestId("board-rail-notes")).toHaveAttribute("aria-pressed", "true");
  const tools = await subTools(page);
  expect(tools.slice(0, 4)).toEqual(["board-rail-notes-pin", "board-rail-notes-new", "board-rail-notes-card", "board-rail-notes-hide"]);
  await expect(page.getByTestId("board-rail-notes-hide")).toBeDisabled();
  await shoot(page, info, "notes-01-tools");

  // Cartão: a note's card at the view's middle, no question asked.
  await onMap(page);
  await page.getByTestId("board-rail-notes-card").click();
  await pick(page, "Heroina");
  await expect.poll(async () => (await live(page)).filter((e) => e.node?.file === "Mundo/Heroina.md" && !e.node?.verso).length).toBe(1);
  await expect(page.getByTestId("board-drop-ask")).toHaveCount(0);

  // Alfinete: pinned on the scene's map.
  await page.getByTestId("board-rail-notes-pin").click();
  await pick(page, "Pista");
  await expect.poll(async () => (await live(page)).some((e) => e.node?.file === "Mundo/Pista.md" && e.node?.verso?.pin === true)).toBe(true);

  // Nova nota aqui: made beside the board, then pinned there.
  await page.getByTestId("board-rail-notes-new").click();
  await page.locator(".prompt-box .prompt-field").fill("Altar");
  await page.locator(".prompt-box .save").click();
  await expect.poll(async () => (await app.files()).includes("Mundo/Altar.md")).toBe(true);
  await expect.poll(async () => (await live(page)).some((e) => e.node?.file === "Mundo/Altar.md" && e.node?.verso?.pin === true)).toBe(true);
  // The table does not see the new note yet: said, and released from here (2026-12-22).
  await expect(page.locator("#status")).toContainText("ainda não liberada: use Liberar");
  const release = page.getByTestId("board-rail-notes-release");
  await expect(release).toBeVisible();
  await shoot(page, info, "notes-03-release");
  await release.click();
  await expect(page.locator("#status")).toHaveText("Liberada para a mesa.");
  await expect(release).toHaveCount(0);
  expect(await page.evaluate(() => window.__harness.campaign.notes.get("Mundo/Altar.md")?.released)).toBe(true);

  // A click on the clue's card selects it (and opens its note beside); Esconder makes it secret, and back.
  await app.show("pista");
  await app.settledView();
  const c = await app.centerOf("pista");
  await page.mouse.click(c.x, c.y);
  await expect.poll(async () => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual(["pista"]);
  const hide = page.getByTestId("board-rail-notes-hide");
  await expect(hide).toBeEnabled();
  await expect(hide).toHaveAttribute("aria-pressed", "false");
  await hide.click();
  await expect(hide).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await nodes(app)).find((n) => n.id === "pista")?.verso?.secret, { timeout: 8000 }).toBe(true);
  await hide.click();
  await expect(hide).toHaveAttribute("aria-pressed", "false");
  await shoot(page, info, "notes-02-hidden");
});

// Seen in a real session (2026-12-22): a pin's note took the board's own
// tab, so Esconder and Revelar… could never be pressed for a pin; and every
// card clicked made one split more.
test("Notas: a pin's note opens beside with the board still there, and the next one takes its place", async ({ app, page }, info) => {
  await furnish(app);
  await page.getByTestId("board-rail-notes").click();
  await onMap(page);
  for (const name of ["Pista", "Heroina"]) {
    await page.getByTestId("board-rail-notes-pin").click();
    await pick(page, name);
    await expect.poll(async () => (await live(page)).some((e) => e.node?.file === `Mundo/${name}.md` && e.node?.verso?.pin === true)).toBe(true);
    // The next one is put away from it.
    await page.evaluate(() => { const b = window.__VERSO_TEST__.board; const s = b.getAppState(); b.updateScene({ appState: { scrollX: s.scrollX - 160 } }); });
  }
  const pins = page.locator(".board-pin");
  await expect(pins).toHaveCount(2);
  const hide = page.getByTestId("board-rail-notes-hide");
  for (const name of ["Pista", "Heroina"]) {
    const id = (await live(page)).find((e) => e.node?.file === `Mundo/${name}.md` && e.node?.verso?.pin === true).id;
    await app.show(id);
    await app.settledView();
    const c = await page.locator(`.board-pin[data-pin="${id}"]`).boundingBox();
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    await expect(page.locator(".note-title:visible")).toHaveText(name);
    await expect(page.locator(".board-canvas")).toBeVisible();
    await expect.poll(async () => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual([id]);
    await expect(hide).toBeEnabled();
    await expect(page.locator(".pane:visible")).toHaveCount(2);
  }
  await shoot(page, info, "notes-04-beside");
});

test("a player who may draw has Cartão only in Notas", async ({ app, page }) => {
  await furnish(app, { seat: "player" });
  await page.getByTestId("board-rail-notes").click();
  await expect(page.getByTestId("board-rail-notes")).toHaveAttribute("aria-pressed", "true");
  const tools = page.getByTestId("board-rail-sub");
  if (await tools.count()) expect(await subTools(page)).toEqual(["board-rail-notes-card"]);
});

test("@layout Notas' tools at this size: whole, beside the rail (a row above it on a phone), over nothing", async ({ app, page }, info) => {
  await furnish(app);
  await page.getByTestId("board-rail-notes").click();
  await expect(page.getByTestId("board-rail-sub")).toBeVisible();
  const canvas = await page.locator(".board-canvas").boundingBox();
  const b = await railBoxes(page);
  expect(inside(b.sub, canvas)).toBe(true);
  expect(overlap(b.sub, b.rail)).toBe(false);
  if (b.foot) expect(overlap(b.foot, b.sub)).toBe(false);
  for (const t of await page.getByTestId("board-rail-sub").locator("[data-sub-item]").all()) {
    const box = await t.boundingBox();
    expect(inside(box, canvas)).toBe(true);
    expect(await t.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== null && e.contains(top);
    })).toBe(true);
  }
  await shoot(page, info, "notes-03-layout");
});
