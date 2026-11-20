// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d): Esc did not let a selected token go. On the
// board, a token clicked then Esc stayed selected; in Jogar, after a click
// on the window's tab strip the focus left Jogar and Esc reached nothing of
// it (080-L-jogar-cripta-300-unsel.png, still boxed). Esc lets the token
// go wherever the focus is. Jogar went (ADR 0124 R7): its case is the
// board's Tokens mode (where Esc never changes the mode) and Desenho.

import { test, expect } from "./fixtures.mjs";

const G = 64;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = "# Bia\n\n```statblock\nlayout: cairn-monster\nname: Bia\nhp: 21\nhp_current: 21\n```\n";

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and a keyboard");
});

test("Esc lets a selected token go, in Tokens mode and in Desenho, the focus on the board or out of it; never the mode", async ({ app, page }) => {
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
  const rail = page.getByTestId("board-rail");
  // Tokens mode: a click on her, then Esc; the mode stays.
  await expect(rail).toHaveAttribute("data-mode", "tokens");
  const c = await app.centerOf("bia");
  await page.mouse.click(c.x, c.y);
  await expect.poll(selected).toEqual(["bia"]);
  await page.keyboard.press("Escape");
  await expect.poll(selected, { message: "Tokens: Esc lets her go" }).toEqual([]);
  await expect(rail).toHaveAttribute("data-mode", "tokens");
  // The focus out of the board (the window's own bar, the page).
  await page.waitForTimeout(700);
  await page.mouse.click(c.x, c.y);
  await expect.poll(selected).toEqual(["bia"]);
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("Escape");
  await expect.poll(selected, { message: "Tokens, the focus out of it: Esc lets her go" }).toEqual([]);
  await expect(rail).toHaveAttribute("data-mode", "tokens");
  // Desenho: selected, then Esc.
  await app.railMode("draw");
  await app.select("bia");
  await expect.poll(selected).toEqual(["bia"]);
  await page.locator(".board-canvas .excalidraw").focus();
  await page.keyboard.press("Escape");
  await expect.poll(selected, { message: "Desenho: Esc lets her go" }).toEqual([]);
  await expect(rail).toHaveAttribute("data-mode", "draw");
});
