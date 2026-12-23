// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board of a server's folder that is no table (the review of 2026-12-22,
// report 6): token vision could be turned on in the scene's settings, the
// status line said "Cena atualizada.", and nothing changed: no sight, no
// *Modo névoa*, no *Pausar esta cena*, with no word of why. On a server they
// are a table's; the settings say so and make the folder one.

import { test, expect } from "./fixtures.mjs";
import { boardOf, layout, shoot } from "./board-rail-kit.mjs";
import { drawDungeon } from "./board-vtt-dungeon.mjs";

const PATH = "Mundo/Cena.canvas";

async function files(app, page) {
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside("Mundo/Pista.md", "# Pista\n");
  await drawDungeon(page, "Mundo/mapa.png");
  await app.writeOutside(PATH, layout(boardOf()));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Pista.md", PATH, "Mundo/mapa.png"], true);
}

/** The owner's window on a server's folder with no table. */
async function served(app, page) {
  await app.open("?vault=empty&table=owner");
  // The side is asked again when a table comes or goes.
  await page.evaluate(async () => {
    const h = window.__harness;
    h.rooms.up = true;
    h.rooms.asServer = true;
    h.campaign.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    await h.emit("campaign-changed", { paths: [] });
  });
  await files(app, page);
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    window.__harness.campaign.tables = [];
    await window.__harness.emit("campaign-changed", { paths: [] });
  });
  await page.waitForTimeout(300);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const settings = async (page) => {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  await expect(page.getByTestId("board-scene-vision")).toBeVisible();
};

const sceneNow = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "cena").customData.canvas.verso.scene);

test("the scene's settings say that vision, the fog mode and the pause wait for a table, and make the folder one with what was set @layout", async ({ app, page }, info) => {
  await served(app, page);
  await settings(page);
  const note = page.getByTestId("board-scene-no-table");
  await expect(note).toContainText("ainda não fazem nada: no servidor, eles valem numa mesa");
  await page.getByTestId("board-scene-vision-on").check();
  const make = page.getByTestId("board-scene-make-table");
  await make.scrollIntoViewIfNeeded();
  await shoot(page, info, "scene-no-table");
  const box = await make.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  if (info.project.use.hasTouch) expect(box.height).toBeGreaterThanOrEqual(44);
  await make.click();
  // What was set is kept, and the whole folder is a table: its dialog opens.
  await expect.poll(async () => (await sceneNow(page)).vision).toEqual({});
  await expect.poll(() => page.evaluate(() => window.__harness.campaign.tables.map((t) => t.root))).toEqual([""]);
  await expect(page.getByTestId("board-scene-vision")).toHaveCount(0);
  await expect(page.getByRole("dialog").first()).toBeVisible();
});

test("the quick switch says it too, and a folder of this computer says nothing of it", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser: the words");
  await served(app, page);
  await page.getByTestId("board-scene-bar-more").click();
  await page.getByTestId("board-scene-bar-vision-on").click();
  await expect(page.locator("#status")).toContainText("Ela começa a valer quando a pasta for uma mesa");
  await app.open("?vault=empty");
  await files(app, page);
  await app.quickOpen("Cena");
  await app.boardReady();
  await settings(page);
  await expect(page.getByTestId("board-scene-no-table")).toHaveCount(0);
});
