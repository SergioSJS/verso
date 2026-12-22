// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A creature's note put on a board as a card shows its statblock drawn, as
// its own tab does (ADR 0099), not the block's YAML (the review of
// 2026-12-22). Its dice are the board's; nothing is written to the note.

import { test, expect } from "./fixtures.mjs";

const NOTE = [
  "# Goblin",
  "",
  "Pequeno, rápido e covarde.",
  "",
  "```statblock",
  "layout: dnd5e-monster",
  "name: Goblin",
  "size: Pequeno",
  "type: Humanoide",
  "ac: 15",
  "hp: 7",
  "stats: [8, 14, 10, 10, 8, 8]",
  "actions:",
  "  - name: Cimitarra",
  "    desc: Ataque corpo a corpo +4. Acerto 5 (1d6 + 2) cortante.",
  "```",
  "",
].join("\n");
const BOARD = `{\n\t"nodes":[\n\t\t${JSON.stringify({ id: "g", type: "file", file: "Goblin.md", x: 0, y: 0, width: 520, height: 760 })}\n\t],\n\t"edges":[]\n}`;

test("a creature's note on a board shows its statblock drawn, with the board's dice @layout", async ({ app, page }) => {
  await app.open();
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside("Mesa.canvas", BOARD);
  await app.folderChanged(["Goblin.md", "Mesa.canvas"], true);
  await expect(page.locator("#notes")).toContainText("Mesa.canvas");
  await app.quickOpen("Mesa");
  await app.boardReady();
  const slot = page.locator('.board-card-slot[data-card="g"]');
  const card = slot.locator(".statblock-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Cimitarra");
  await expect(slot.getByText("layout: dnd5e-monster")).toBeHidden();
  await app.settledView();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-board-statblock.png` });
  // The damage's die rolls at rest, as a note's `dice:` code does.
  const die = card.locator(".dice-button", { hasText: "1d6" }).first();
  const box = await die.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(card.locator(".dice-total").first()).toHaveText(/^\d+$/);
  expect(await app.calls("write_note")).toHaveLength(0);
  expect(await app.file("Goblin.md")).toBe(NOTE);
});
