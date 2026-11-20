// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d): a token dragged across a wall was drawn UNDER
// the wall's line and the sight's shade while it was held (on the board,
// c-023-L-board-cripta-300.png frame 4; in Jogar, c-069 frame 4). Since the
// rail (ADR 0124 R2, R7) a token is moved in Tokens mode only (Desenho never
// moves one, and Jogar is gone): while it is held the token stands where it
// was and a ghost of it follows the pointer, drawn on the Tokens layer over
// every canvas of the scene (its walls, sight and grid). The old two tests
// read the held token's own pixels; the case they guarded cannot happen
// now, so this one holds the ghost over the wall and asks what lies on top
// of its middle.

import { test, expect } from "./fixtures.mjs";

const G = 64;
const BLUE = [43, 74, 122];
const NOTE = "# Ana\n\n```statblock\nlayout: cairn-monster\nname: Ana\nhp: 28\nhp_current: 28\n```\n";

async function open(app, page, scene) {
  await app.open("");
  await page.evaluate(async (rgb) => {
    const c = new OffscreenCanvas(128, 128);
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${rgb.join(",")})`;
    g.fillRect(0, 0, 128, 128);
    window.__harness.core.put("Ana token.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, BLUE);
  await app.writeOutside("Ana.md", NOTE);
  const ana = { id: "ana", type: "file", file: "Ana.md", x: G * 10, y: G * 8, width: G, height: G, verso: { token: { size: 1, name: "Ana", image: "Ana token.png" } } };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene } };
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes: [group, ana], edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Ana.md", "Ana token.png"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
}

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and a mouse");
});

test("in Tokens mode, a token held across a wall's line: its ghost on top of every canvas of the scene, the token where it stood", async ({ app, page }) => {
  const grid = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: false, color: "auto", opacity: 0.5, width: 1 };
  const walls = { version: 1, segments: [{ id: "parede", line: [G * 11, 0, G * 11, G * 18] }] };
  await open(app, page, { version: 1, grid, walls });
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  await page.evaluate((G) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - G * 10.5, scrollY: s.height / 2 - G * 8.5, selectedElementIds: {} } });
  }, G);
  await page.waitForTimeout(500);
  const c = await app.centerOf("ana");
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  // Half a cell right: the wall's line under its middle.
  for (let i = 1; i <= 8; i++) await page.mouse.move(c.x + (G / 2) * (i / 8), c.y, { steps: 1 });
  await page.waitForTimeout(400);
  const ghost = page.getByTestId("board-tokens-ruler").locator(".board-tokens-ghost");
  await expect(ghost).toBeVisible();
  const g = await ghost.boundingBox();
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".board-tokens-mode") !== null, [g.x + g.width / 2, g.y + g.height / 2]);
  expect(top, "the ghost's middle is the Tokens layer's: no wall nor shade over it").toBe(true);
  // The token itself stands where it was until the drop.
  expect(await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "ana").x)).toBe(G * 10);
  await page.mouse.up();
});
