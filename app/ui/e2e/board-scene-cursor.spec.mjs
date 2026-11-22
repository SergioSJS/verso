// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's cursor per scene (ADR 0124 I6, DECIDED 2026-11-21 by
// the maintainer): a switch of the scene's settings, *Mostrar meu cursor aos
// jogadores*, off by default, whose words name the ping as the way to point;
// written as `verso.scene.cursor: true`, off leaves the key out. What the
// players are sent is the server's (e2e-server/board-cursor.spec.mjs,
// `tests_board_cursor.rs`).

import { test, expect } from "./fixtures.mjs";

/** The board as Obsidian lays a canvas out (another layout asks to be
 *  rewritten before a save). */
function layout(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}

const PATH = "Mundo/Cursor.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 400, verso: { scene: { version: 1, grid: GRID } } };

async function openBoard(app) {
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty");
  await app.writeOutside(PATH, layout({ nodes: [SCENE], edges: [] }));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cursor");
  await app.boardReady();
  await app.settledView();
}

const sceneNode = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "cena");

test("the scene's switch for the game master's cursor is off, names the ping, and is written", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  const cursor = page.getByTestId("board-scene-cursor");
  await expect(cursor).not.toBeChecked();
  await expect(cursor).toHaveAccessibleName("Mostrar meu cursor aos jogadores");
  await expect(cursor).toHaveAccessibleDescription(/segure o clique ou aperte K/);
  await cursor.check();
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.cursor).toBe(true);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  await expect(page.getByTestId("board-scene-cursor")).toBeChecked();
  await page.getByTestId("board-scene-cursor").uncheck();
  await page.getByTestId("board-scene-apply").click();
  await expect.poll(async () => "cursor" in ((await sceneNode(app))?.verso?.scene ?? { cursor: 1 })).toBe(false);
});
