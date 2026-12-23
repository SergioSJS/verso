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

// On an iPad with the table's panel open (2026-12-23) the board's half is
// narrow: "Não 2 s" stood on two lines and "Voltar para onde eu estava" on
// three, and the bar at the foot named keys to who had none.
test("the bring's words and buttons keep their lines beside an open panel @layout", async ({ app, page }) => {
  await furnish(app, { seat: "player", live: true });
  const wide = page.viewportSize().width > 760;
  if (wide) {
    await page.getByRole("button", { name: /^(Abrir o|Mostrar) painel da direita$/ }).first().click();
    await expect(page.locator("aside.right")).toBeInViewport();
  }
  const lines = (box) => box.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round((q.top + q.bottom) / 2 / 10))).size;
  });
  await bring(page, 2);
  const no = page.getByTestId("board-bring-no");
  await expect(no).toBeVisible();
  expect(await lines(no)).toBe(1);
  const keys = page.locator("#status");
  if (await page.evaluate(() => matchMedia("(hover: none) and (pointer: coarse)").matches)) await expect(keys).not.toContainText("Esc ou N");
  else await expect(keys).toContainText("Esc ou N");
  const back = page.getByTestId("board-bring-back");
  await expect(back).toBeVisible({ timeout: 8000 });
  expect(await lines(back)).toBe(1);
  expect(await lines(page.getByTestId("board-bring-said"))).toBeLessThanOrEqual(2);
  // All of it inside the board.
  expect(await page.getByTestId("board-bring-note").evaluate((e) => {
    const [n, b] = [e, e.closest(".leaf") ?? document.body].map((x) => x.getBoundingClientRect());
    return n.left >= b.left && n.right <= b.right + 0.5;
  })).toBe(true);
});
