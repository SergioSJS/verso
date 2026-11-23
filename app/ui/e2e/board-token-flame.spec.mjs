// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's light shown and put out (the real-Mac review of 2026-11-23: a
// goblin's torch lit a room and nothing on the board said so). The game
// master sees a flame at the corner of a token that carries a light; a
// click puts it out (`off`, its radii kept) and lights it again; the token
// selected shows its reach. A player is shown no flame.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const withTorch = () => {
  const b = boardOf();
  const t1 = b.nodes.find((n) => n.id === "t1");
  t1.verso.token.light = { bright: 2, dim: 4 };
  return b;
};
const lightInFile = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "t1").verso.token.light;

test("the game master's flame puts a token's light out and lights it again, its radii kept", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  const flame = page.locator('.board-token-flame[data-token="t1"]');
  await expect(flame).toBeVisible();
  await expect(flame).toHaveAttribute("aria-pressed", "true");
  await expect(flame).toHaveAccessibleName("Apagar a luz de Heroína");
  await flame.click();
  await expect(flame).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => lightInFile(app)).toEqual({ bright: 2, dim: 4, off: true });
  await flame.click();
  await expect(flame).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lightInFile(app)).toEqual({ bright: 2, dim: 4 });
});

test("the token selected shows its light's reach; a player is shown no flame", async ({ app, page }) => {
  await furnish(app, { seat: "owner", board: withTorch() });
  await expect(page.locator('.board-token-flame[data-token="t1"]')).toBeVisible();
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ appState: { selectedElementIds: { t1: true } } });
  });
  const dim = page.locator('[data-testid="board-token-reach"] circle[data-ring="dim"]');
  await expect.poll(async () => Number(await dim.getAttribute("r"))).toBeGreaterThan(10);
  await furnish(app, { seat: "player", board: withTorch() });
  await expect(page.locator(".board-token-flame")).toHaveCount(0);
});
