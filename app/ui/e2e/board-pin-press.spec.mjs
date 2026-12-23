// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A press over a pin is the pin's only on the board itself (the play test of
// 2026-12-22): in an editor's mode, or with a drawing tool, it is theirs. A
// fog dragged from over a pin's name moved the pin and covered nothing.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish } from "./board-rail-kit.mjs";

const PIN = { id: "p1", type: "file", file: "Mundo/Pista.md", x: 420, y: 420, width: 32, height: 32, verso: { pin: true } };
const board = () => {
  const b = boardOf();
  return { ...b, nodes: [...b.nodes, PIN] };
};
const pin = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.id === "p1").map((e) => [Math.round(e.x), Math.round(e.y)])[0]);
const scene = async (app) => JSON.parse(await app.file("Mundo/Cena.canvas")).nodes.find((n) => n.type === "group").verso.scene;
/** A drag that starts on the pin's name. */
async function drag(app, page, dx = 150, dy = 130) {
  const label = await page.locator('.board-pin[data-pin="p1"] .board-pin-label').boundingBox();
  const from = { x: label.x + label.width / 2, y: label.y + label.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ app, page }, info) => {
  test.skip(/^(phone|tablet)/.test(info.project.name), "a mouse's drags; a finger's presses go the same way");
  await furnish(app, { board: board() });
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: -150, scrollY: -250, zoom: { value: 1 } } }));
  await expect(page.locator('.board-pin[data-pin="p1"] .board-pin-label')).toBeVisible();
});

test("the fog, a wall, the ruler and a light started over a pin's name are theirs; the pin stays", async ({ app, page }) => {
  await app.railMode("fog");
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  await drag(app, page);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.customData?.verso?.fog?.of === "cena").length)).toBe(1);
  expect(await pin(page)).toEqual([420, 420]);

  await app.railMode("walls");
  await page.getByTestId("board-walls-mode-draw").click();
  const walls = async () => (await scene(app)).walls?.segments?.length ?? 0;
  const before = await walls();
  await drag(app, page);
  await expect.poll(walls).toBeGreaterThan(before);
  expect(await pin(page)).toEqual([420, 420]);

  for (const mode of ["measure", "light", "teleport", "sound"]) {
    await app.railMode(mode);
    await drag(app, page);
    expect(await pin(page), mode).toEqual([420, 420]);
  }
});

test("a pen's stroke over a pin is drawn, the hand's drag moves the board; the arrow still takes the pin, and so does Tokens", async ({ app, page }) => {
  await app.railMode("draw");
  const type = (t) => page.evaluate((t) => window.__VERSO_TEST__.board.setActiveTool({ type: t }), t);
  await type("freedraw");
  await drag(app, page);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.type === "freedraw").length)).toBe(1);
  expect(await pin(page)).toEqual([420, 420]);
  await type("hand");
  const was = await app.view();
  await drag(app, page);
  await expect.poll(async () => Math.round((await app.view()).scrollX - was.scrollX)).toBe(150);
  expect(await pin(page)).toEqual([420, 420]);
  await type("selection");
  await drag(app, page, 70, 70);
  await expect.poll(async () => (await pin(page))[0]).toBeGreaterThan(450);
  const [x] = await pin(page);
  await app.railMode("tokens");
  await drag(app, page, 70, 70);
  await expect.poll(async () => (await pin(page))[0]).toBeGreaterThan(x + 30);
});

test("a button that stands over a pin is pressed, and the pin's note does not open", async ({ app, page }) => {
  await app.railMode("fog");
  // The pin brought under the fog's tools.
  const tool = await page.getByTestId("board-fog-shape-cells").boundingBox();
  await page.evaluate(([x, y]) => {
    const st = window.__VERSO_TEST__.board.getAppState();
    window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: (x - st.offsetLeft) / st.zoom.value - 436, scrollY: (y - st.offsetTop) / st.zoom.value - 436 } });
  }, [tool.x + tool.width / 2, tool.y + tool.height / 2]);
  await page.waitForTimeout(200);
  await page.getByTestId("board-fog-shape-cells").click();
  await expect(page.getByTestId("board-fog-shape-cells")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(400);
  await expect(page.locator(".pane")).toHaveCount(1);
  await expect(page.locator(".tab.active, .tab[aria-selected=true]").first()).toContainText("Cena");
});
