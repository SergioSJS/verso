// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master of a synced table (QA of 2026-11-20, M4): on the Mac the
// owner of a table folder synced to this computer saw no Pausar, no player
// window and no where line. The server had told the device its seat
// (`master`, a table), but the window asked for the folder's tables when it
// opened, before the sync's link was up, and got none; the seat's arrival
// (`seat-changed`, the sync's first pass) asked the capabilities again and
// not the tables. With no table known, the board offered solo play's pause,
// kept on this computer, where the table's is the server's.
//
// Here: the harness's table is made without telling the window, the board
// opened, then the seat is told. The table's acts come, and Pausar is the
// table's (the server's command), never solo play's storage.

import { test, expect } from "./fixtures.mjs";
import { drawDungeon } from "./board-vtt-dungeon.mjs";
import { boardOf, layout } from "./board-rail-kit.mjs";

test("a synced table's game master: the tables are asked again when the seat arrives, Pausar is the table's", async ({ app, page }) => {
  await page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside("Mundo/Pista.md", "# Pista\n");
  await drawDungeon(page, "Mundo/mapa.png");
  await app.writeOutside("Mundo/Cena.canvas", layout(boardOf()));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Pista.md", "Mundo/Cena.canvas", "Mundo/mapa.png"], true);
  // The table exists on the server; the window was not told (its first ask came too early).
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await expect(page.getByTestId("board-scene-bar-window")).toHaveCount(0);
  // The sync's first pass: who the person is, told.
  await page.evaluate(() => window.__harness.emit("seat-changed", null));
  await expect(page.getByTestId("board-scene-bar-window")).toBeVisible();
  const pause = page.getByTestId("board-scene-bar-pause");
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-pause-note")).toBeVisible();
  // The table's pause (the server's), not solo play's kept in this browser.
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("verso.board.pause:")))).toBe(false);
  expect(await page.evaluate(() => window.__harness.campaign.tables.length)).toBe(1);
});
