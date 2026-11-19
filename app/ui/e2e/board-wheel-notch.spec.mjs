// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (I1): in the Mac app a slow notch of a mouse's
// wheel zoomed 0.64 % (ten notches +6.6 %), its 4-pixel delta read as a
// trackpad's. When the system says a notched wheel turned it
// (app/src-tauri/src/wheel.rs, the harness's `wheelPrecise`), a notch is a
// fixed step of about 10 %, about the pointer: over a table tool's layer
// on the board and on Jogar's stage. The system's word set by the harness.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = { nodes: [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } }], edges: [] };

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and a mouse");
});

test("a slow notch of a wheel the system names zooms about 10 %, on the board's tools and in Jogar", async ({ app, page }) => {
  await app.open("");
  await app.writeOutside("Cena.canvas", JSON.stringify(BOARD, null, "\t"));
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await page.evaluate(() => window.__harness.wheelPrecise(false));
  const zoom = () => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().zoom.value);
  // The board, through the ruler's layer.
  await page.getByTestId("board-scene-bar-ruler").click();
  await expect(page.getByTestId("board-ruler")).toBeVisible();
  const at = await page.locator(".excalidraw").boundingBox();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.5 } } }));
  await expect.poll(zoom).toBe(0.5);
  await page.waitForTimeout(400);
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, -4);
    await page.waitForTimeout(60);
  }
  await expect.poll(async () => (await zoom()) / 0.5, { message: "the board: ten slow notches" }).toBeGreaterThan(1.1 ** 10 * 0.95);
  expect((await zoom()) / 0.5).toBeLessThan(1.1 ** 10 * 1.05);
  await page.getByTestId("board-scene-bar-ruler").click();
  // Jogar's stage: one slow notch in, one out.
  await page.getByTestId("board-scene-bar-play").click();
  const stage = page.getByTestId("board-play-stage");
  await expect(stage).toBeVisible();
  const sb = await stage.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.waitForTimeout(400);
  const z0 = Number(await stage.getAttribute("data-zoom"));
  await page.mouse.wheel(0, -4);
  await expect.poll(async () => Number(await stage.getAttribute("data-zoom")) / z0, { message: "Jogar: a slow notch in" }).toBeGreaterThan(1.09);
  expect(Number(await stage.getAttribute("data-zoom")) / z0).toBeLessThan(1.11);
  await page.waitForTimeout(400);
  const z1 = Number(await stage.getAttribute("data-zoom"));
  await page.mouse.wheel(0, 4);
  await expect.poll(async () => Number(await stage.getAttribute("data-zoom")) / z1, { message: "Jogar: a slow notch out" }).toBeLessThan(1 / 1.09);
});
