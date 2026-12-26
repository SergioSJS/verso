// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play test of 2026-12-22: the game master hid the board's one scene and
// the player was left before a white sheet with no word but "Você só lê esta
// pasta." It says now that there is nothing to see for the moment, and never
// what is missing; it goes when something is shown.

import { test, expect } from "./fixtures.mjs";
import { OUT, boardOf, furnish } from "./board-rail-kit.mjs";

test("a player's board with nothing on it says so, and stops once something is shown @layout", async ({ app, page }, info) => {
  await furnish(app, { seat: "player", board: boardOf(), live: true, reader: true });
  await expect(page.getByTestId("board-nothing")).toHaveCount(0);
  const keep = await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    window.__kept = a.getSceneElementsIncludingDeleted();
    a.updateScene({ elements: [] });
    return window.__kept.length;
  });
  expect(keep).toBeGreaterThan(0);
  const said = page.getByTestId("board-nothing");
  await expect(said).toHaveText("Nada para ver neste board por enquanto. O que o mestre mostrar aparece aqui sozinho.");
  await expect(page.locator(".leaf:not([hidden]) .flags")).toBeHidden();
  await page.waitForTimeout(1300);
  if (OUT) await page.screenshot({ path: `${OUT}/board-nothing-${info.project.name}.png` });
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ elements: window.__kept }));
  await expect(said).toHaveCount(0);
});

test("the game master's empty board says nothing of the kind", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: boardOf(), live: true });
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ elements: [] }));
  await page.waitForTimeout(500);
  await expect(page.getByTestId("board-nothing")).toHaveCount(0);
});

test("a player's board with a scene never shows the read-only line, which moved the board under the first touch @layout", async ({ app, page }) => {
  await page.addInitScript(() => {
    window.__said = [];
    const look = () => {
      const line = document.querySelector(".leaf.board-face:not([hidden]) .flags");
      if (line && line.offsetHeight > 0) window.__said.push(line.textContent);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await furnish(app, { seat: "player", board: boardOf(), live: true, reader: true, mine: false });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__said)).toEqual([]);
});
