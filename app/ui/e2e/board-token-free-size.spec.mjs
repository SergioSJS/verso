// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token whose box is not its cells of its scene's cell (teleported
// before the size in cells, or a grid resized since), moved by the game
// master in Jogar where his moves are judged (the gate of 2026-11-19): his
// window set it down at one cell and its own judge refused the new size
// (I2, the window's half); his undo of a teleport of it came back at one
// cell, not at the box it left. The player's half, at a real server:
// e2e-server/board-token-free-size.spec.mjs.

import { test, expect } from "./fixtures.mjs";

const UNDO = "ControlOrMeta+z";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";
const cena = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const tok = (dir, id, note, x, y) => ({ id, type: "file", file: `${dir}${note}.md`, x, y, width: 70, height: 70, verso: { token: { size: 1, name: note } } });

/** A board in Obsidian's own layout (a board in another is kept out of its room until saved). */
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

async function openBoard(app, nodes, notes = [], extra = []) {
  for (const n of notes) await app.writeOutside(n, NOTE);
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, ...extra, "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** Where a token stands, and its side. */
const box = (page, id = "t1") =>
  page.evaluate((i) => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
    return e ? [e.x, e.y, e.width] : null;
  }, id);

const playToken = (page, id = "t1") => page.locator(`[data-testid="board-play-token"][data-token="${id}"]`);

async function openPlay(page) {
  if (!(await page.getByTestId("board-play").isVisible())) await page.getByTestId("board-scene-bar-play").click();
  await expect(page.getByTestId("board-play")).toBeVisible();
}

const free = (x, y) => ({ ...tok("", "t1", "Heroina", x, y), width: 100, height: 100 });

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines and keys");
});

test("Jogar: his judged move of a token of 100 in a scene of 70 is taken at one cell; ⌘Z puts it back at 100", async ({ app, page }) => {
  await app.open("");
  await openBoard(app, [cena(), free(70, 490)], ["Heroina.md"]);
  await openPlay(page);
  await playToken(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => box(page)).toEqual([140, 490, 70]);
  await page.keyboard.press(UNDO);
  await expect.poll(() => box(page)).toEqual([70, 490, 100]);
});

test("Jogar: his undo of a teleport of a token of 100 brings it back at 100, where it stood", async ({ app, page }) => {
  await app.open("");
  const hall = cena({ teleports: [{ id: "tp-desce", at: [245, 105], to: "tp-chega", shown: true }] });
  const cellar = { id: "porao", type: "group", label: "Porão", x: 2000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports: [{ id: "tp-chega", at: [245, 245] }] } } };
  await openBoard(app, [hall, cellar, free(140, 70)], ["Heroina.md"]);
  await openPlay(page);
  await playToken(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => box(page)).toEqual([2210, 210, 70]);
  await page.keyboard.press(UNDO);
  await expect.poll(() => box(page)).toEqual([140, 70, 100]);
});
