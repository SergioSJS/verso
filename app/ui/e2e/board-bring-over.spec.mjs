// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Trazer todos aqui" reaches a player who is reading the chat (the table
// played on 2026-12-23): on a phone the table's panel lies over the whole
// board, and the question, drawn in the board, was asked and answered unseen.

import { expect, test } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

const bring = (page, n) => page.evaluate((n) => window.__harness.rooms.tell("Mundo/Cena.canvas", "Mestre", { bring: { rect: [100, 100, 300, 200], n } }), n);

/** Whether the middle of the locator's box is what a finger there would meet. */
const onTop = (box) => box.evaluate((e) => {
  const r = e.getBoundingClientRect();
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return at !== null && (e === at || e.contains(at)) && r.left >= 0 && r.right <= innerWidth;
});

test("the game master's bring is asked over the table's panel, and Não keeps her place @layout", async ({ app, page }) => {
  await furnish(app, { seat: "player", live: true });
  const ask = page.getByTestId("board-bring-ask");
  const right = page.locator("aside.right");
  const open = page.getByRole("button", { name: /^(Abrir o|Mostrar) painel da direita$/ }).first();
  await open.click();
  await expect(right).toBeInViewport();
  await right.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click().catch(() => {});
  await page.waitForTimeout(300);
  await bring(page, 1);
  await expect(ask).toBeVisible();
  await expect.poll(() => onTop(ask)).toBe(true);
  await page.getByTestId("board-bring-no").click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId("board-bring-back")).toHaveCount(0);
});
