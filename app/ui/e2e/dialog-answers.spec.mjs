// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A dialog's answers are of one size (the maintainer, 2026-12-23: "por que
// cada botão tem altura diferente?"): one height, one letter, one padding
// and one radius in a row, and the ring of the focus — on Cancelar as a
// question opens — inside the button, where it read as a taller one.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, shoot } from "./board-rail-kit.mjs";

const ROWS = ".confirm-actions, .conflict-actions, .board-export-actions, .board-token-dialog-actions";

/** The shape of every answer on the page, one per row it stands in. */
const shapes = (page) =>
  page.evaluate((rows) => {
    const seen = (b) => b.getClientRects().length > 0 && !b.classList.contains("board-maker-swatch");
    return [...document.querySelectorAll(rows)]
      .map((row) => [...row.querySelectorAll(":scope > button")].filter(seen))
      .filter((list) => list.length > 0)
      .map((list) =>
        list.map((b) => {
          const s = getComputedStyle(b);
          const r = b.getBoundingClientRect();
          const ring = b === document.activeElement && s.outlineStyle !== "none" ? parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset) : 0;
          return { words: b.textContent.trim(), h: Math.round(r.height * 10) / 10, letter: `${s.fontSize} ${s.fontWeight} ${s.letterSpacing}`, box: `${s.paddingTop} ${s.paddingLeft} ${s.borderTopWidth} ${s.borderTopLeftRadius}`, out: Math.max(0, ring) };
        }),
      );
  }, ROWS);

async function alike(page, coarse) {
  const all = await shapes(page);
  expect(all.length, "a row of answers").toBeGreaterThan(0);
  const one = all[0][0];
  for (const b of all.flat()) {
    expect({ h: b.h, letter: b.letter, box: b.box, out: b.out }, b.words).toEqual({ h: one.h, letter: one.letter, box: one.box, out: 0 });
    expect(b.h, b.words).toBeGreaterThanOrEqual(coarse ? 44 : 33);
  }
}

test("the board's questions and dialogs answer with buttons of one size @layout", async ({ app, page }, info) => {
  const coarse = Boolean(info.project.use.hasTouch);
  const b = boardOf({ two: true });
  b.nodes[0].verso.scene.vision = { scope: "party" };
  await furnish(app, { board: b });
  await page.getByTestId("board-rail-draw").click();
  await page.locator(".board-canvas .excalidraw").focus();
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
  await expect.poll(() => page.evaluate(() => Boolean(window.__VERSO_TEST__.board.getAppState().selectedElementIds["cena"]))).toBe(true);
  await page.keyboard.press("Delete");
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Apagar a cena");
  await expect(ask.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await alike(page, coarse);
  await shoot(page, info, "answers-scene-delete");
  // The one that does it, with the focus on it.
  await page.keyboard.press("Tab");
  await alike(page, coarse);
  await shoot(page, info, "answers-scene-delete-focus");
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  // The scene's settings, with its own buttons in the body and its foot.
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await page.getByTestId("board-grid-more").click();
  await expect(page.getByTestId("board-scene-dialog")).toBeVisible();
  await alike(page, coarse);
  await shoot(page, info, "answers-scene-settings");
});

test("an event's form, a theme's corners: the answers stay of one size @layout", async ({ app, page }, info) => {
  await app.open("?vault=empty");
  await app.command("Abrir o calendário");
  await page.locator(".cal-new").first().click();
  const form = page.getByRole("dialog", { name: "Novo evento" });
  await expect(form).toBeVisible();
  const coarse = Boolean(info.project.use.hasTouch);
  await alike(page, coarse);
  await shoot(page, info, "answers-event");
  for (const radius of ["sharp", "round"]) {
    await page.evaluate((r) => document.documentElement.setAttribute("data-radius", r), radius);
    await alike(page, coarse);
  }
});
