// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Maps exported from Watabou's generators (ADR 0120). "Import Watabou
// map…" takes a One Page Dungeon's JSON and Markdown and makes a folder
// with the note, the export and a board with Verso's own drawing; a region
// of Perilous Shores makes one note, and a town's note is made, with what
// the region says of it, when its link is followed. "New generated map…"
// makes a note with the generator embedded and the seed kept. The samples
// are the unit tests' (test/watabou/), exports of watabou.github.io.

import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const sample = (name) => readFileSync(new URL(`../test/watabou/${name}`, import.meta.url));
const DIR = "Swamp Citadel of Uadjed";

async function importDialog(app, page) {
  await app.command("Importar mapa do Watabou");
  const dialog = page.getByRole("dialog", { name: "Importar mapa do Watabou" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("a file chosen by mistake is taken out again, and does not go with the map", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  const input = dialog.locator('input[type="file"]');
  await input.setInputFiles([{ name: "errado.txt", mimeType: "text/plain", buffer: Buffer.from("nada") }]);
  await expect(dialog.locator(".wb-import-files li")).toHaveText(["errado.txt"]);
  await expect(dialog.getByRole("button", { name: "Importar", exact: true })).toBeDisabled();
  await input.setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
    { name: "Vila.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") },
  ]);
  await dialog.getByRole("button", { name: "Tirar errado.txt" }).click();
  await expect(dialog.locator(".wb-import-makes")).toContainText("Vila.png");
  await dialog.getByRole("button", { name: "Tirar Vila.png" }).click();
  await expect(dialog.locator(".wb-import-files li")).toHaveText(["swamp_citadel_of_uadjed.json"]);
  await expect(dialog.locator(".wb-import-makes")).not.toContainText("Vila.png");
  await expect(dialog.locator(".wb-import-seen")).not.toContainText(/imagem|errado/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-watabou.png` });
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining([`${DIR}/${DIR}.md`]));
  expect((await app.files()).filter((f) => /Vila|errado/.test(f))).toEqual([]);
});

test("a dungeon's JSON and Markdown: a folder with the note, the export and a board drawn by Verso", async ({ app, page }) => {
  await app.open("?vault=empty");
  const before = await app.files();
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
    { name: "swamp_citadel_of_uadjed.md", mimeType: "text/markdown", buffer: sample("swamp_citadel_of_uadjed.md") },
  ]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("One Page Dungeon “Swamp Citadel of Uadjed”: 4 salas numeradas, com o desenho.");
  await expect(dialog.locator(".wb-import-makes")).toContainText(`Cria a pasta “${DIR}” com a nota, o board com o desenho e swamp_citadel_of_uadjed.json.`);
  // Nothing is written before the person says so.
  expect(await app.files()).toEqual(before);
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => app.files()).toEqual(expect.arrayContaining([`${DIR}/${DIR}.md`, `${DIR}/${DIR}.canvas`, `${DIR}/swamp_citadel_of_uadjed.json`]));
  // The export kept as it came; the note: properties, then the generator's Markdown.
  expect(await app.file(`${DIR}/swamp_citadel_of_uadjed.json`)).toBe(sample("swamp_citadel_of_uadjed.json").toString("utf8"));
  const note = await app.file(`${DIR}/${DIR}.md`);
  expect(note).toContain("seed: 12345\n");
  expect(note).toContain(`map: "[[${DIR}.canvas]]"`);
  expect(note).toContain("1. A stuffed dwarf with a knife of death wish in their hands.");
  // The board: walls kept for later, the note as a card, the drawing on screen.
  const board = JSON.parse(await app.file(`${DIR}/${DIR}.canvas`));
  expect(board.verso.walls.generator).toBe("one-page-dungeon");
  expect(board.verso.walls.lines.length).toBeGreaterThan(20);
  // The dungeon's frame is a scene (ADR 0121 T1), then the note's card.
  expect(board.nodes).toEqual([
    expect.objectContaining({ id: expect.stringMatching(/^wb-scene-[0-9a-z]{6}$/), type: "group", label: DIR, verso: { scene: expect.objectContaining({ version: 1, grid: expect.objectContaining({ type: "square", size: 40 }) }) } }),
    expect.objectContaining({ type: "file", file: `${DIR}/${DIR}.md` }),
  ]);
  await app.boardReady();
  const scene = await app.scene();
  expect(scene.filter((e) => e.type === "text").map((e) => e.text)).toEqual(expect.arrayContaining(["1", "2", "3", "4", "Swamp Citadel of Uadjed"]));
  expect(scene.filter((e) => e.type === "line").length).toBeGreaterThan(1);
  await expect(page.locator("#status")).toContainText(`Mapa importado em “${DIR}”.`);

  // The same map again: the dialog starts at the folder of the last import
  // (the root), not at the new map's folder in front; a folder of its own,
  // never over the first.
  const again = await importDialog(app, page);
  await expect(again.getByLabel("Pasta")).toHaveValue("");
  await again.locator('input[type="file"]').setInputFiles([{ name: "swamp_citadel_of_uadjed.md", mimeType: "text/markdown", buffer: sample("swamp_citadel_of_uadjed.md") }]);
  await expect(again.locator(".wb-import-makes")).toContainText(`Cria a pasta “${DIR} 2” com a nota.`);
  await expect(again.locator(".wb-import-seen")).toContainText("Sem o JSON não há desenho");
  await again.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(again).toBeHidden();
  await expect.poll(() => app.file(`${DIR} 2/${DIR} 2.md`)).not.toBeNull();
  expect(await app.file(`${DIR}/${DIR}.md`)).toBe(note);
});

test("a region: one note listing the towns; a town's note is made with its seed when its link is followed", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "preter_fjord.json", mimeType: "application/json", buffer: sample("preter_fjord.trimmed.json") }]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("Perilous Shores “Preter Fjord”");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["Preter Fjord/Preter Fjord.md", "Preter Fjord/preter_fjord.json"]));
  const files = await app.files();
  // No town's note yet, and no board for a region.
  expect(files.filter((f) => f.startsWith("Preter Fjord/"))).toHaveLength(2);
  const note = await app.file("Preter Fjord/Preter Fjord.md");
  expect(note).toContain("## Cidades");
  expect(note).toContain("- [[Westcot]] (village): A remote mountain village of abundant religion but scarce nature.");

  // Followed from the note, the link makes Westcot's note, with what the region says of it.
  // (The note opens in Reading: a click on the link follows it.)
  await page.locator('.preview a.wikilink[data-target="Westcot"]').first().click();
  await expect.poll(() => app.file("Preter Fjord/Westcot.md")).not.toBeNull();
  const town = await app.file("Preter Fjord/Westcot.md");
  expect(town).toContain('generator: "village-generator"');
  expect(town).toContain("seed: 465429558");
  expect(town).toContain('region: "[[Preter Fjord]]"');
  expect(town).toContain("A remote mountain village of abundant religion but scarce nature.");
  expect(town).toContain("[Abrir no gerador](https://watabou.github.io/village-generator/?seed=465429558");
  // The generator embedded at that seed, as a generated map's note (ADR 0120, Q1).
  expect(town).toContain('<iframe src="https://watabou.github.io/village-generator/?seed=465429558');
});

test("a house of Dwellings: a folder with the note listing its rooms and a board with a frame per floor", async ({ app, page }) => {
  await app.open("?vault=empty");
  const HOUSE = "House By The Sea";
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "house_by_the_sea.json", mimeType: "application/json", buffer: sample("house_by_the_sea.json") }]);
  await expect(dialog.locator(".wb-import-seen")).toContainText(`Dwellings “${HOUSE}”: 5 andares, 14 cômodos, com o desenho.`);
  await expect(dialog.locator(".wb-import-makes")).toContainText(`Cria a pasta “${HOUSE}” com a nota, o board com o desenho e house_by_the_sea.json.`);
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining([`${HOUSE}/${HOUSE}.md`, `${HOUSE}/${HOUSE}.canvas`, `${HOUSE}/house_by_the_sea.json`]));
  // The note: the house described, its rooms floor by floor, the generator's names kept.
  const note = await app.file(`${HOUSE}/${HOUSE}.md`);
  expect(note).toContain('generator: "dwellings"');
  expect(note).toContain("## Térreo (GF)");
  expect(note).toContain("- **Bathroom 1**: 4 quadrados; porta para Room; 2 janelas.");
  // The board: a frame per floor, the walls kept, the note as a card.
  const board = JSON.parse(await app.file(`${HOUSE}/${HOUSE}.canvas`));
  expect(board.verso.walls.generator).toBe("dwellings");
  expect(board.nodes.filter((n) => n.type === "group").map((n) => n.label)).toEqual(["Porão (B)", "Térreo (GF)", "1º andar (1F)", "2º andar (2F)", "3º andar (3F)"]);
  expect(board.nodes).toEqual(expect.arrayContaining([expect.objectContaining({ type: "file", file: `${HOUSE}/${HOUSE}.md` })]));
  await app.boardReady();
  const scene = await app.scene();
  expect(scene.filter((e) => e.type === "frame")).toHaveLength(5);
  expect(scene.filter((e) => e.type === "text").map((e) => e.text.replace(/\n/g, " "))).toEqual(expect.arrayContaining(["Library", "Living room", "Vault", HOUSE]));
  // Every drawn wall stays in its floor's frame.
  const frames = new Set(scene.filter((e) => e.type === "frame").map((e) => e.id));
  for (const l of scene.filter((e) => e.type === "line")) expect(frames.has(l.frameId)).toBe(true);
});

test("a city's export without its picture is not imported, the picture asked for; nothing is written", async ({ app, page }) => {
  await app.open("?vault=empty");
  const before = await app.files();
  const dialog = await importDialog(app, page);
  const city = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", id: "values", generator: "mfcg" }] });
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "highchurch.json", mimeType: "application/json", buffer: Buffer.from(city) }]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("O mapa do “Medieval Fantasy City Generator” é o próprio desenho");
  await expect(dialog.getByRole("button", { name: "Importar", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  expect(await app.files()).toEqual(before);
});

test("a dungeon with Watabou's own picture: the picture is the map, the keys pins on it, Verso's tracing hidden until shown @layout", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
    { name: "swamp_citadel_of_uadjed.svg", mimeType: "image/svg+xml", buffer: sample("swamp_citadel_of_uadjed.trimmed.svg") },
  ]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("O desenho do próprio Watabou vira o mapa do board, alinhado às salas");
  await expect(dialog.locator(".wb-import-makes")).toContainText("o board com o desenho do Watabou");
  // This export came turned (Rotate-to-fit on): imported, and said how to export it square.
  await expect(dialog.locator(".wb-import-seen")).toContainText("O desenho do Watabou veio girado 30°");
  await expect(dialog.locator(".wb-import-seen")).toContainText("View › Rotate-to-fit");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.file(`${DIR}/${DIR}.canvas`)).not.toBeNull();
  expect(await app.file(`${DIR}/${DIR}.md`)).toContain("> [!warning]\n> O desenho do Watabou veio girado 30°");
  const board = JSON.parse(await app.file(`${DIR}/${DIR}.canvas`));
  // The picture is the map, the keys pins on it; the walls on the picture's grid.
  // First the map's frame, a scene aligned on it (ADR 0121 T1); then the map.
  expect(board.nodes[0]).toEqual(expect.objectContaining({ id: expect.stringMatching(/^wb-scene-[0-9a-z]{6}$/), type: "group", verso: { scene: expect.objectContaining({ map: expect.stringMatching(/^wb-map-[0-9a-z]{6}$/) }) } }));
  expect(board.nodes[1]).toEqual(expect.objectContaining({ id: expect.stringMatching(/^wb-map-[0-9a-z]{6}$/), file: `${DIR}/swamp_citadel_of_uadjed.svg`, verso: expect.objectContaining({ map: true, locked: true }) }));
  expect(board.nodes.filter((n) => n.verso?.pin).map((n) => n.verso.key).sort()).toEqual(["1", "2", "3", "4"]);
  expect(board.verso.walls.grid).toHaveLength(6);
  await app.boardReady();
  // The pins show their numbers, named for the note.
  await expect(page.locator(".board-pin.is-key")).toHaveCount(4);
  await expect(page.getByRole("button", { name: `Abrir ${DIR}, número 1` })).toBeVisible();
  // The tracing: there, unseen; shown by the board's verb, hidden again.
  const traced = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.customData?.verso?.traced).map((e) => e.opacity));
  expect((await traced()).length).toBeGreaterThan(20);
  expect(new Set(await traced())).toEqual(new Set([0]));
  // Shown in this window only: the scene shows it, the file keeps it hidden and locked.
  const fileTraced = async () => JSON.parse(await app.file(`${DIR}/${DIR}.canvas`));
  const bytes = await app.file(`${DIR}/${DIR}.canvas`);
  await app.boardVerb("tracing", "board-tool-tracing");
  await expect.poll(async () => [...new Set(await traced())]).toEqual([100]);
  await page.waitForTimeout(1500);
  expect(await app.file(`${DIR}/${DIR}.canvas`)).toBe(bytes);
  expect((await fileTraced()).verso.drawing.every((e) => !e.customData?.verso?.traced || (e.opacity === 0 && e.locked === true))).toBe(true);
  await app.boardVerb("tracing", "board-tool-tracing");
  await expect.poll(async () => [...new Set(await traced())]).toEqual([0]);
  expect(await app.file(`${DIR}/${DIR}.canvas`)).toBe(bytes);
});

test("a dungeon's map alone (Export as › PNG…) with its JSON: the PNG placed on the rooms by its size, the keys pins on it @layout", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
    // Cut down from a real export at 40 px a cell to 10: 43 × 43 cells, 430 × 430.
    { name: "swamp_citadel_of_uadjed.png", mimeType: "image/png", buffer: sample("swamp_citadel_of_uadjed.map10.png") },
  ]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("alinhado às salas");
  await expect(dialog.locator(".wb-import-seen")).not.toContainText("girado");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.file(`${DIR}/${DIR}.canvas`)).not.toBeNull();
  const board = JSON.parse(await app.file(`${DIR}/${DIR}.canvas`));
  // First the map's frame, a scene aligned on it (ADR 0121 T1); then the map.
  expect(board.nodes[0]).toEqual(expect.objectContaining({ id: expect.stringMatching(/^wb-scene-[0-9a-z]{6}$/), type: "group", x: 0, y: 0, width: 43 * 40, height: 43 * 40, verso: { scene: expect.objectContaining({ map: expect.stringMatching(/^wb-map-[0-9a-z]{6}$/) }) } }));
  expect(board.nodes[1]).toEqual(expect.objectContaining({ id: expect.stringMatching(/^wb-map-[0-9a-z]{6}$/), file: `${DIR}/swamp_citadel_of_uadjed.png`, x: 0, y: 0, width: 43 * 40, height: 43 * 40 }));
  expect(board.verso.walls.grid).toEqual([40, 0, 0, 40, 960, 840]);
  // Key 1 at (10, -6.5) of the JSON: (34 · 40, 14.5 · 40) on the board, its pin's middle.
  const one = board.nodes.find((n) => n.verso?.key === "1");
  expect([one.x + one.width / 2, one.y + one.height / 2]).toEqual([1360, 580]);
  await app.boardReady();
  await expect(page.locator(".board-pin.is-key")).toHaveCount(4);
  expect(await app.file(`${DIR}/${DIR}.md`)).not.toContain("[!warning]");
});

test("a dungeon exported square (Rotate-to-fit off): no word about turning, the map square to the board", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
    { name: "swamp_citadel_of_uadjed.svg", mimeType: "image/svg+xml", buffer: sample("swamp_citadel_of_uadjed.square.trimmed.svg") },
  ]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("alinhado às salas");
  await expect(dialog.locator(".wb-import-seen")).not.toContainText("girado");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.file(`${DIR}/${DIR}.canvas`)).not.toBeNull();
  const board = JSON.parse(await app.file(`${DIR}/${DIR}.canvas`));
  const [a, b, c, d] = board.verso.walls.grid;
  expect([a, b, c, d]).toEqual([40, 0, 0, 40]);
  expect(await app.file(`${DIR}/${DIR}.md`)).not.toContain("[!warning]");
});

test("a village with its picture: a folder with the note and a board whose map is the picture", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "gertwharf.json", mimeType: "application/json", buffer: sample("gertwharf.values.json") },
    { name: "gertwharf.png", mimeType: "image/png", buffer: sample("gertwharf.small.png") },
  ]);
  await expect(dialog.locator(".wb-import-seen")).toContainText("“Gertwharf”: o desenho do Watabou vira o mapa de um board");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["Gertwharf/Gertwharf.md", "Gertwharf/Gertwharf.canvas", "Gertwharf/gertwharf.png", "Gertwharf/gertwharf.json"]));
  const board = JSON.parse(await app.file("Gertwharf/Gertwharf.canvas"));
  const map = board.nodes.find((n) => n.type === "file" && n.file === "Gertwharf/gertwharf.png");
  expect(map).toEqual(expect.objectContaining({ verso: { map: true, locked: true } }));
  // In a scene with no grid drawn round it (2026-11-19), named after the
  // village, its anchor on the map: no "align again" on open.
  const scene = board.nodes.find((n) => n.type === "group");
  expect(scene.label).toBe("Gertwharf");
  expect(scene.verso.scene).toMatchObject({ map: map.id, grid: { shown: false, snap: false } });
  expect(scene.verso.scene.anchor.hash).toMatch(/^[0-9a-f]{16,}$/);
  await app.quickOpen("Gertwharf.canvas");
  await app.boardReady();
  await expect(page.getByTestId("board-scene-bar")).toBeVisible();
  await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
  expect(await app.file("Gertwharf/Gertwharf.md")).toContain('generator: "village-generator"');
});

test("a generated map's note: the generator embedded at the seed Verso drew, the seed in the properties", async ({ app, page }) => {
  await app.open("?vault=empty");
  await app.command("Novo mapa gerado");
  const dialog = page.getByRole("dialog", { name: "Novo mapa gerado" });
  await expect(dialog).toBeVisible();
  const seed = dialog.getByLabel("Semente");
  await expect(seed).toHaveValue(/^\d+$/);
  await seed.fill("12345");
  await dialog.getByLabel("Nome (opcional)").fill("Covil");
  await dialog.getByRole("button", { name: "Criar nota" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.file("Covil.md")).not.toBeNull();
  const note = await app.file("Covil.md");
  expect(note).toContain('generator: "one-page-dungeon"');
  expect(note).toContain("seed: 12345");
  expect(note).toContain('<iframe src="https://watabou.github.io/one-page-dungeon/?seed=12345&amp;name=Covil"');
});

test("the dialog fits a phone: every control reachable at 390 × 844", async ({ app, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles([
    { name: "swamp_citadel_of_uadjed.json", mimeType: "application/json", buffer: sample("swamp_citadel_of_uadjed.json") },
  ]);
  const box = dialog.locator(".wb-import-box");
  const b = await box.boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  for (const name of ["Escolher arquivos…", "Cancelar", "Importar"]) {
    const button = dialog.getByRole("button", { name, exact: true });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
  }
});
