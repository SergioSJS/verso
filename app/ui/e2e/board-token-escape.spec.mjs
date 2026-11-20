// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d): Esc did not let a selected token go. On the
// board, a token clicked then Esc stayed selected; in Jogar, after a click
// on the window's tab strip the focus left Jogar and Esc reached nothing of
// it (080-L-jogar-cripta-300-unsel.png, still boxed). Esc lets the token
// go, on the board and in Jogar, wherever the focus is.

import { test, expect } from "./fixtures.mjs";

const G = 64;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = "# Bia\n\n```statblock\nlayout: cairn-monster\nname: Bia\nhp: 21\nhp_current: 21\n```\n";

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and a keyboard");
});

test("Esc lets a selected token go, on the board and in Jogar, the focus in Jogar or out of it", async ({ app, page }) => {
  await app.open("");
  const bia = { id: "bia", type: "file", file: "Bia.md", x: G * 10, y: G * 8, width: G, height: G, verso: { token: { size: 1, name: "Bia" } } };
  const nodes = [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene: { version: 1, grid: GRID } } }, bia];
  await app.writeOutside("Bia.md", NOTE);
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes, edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Bia.md"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
  const selected = () => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds).filter((k) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[k]));
  // The board: a click on her, then Esc.
  const c = await app.centerOf("bia");
  await page.mouse.click(c.x, c.y);
  await expect.poll(selected).toEqual(["bia"]);
  await page.keyboard.press("Escape");
  await expect.poll(selected, { message: "the board: Esc lets her go" }).toEqual([]);
  // Jogar: a click on her, then Esc, the focus in Jogar.
  await page.getByTestId("board-scene-bar-play").click();
  const tok = page.locator('[data-testid="board-play-token"][data-token="bia"]');
  await expect(tok).toBeVisible();
  const click = async () => {
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(tok).toHaveAttribute("aria-pressed", "true");
  };
  await click();
  await page.keyboard.press("Escape");
  await expect(tok, "Jogar: Esc lets her go").toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("board-play")).toBeVisible();
  // And with the focus out of Jogar (the window's own bar, the page);
  // selected by the keyboard (a second click soon after opens its sheet).
  await tok.focus();
  await expect(tok).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("Escape");
  await expect(tok, "Jogar, the focus out of it: Esc lets her go").toHaveAttribute("aria-pressed", "false");
});
