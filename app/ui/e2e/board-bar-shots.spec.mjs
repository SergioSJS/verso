// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's table bar, photographed (the maintainer, 2026-11-18:
// "precisa dar uma ajeitada nesses botões"): runs only with SHOTS=<dir>, in
// chromium, and asserts nothing about looks. The same steps before and after
// the bar's redesign, so the two sets compare: the bar in Prepare and in
// Play, the ruler and then the walls chosen, on a desktop (1500 × 1000) and
// a phone (390 × 844).

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, WALLS, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
test.skip(!OUT, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});

const BOARD = "Mundo/Cena.canvas";
const TABLE = { root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 };
const PLAYERS = [
  { id: "acc-ana", name: "Ana" },
  { id: "acc-bia", name: "Bia" },
];
const scene = { id: "cena", type: "group", label: "Cripta dos Sussurros", x: 0, y: 0, width: W, height: H, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS } } };
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: W, height: H };
const token = (id, n, cx, cy) => ({ id, type: "file", file: `Mundo/${n}.md`, x: cx * 70, y: cy * 70, width: 70, height: 70, verso: { token: { size: 1, name: n } } });

async function furnish(app) {
  const page = app.page;
  await app.open("?vault=empty&table=owner");
  await page.evaluate(
    ([table, players]) => {
      const c = window.__harness.campaign;
      c.tables = [table];
      c.players = players;
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      for (const n of ["Ana", "Bia", "Goblin"]) c.notes.set(`Mundo/${n}.md`, { path: `Mundo/${n}.md`, released: true, secret_name: false, grant: { kind: "none" } });
      window.__harness.emit("campaign-changed", { paths: [] });
    },
    [TABLE, PLAYERS],
  );
  for (const n of ["Ana", "Bia", "Goblin"]) await app.writeOutside(`Mundo/${n}.md`, `---\ntipo: personagem\n---\n# ${n}\n`);
  await drawDungeon(page, "Mundo/mapa.png");
  await app.writeOutside(BOARD, layout({ nodes: [scene, MAP, token("t-ana", "Ana", 2, 2), token("t-bia", "Bia", 4, 3), token("t-gob", "Goblin", 14, 2)], edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", "Mundo/Bia.md", "Mundo/Goblin.md", BOARD, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // Where everyone is: the game master's line on the bar.
  await page.evaluate(() =>
    window.__harness.where.told(
      [
        { by_id: "acc-ana", name: "Ana", board: "Mundo/Cena.canvas", scene: "cena" },
        { by_id: "acc-bia", name: "Bia", board: null, scene: null },
      ],
      "Mundo",
    ),
  );
  await page.waitForTimeout(800);
}

const shot = async (page, name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const w = page.viewportSize()?.width ?? 1500;
  await page.screenshot({ path: `${OUT}/${name}-top.png`, clip: { x: 0, y: 0, width: w, height: 240 } });
};

test("the game master's bar on a desktop", async ({ app, page }) => {
  await furnish(app);
  await shot(page, "d1-prepare");
  await page.getByTestId("board-scene-bar-ruler").click();
  await shot(page, "d2-prepare-ruler");
  await page.getByTestId("board-scene-bar-walls-edit").click();
  await shot(page, "d3-prepare-ruler-then-walls");
  await page.getByTestId("board-scene-bar-walls-edit").click();
  if (await page.getByTestId("board-ruler").count()) await page.getByTestId("board-ruler-done").click();
  // A tooltip, where the bar has them (hovered for half a second).
  await page.getByTestId("board-scene-bar-walls").hover();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/d4-tooltip-top.png`, clip: { x: 0, y: 0, width: 1500, height: 240 } });
  await page.mouse.move(700, 700);
  await page.getByTestId("board-scene-bar-play").click();
  await expect(page.getByTestId("board-play")).toBeVisible();
  await page.waitForTimeout(600);
  await shot(page, "d5-play");
  const more = page.getByTestId("board-play-more");
  if (await more.count()) {
    await more.click();
    await shot(page, "d6-play-more");
    await page.keyboard.press("Escape");
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "d7-play-dark");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the game master's bar on a phone", async ({ app, page }) => {
    await furnish(app);
    await shot(page, "p1-prepare");
    const more = page.getByTestId("board-scene-bar-more");
    if (await more.count()) {
      await more.click();
      await shot(page, "p2-prepare-more");
      await page.keyboard.press("Escape");
    }
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, "p3-play");
    const pm = page.getByTestId("board-play-more");
    if (await pm.count()) {
      await pm.click();
      await shot(page, "p4-play-more");
    }
  });
});
