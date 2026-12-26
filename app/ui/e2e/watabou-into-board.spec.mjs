// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A Watabou map imported into a board that is open (ADR 0120, "Into a board
// that is open"): *Importar mapa do Watabou…* in the board's Insert menu and
// in the right-click on the empty board. The note and the export go in a
// folder of their own, as any import's; no board of its own is written —
// the dungeon's scene goes into the board in front, to the right of what it
// holds, its ids its own (`wb-scene-<tag>`), its walls with it, covered
// whole by fog until the game master reveals it. A second import into the
// same board coexists with the first: other ids, other groups, further
// right. The samples are the unit tests' (test/watabou/).

import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const sample = (name) => readFileSync(new URL(`../test/watabou/${name}`, import.meta.url));
const DIR = "Swamp Citadel of Uadjed";
const FILES = [
  { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
  { name: "swamp_citadel_of_uadjed.md", mimeType: "text/markdown", buffer: sample("swamp_citadel_of_uadjed.md") },
];
const CARD = { id: "aviso", type: "text", text: "Mesa de hoje", x: 0, y: 0, width: 300, height: 160 };

const board = async (app) => JSON.parse(await app.file("Mesa.canvas"));
const scenesOf = (doc) => doc.nodes.filter((n) => n.type === "group" && n.verso?.scene);
/** A drawn element lies inside the scene's box (the dungeon's drawing has
 *  no frameId of its own, in a board of its own as here: its place says it). */
const inside = (e, s) => e.x >= s.x - 1 && e.y >= s.y - 1 && e.x + (e.width ?? 0) <= s.x + s.width + 1 && e.y + (e.height ?? 0) <= s.y + s.height + 1;
const fogOf = (doc, id) => (doc.verso?.drawing ?? []).filter((e) => e.customData?.verso?.fog?.of === id && !e.isDeleted);

async function openBoard(app) {
  await app.open("");
  // In Obsidian's own layout: a board written in another asks first to be
  // rewritten (the board's save waits on that question).
  await app.writeOutside("Mesa.canvas", `{\n\t"nodes":[\n\t\t${JSON.stringify(CARD)}\n\t],\n\t"edges":[]\n}`);
  await app.folderChanged(["Mesa.canvas"], true);
  await expect(app.page.locator("#notes")).toContainText("Mesa.canvas");
  await app.quickOpen("Mesa");
  await app.boardReady();
  // A board with no scene has no mode rail (ADR 0124): Insert is in the
  // drawing's toolbar at once.
  await expect(app.page.getByTestId("board-rail")).toHaveCount(0);
}

/** The import's dialog: the files chosen, the line of what it makes, Importar. */
async function importInto(page) {
  const dialog = page.getByRole("dialog", { name: "Importar mapa do Watabou" });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type="file"]').setInputFiles(FILES);
  await expect(dialog.locator(".wb-import-makes")).toContainText("O mapa entra no board “Mesa”, à direita do que já está nele, cada cena coberta de névoa.");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("Insert › Importar mapa do Watabou…: the dungeon's scene goes into the open board, beside its card, its ids its own, covered", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-tool-insert").click();
  await page.getByTestId("board-tool-import-map").click();
  await importInto(page);

  // The note and the export in a folder of their own; no board of its own.
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining([`${DIR}/${DIR}.md`, `${DIR}/swamp_citadel_of_uadjed.json`]));
  expect(await app.files()).not.toContain(`${DIR}/${DIR}.canvas`);
  expect(await app.file(`${DIR}/${DIR}.md`)).toContain('map: "[[Mesa.canvas]]"');
  await expect(page.locator("#status")).toContainText(`Mapa posto no board como uma cena nova, coberto de névoa: revele o que os jogadores podem ver. A nota e os arquivos estão em “${DIR}”.`);

  // Written by the board's own save: the card kept, the scene beside it.
  await expect.poll(async () => scenesOf(await board(app)).length, { timeout: 8000 }).toBe(1);
  const doc = await board(app);
  expect(doc.nodes.find((n) => n.id === "aviso")).toMatchObject({ x: 0, y: 0, width: 300 });
  const [scene] = scenesOf(doc);
  expect(scene.id).toMatch(/^wb-scene-[0-9a-z]{6}$/);
  expect(scene.label).toBe(DIR);
  expect(scene.x).toBeGreaterThanOrEqual(300 + 80);
  expect(scene.verso.scene).toMatchObject({ fogged: true, grid: expect.objectContaining({ type: "square", size: 40 }) });
  expect(scene.verso.scene.walls.segments.length).toBeGreaterThan(20);
  expect(fogOf(doc, scene.id).map((e) => e.customData.verso.fog.op)).toEqual([["all", "cover"]]);
  // The import's own record stays out of the board's `verso`.
  expect(doc.verso?.walls).toBeUndefined();
  // On screen: the frame, its drawing in it.
  const els = await app.scene();
  expect(els.filter((e) => e.type === "frame").map((e) => e.id)).toEqual([scene.id]);
  expect(els.filter((e) => e.type === "line" && inside(e, scene)).length).toBeGreaterThan(1);
});

test("the right-click on the empty board imports too; two imports into one board coexist", async ({ app, page }) => {
  await openBoard(app);
  await page.getByTestId("board-tool-insert").click();
  await page.getByTestId("board-tool-import-map").click();
  await importInto(page);
  await expect.poll(async () => scenesOf(await board(app)).length, { timeout: 8000 }).toBe(1);
  // The board has a scene now, so the mode rail (ADR 0124): Excalidraw's
  // right-click menu is Desenho's (Tokens mode's right button is a token's).
  await app.railMode("draw");
  // The import slides the view to the new scene: once it is still, or the
  // slide's last frames move the view set below (the right click landed on
  // the scene, under the whole suite's load in WebKit).
  await app.settledView();

  // Nothing selected, the pointer over nothing: left of the card.
  await app.select();
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    a.updateScene({ appState: { selectedElementIds: {}, zoom: { value: 0.25 }, scrollX: st.width / 0.5 + 600, scrollY: st.height / 0.5 + 600 } });
  });
  // The view set must be the one drawn and still before the point is read.
  await app.settledView();
  const at = await app.toPage(-600, -600);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.getByTestId("board-menu-scene")).toHaveText("Importar mapa do Watabou…");
  await page.getByTestId("board-menu-scene").click();
  await importInto(page);

  await expect.poll(async () => scenesOf(await board(app)).length, { timeout: 8000 }).toBe(2);
  const doc = await board(app);
  const [a, b] = scenesOf(doc).sort((x, y) => x.x - y.x);
  expect(a.id).not.toBe(b.id);
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width + 80);
  // Every id once; the two drawings in groups of their own.
  const ids = [...doc.nodes.map((n) => n.id), ...(doc.verso?.drawing ?? []).map((e) => e.id)];
  expect(new Set(ids).size).toBe(ids.length);
  const groups = (s) => new Set((doc.verso?.drawing ?? []).filter((e) => inside(e, s)).flatMap((e) => e.groupIds ?? []));
  expect(groups(a).size).toBeGreaterThan(0);
  for (const g of groups(a)) expect(groups(b).has(g)).toBe(false);
  // Each covered by its own fog; the second's note in a folder of its own.
  expect(fogOf(doc, a.id)).toHaveLength(1);
  expect(fogOf(doc, b.id)).toHaveLength(1);
  await expect.poll(() => app.file(`${DIR} 2/${DIR} 2.md`)).not.toBeNull();
});
