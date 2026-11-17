// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog (ADR 0121 item 8, steps T11a and T11a′), as lesson 20 teaches
// it: the game master opens "Fog" on a scene whose map is a picture, covers
// by dragging a rectangle, paints a grid's cell by the keys, reveals all;
// each stroke is written once, as an item of its own in the board's drawing
// (never the scene's node), and drawn half transparent for him. A scene with no map picture (a drawn dungeon) is offered no fog
// (Status 5). What a player is served — squares, never the strokes, and
// nothing that touches them — is the server's: canaries in
// `crates/verso-server/src/tests_board_fog.rs`.

import { test, expect } from "./fixtures.mjs";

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

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (map) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 1000, verso: { scene: { version: 1, grid: GRID, ...(map ? { map: "mapa" } : {}) } } });
const MAP = { id: "mapa", type: "file", file: "Anexos/mapa.png", x: 0, y: 0, width: 1000, height: 1000 };

/** The scene's live fog items as the file keeps them, in their order; and
 *  whether its node holds a fog of its own (it never should). */
const fogOf = async (app, path) => {
  const doc = JSON.parse(await app.file(path));
  const items = (doc.verso?.drawing ?? [])
    .filter((d) => d.customData?.verso?.fog?.of === "cena" && !d.isDeleted)
    .map((d) => d.customData.verso.fog)
    .sort((a, b) => a.n - b.n);
  return { ops: items.map((i) => i.op), node: doc.nodes.find((n) => n.id === "cena").verso.scene.fog };
};

const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

async function openBoard(app, path, map) {
  await app.open("");
  await app.writeOutside(path, layout({ nodes: map ? [scene(true), MAP] : [scene(false)], edges: [] }));
  await app.folderChanged([path], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

test("the game master covers, paints a cell by the keys and reveals all", async ({ app, page }) => {
  const path = "Cena.canvas";
  await openBoard(app, path, true);
  await page.getByTestId("board-tool-fog").click();
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  const a = await onPage(page, 100, 100);
  const b = await onPage(page, 300, 250);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => JSON.stringify((await fogOf(app, path)).ops), { timeout: 8000 }).toContain('"rect","cover"');
  expect((await fogOf(app, path)).node).toBeUndefined();
  await expect(page.getByTestId("board-fog-said")).toContainText(/1 area covered|1 área coberta/);
  // A cell by the keys: no pointer needed.
  await page.getByTestId("board-fog-shape-cells").click();
  await page.getByTestId("board-fog").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await fogOf(app, path)).ops.length, { timeout: 8000 }).toBe(2);
  // Drawn for him: the grid's canvas says how long the fog took.
  await expect(page.getByTestId("board-scene-grid")).toHaveAttribute("data-fog-ms", /\d/);
  // "Reveal all" is rare: behind the bar's ⋯.
  await page.getByTestId("board-fog-more").click();
  await page.getByTestId("board-fog-reveal-all").click();
  // Reveal all: one item, every one before it dropped.
  await expect.poll(async () => JSON.stringify((await fogOf(app, path)).ops), { timeout: 8000 }).toBe('[["all","reveal"]]');
  await page.getByTestId("board-fog-done").click();
  await expect(page.getByTestId("board-fog")).toHaveCount(0);
});

test("a scene with no map picture is offered no fog", async ({ app, page }) => {
  await openBoard(app, "Cena.canvas", false);
  await expect(page.getByTestId("board-tool-walls")).toBeVisible();
  await expect(page.getByTestId("board-tool-fog")).toHaveCount(0);
});
