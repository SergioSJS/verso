// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Importar mapa Universal VTT…" (ADR 0121 item 7, step T9), lesson 24's
// maps section: the dialog says what the file is and what it will make
// before anything is written; Importar makes a folder with the picture as a
// file (never base64 in the board) and a board whose scene has the file's
// grid and walls; a file over the bound or one that is not a map is refused
// with a word; at a table the game master's folder is hidden from the
// players BEFORE the picture is written (Status item 14), unless the box is
// unticked. The file is made here (no third-party file is in the repository).

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

// Shots to e2e/results/uvtt when run in Docker.
const OUT = existsSync("/out/e2e") ? "/out/e2e/uvtt" : null;

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const pt = (x, y) => ({ x, y });
const MAP = {
  format: 0.3,
  resolution: { map_origin: pt(0, 0), map_size: pt(20, 10), pixels_per_grid: 50 },
  line_of_sight: [[pt(1, 1), pt(2, 1), pt(3, 1), pt(3, 2)], [pt(5, 5), pt(6, 5)]],
  objects_line_of_sight: [[pt(8, 8), pt(9, 8), pt(9, 9)]],
  portals: [
    { position: pt(2, 1), bounds: [pt(2, 0.5), pt(2, 1.5)], rotation: 0, closed: true, freestanding: false },
    { position: pt(6, 5), bounds: [pt(6, 4.5), pt(6, 5.5)], rotation: 0, closed: false, freestanding: true },
  ],
  lights: [{ position: pt(4, 4), range: 6, intensity: 1, color: "ffffffff", shadows: true }],
  image: PNG.toString("base64"),
};
const upload = (name = "gruta.dd2vtt", map = MAP) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(map)) });

async function importDialog(app, page) {
  await app.command("Importar mapa Universal VTT");
  const dialog = page.getByRole("dialog", { name: "Importar mapa Universal VTT" });
  await expect(dialog).toBeVisible();
  return dialog;
}

const bytesOf = (page, path) => page.evaluate((p) => Array.from(window.__harness.core.files.get(p)?.bytes ?? []), path);

// The real-app retest of 2026-11-22: a 6 MB map took ten seconds after
// Importar with nothing said. While it is written, the dialog says so.
test("while the map is written the dialog says it is importing, and Importar waits", async ({ app, page }) => {
  await app.open("?vault=empty");
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const write = h["create_file"];
    h["create_file"] = (a) => new Promise((done) => setTimeout(() => done(write(a)), 1500));
  });
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  const go = dialog.getByRole("button", { name: "Importar", exact: true });
  await go.click();
  await expect(dialog.locator(".wb-import-working")).toHaveText("Importando o mapa…");
  await expect(dialog.locator(".wb-import-working")).toHaveAttribute("role", "status");
  await expect(go).toBeDisabled();
  await expect(dialog).toBeHidden({ timeout: 10000 });
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png", "gruta/gruta.canvas"]));
});

test("a map: the dialog says what it is and what it makes, then a folder with the picture as a file and a board with the scene", async ({ app, page }) => {
  await app.open("?vault=empty");
  const before = await app.files();
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  await expect(dialog.locator(".wb-import-seen")).toContainText("Mapa de 20 × 10 quadrados (50 px cada), 5 paredes e 2 portas.");
  await expect(dialog.locator(".wb-import-seen")).toContainText("1 luz do arquivo entra como luz da cena");
  await expect(dialog.locator(".wb-import-makes")).toHaveText("Cria a pasta “gruta” com a imagem do mapa e o board com a cena. Cada quadrado vale 1,5 m.");
  // The square's worth is asked, the language's usual first.
  await expect(dialog.getByRole("group", { name: "Cada quadrado vale" }).getByRole("radio", { name: "1,5 m" })).toBeChecked();
  // Not at a table: nobody to hide it from, so no box.
  await expect(dialog.getByLabel("Os jogadores ainda não veem esta imagem")).toBeHidden();
  // Nothing is written before the person says so.
  expect(await app.files()).toEqual(before);
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png", "gruta/gruta.canvas"]));
  // The picture is a file, byte for byte; the board holds its name, never its bytes.
  expect(await bytesOf(page, "gruta/gruta.png")).toEqual(Array.from(PNG));
  const text = await app.file("gruta/gruta.canvas");
  expect(text).not.toContain("iVBOR");
  const board = JSON.parse(text);
  const [group, map] = board.nodes;
  expect(group).toMatchObject({ type: "group", label: "gruta", x: 0, y: 0, width: 1000, height: 500 });
  expect(group.verso.scene).toMatchObject({ version: 1, map: map.id, grid: { type: "square", size: 50, origin: [0, 0], distance: 1.5, unit: "m" } });
  expect(group.verso.scene.walls.segments).toHaveLength(7);
  expect(group.verso.scene.walls.segments.filter((s) => s.door).map((s) => !!s.door.open)).toEqual([false, true]);
  expect(map).toMatchObject({ type: "file", file: "gruta/gruta.png", width: 1000, height: 500 });
  // The file's light as the scene's (decided 2026-11-21): 6 squares of 1,5 m.
  expect(group.verso.scene.lights).toEqual([{ id: "uv-l1", x: 200, y: 200, bright: 4.5, dim: 9, color: "#ffffff", intensity: 1 }]);
  await app.boardReady();
  await expect(page.locator("#status")).toContainText("Mapa importado em “gruta”.");
  // In the pane that had nothing open, not in a split beside it (2026-12-22).
  await expect(page.locator(".pane").filter({ visible: true })).toHaveCount(1);

  // The same file again: a folder of its own, never over the first.
  const again = await importDialog(app, page);
  await again.locator('input[type="file"]').setInputFiles(upload());
  await expect(again.locator(".wb-import-makes")).toContainText("Cria a pasta “gruta 2”");
  await again.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(again).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta 2/gruta 2.png", "gruta 2/gruta 2.canvas"]));
  expect(await bytesOf(page, "gruta/gruta.png")).toEqual(Array.from(PNG));
});

// The maintainer's Dungeondraft map of 2026-11-26: its squares are 3 m, the
// file says only pixels a square, and the import took 1,5 m — every light
// half its size in squares. The dialog asks; the grid and the lights are in
// what it is told.
test("Cada quadrado vale: at 3 m the scene says 3 m and a light of range 6 is 18 m dim, 9 m bright; Outro takes any number and unit, by keyboard", async ({ app, page }) => {
  await app.open("?vault=empty");
  const dialog = await importDialog(app, page);
  const scale = dialog.getByRole("group", { name: "Cada quadrado vale" });
  await expect(scale.getByRole("radio")).toHaveCount(4);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  await scale.getByRole("radio", { name: "3 m" }).check();
  await expect(dialog.locator(".wb-import-makes")).toContainText("Cada quadrado vale 3 m.");
  // Outro's fields only when Outro is chosen.
  await expect(scale.getByLabel("Valor")).toBeHidden();
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.canvas"]));
  const sc = JSON.parse(await app.file("gruta/gruta.canvas")).nodes[0].verso.scene;
  expect(sc.grid).toMatchObject({ size: 50, distance: 3, unit: "m" });
  expect(sc.lights).toEqual([{ id: "uv-l1", x: 200, y: 200, bright: 9, dim: 18, color: "#ffffff", intensity: 1 }]);
  // The board's scene says 3 m a cell where the scale is shown (the strip's Escala).
  await app.boardReady();
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await expect(page.getByTestId("board-grid-distance")).toHaveValue("3");
  await expect(page.getByTestId("board-grid-unit")).toHaveValue("m");
  await page.getByTestId("board-grid-cancel").click();

  // Outro, all by keyboard: the arrows walk the radios, the value and the unit typed.
  const again = await importDialog(app, page);
  await again.locator('input[type="file"]').setInputFiles(upload("ruinas.dd2vtt"));
  const s2 = again.getByRole("group", { name: "Cada quadrado vale" });
  await s2.getByRole("radio", { name: "5 ft" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(s2.getByRole("radio", { name: "Outro" })).toBeChecked();
  const value = s2.getByLabel("Valor");
  await expect(value).toBeVisible();
  await value.fill("");
  await expect(again.getByRole("button", { name: "Importar", exact: true })).toBeDisabled();
  await expect(again.locator(".wb-import-problem")).toHaveText("Diga quanto vale um quadrado: um número maior que zero.");
  await value.fill("10");
  await s2.getByLabel("Unidade").fill("ft");
  await expect(again.locator(".wb-import-makes")).toContainText("Cada quadrado vale 10 ft.");
  await again.getByRole("button", { name: "Importar", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(again).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["ruinas/ruinas.canvas"]));
  const s3 = JSON.parse(await app.file("ruinas/ruinas.canvas")).nodes[0].verso.scene;
  expect(s3.grid).toMatchObject({ distance: 10, unit: "ft" });
  expect([s3.lights[0].dim, s3.lights[0].bright]).toEqual([60, 30]);
});

test("a file over the bound and a file that is not a map are refused with a word and nothing is written; a map of more than 10,000 walls is taken, with a warning", async ({ app, page }) => {
  await app.open("?vault=empty");
  const before = await app.files();
  const dialog = await importDialog(app, page);
  const input = dialog.locator('input[type="file"]');
  await input.setInputFiles({ name: "enorme.dd2vtt", mimeType: "application/json", buffer: Buffer.alloc(41 * 1024 * 1024, 32) });
  await expect(dialog.locator(".wb-import-seen")).toContainText("enorme.dd2vtt tem 41 MB e o limite é 40 MB");
  await expect(dialog.getByRole("button", { name: "Importar", exact: true })).toBeDisabled();
  await input.setInputFiles({ name: "x.uvtt", mimeType: "application/json", buffer: Buffer.from("{\"hello\": 1}") });
  await expect(dialog.locator(".wb-import-seen")).toContainText("não tem a forma de um mapa Universal VTT");
  const many = [];
  for (let i = 0; i < 10001; i++) many.push([pt(0, i), pt(1, i + 0.5)]);
  await input.setInputFiles(upload("cheio.dd2vtt", { ...MAP, line_of_sight: many, objects_line_of_sight: [], portals: [] }));
  await expect(dialog.locator(".wb-import-seen")).toContainText("Este mapa tem 10.001 paredes; pode ficar lento no celular");
  await expect(dialog.getByRole("button", { name: "Importar", exact: true })).toBeEnabled();
  expect(await app.files()).toEqual(before);
});

/** The harness at a table seen by the game master, the whole folder its table. */
async function atTable(app) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate(() => {
    window.__harness.campaign.tables = [{ root: "", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

/** The order the window asked the core for things in, by the commands that matter here. */
const order = (page) =>
  page.evaluate(() =>
    window.__harness.calls
      .filter((c) => ["create_folder", "access_set", "create_file"].includes(c.cmd))
      .map((c) => [c.cmd, c.args.path ?? c.args.paths?.[0], c.args.change?.set?.whole]),
  );

test("at a table the folder is hidden from the players before the picture is written", async ({ app, page }) => {
  await atTable(app);
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  const box = dialog.getByLabel("Os jogadores ainda não veem esta imagem");
  await expect(box).toBeVisible();
  await expect(box).toBeChecked();
  await expect(dialog.locator(".wb-import-makes")).toContainText("escondida dos jogadores");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png", "gruta/gruta.canvas"]));
  const calls = await order(page);
  const at = (cmd, path) => calls.findIndex((c) => c[0] === cmd && c[1] === path);
  expect(at("create_folder", "gruta")).toBeGreaterThanOrEqual(0);
  // folder, then hidden (the whole table: does not see), then the picture, then the board.
  expect(calls[at("access_set", "gruta")]).toEqual(["access_set", "gruta", "none"]);
  expect(at("access_set", "gruta")).toBeGreaterThan(at("create_folder", "gruta"));
  expect(at("create_file", "gruta/gruta.png")).toBeGreaterThan(at("access_set", "gruta"));
  expect(at("create_file", "gruta/gruta.canvas")).toBeGreaterThan(at("create_file", "gruta/gruta.png"));
  await expect(page.locator("#status")).toContainText("Escondido dos jogadores até você mostrar.");
});

// The maintainer's report of 2026-11-26, on the app and a UniVerso: with the
// box ticked the import always failed ("Não foi possível esconder a pasta
// dos jogadores"), since the folder the import makes on this computer is
// empty and an empty folder does not sync: the server refused to hide a path
// it had not seen. It takes a pure hide of such a path (ADR 0113 item 2),
// and nothing else.
test("at a table of a synced folder the import's new folder is hidden though the server has not got it yet; nothing else is set on such a folder", async ({ app, page }) => {
  await atTable(app);
  // The folder syncs with the table's server, its link up.
  await page.evaluate(() => {
    window.__harness.campaign.linked = () => true;
  });
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  await expect(dialog.getByLabel("Os jogadores ainda não veem esta imagem")).toBeChecked();
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png", "gruta/gruta.canvas"]));
  await expect(page.locator("#status")).toContainText("Escondido dos jogadores até você mostrar.");
  await expect(page.locator("#status")).not.toContainText("Não foi possível esconder");
  // The folder and the picture in it: hidden from the whole table.
  const access = await page.evaluate(() => window.__harness.core.invoke("access_get", { paths: ["gruta", "gruta/gruta.png"] }));
  expect(access.map((a) => a.set.whole)).toEqual(["none", "none"]);
  expect(access.map((a) => a.set.rows)).toEqual([[], []]);
  // A folder the server has not seen takes no other change: shown, refused as the server refuses it.
  await page.evaluate(() => window.__harness.core.invoke("create_folder", { path: "vazia" }));
  const shown = await page.evaluate(() =>
    Promise.resolve()
      .then(() => window.__harness.core.invoke("access_set", { paths: ["vazia"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } }))
      .catch((e) => e),
  );
  expect(shown).toEqual({ kind: "refused", message: "not a path of this folder" });
});

test("at a table, with the box unticked the folder is left as it takes its place: no access is set", async ({ app, page }) => {
  await atTable(app);
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  await dialog.getByLabel("Os jogadores ainda não veem esta imagem").uncheck();
  await expect(dialog.locator(".wb-import-makes")).not.toContainText("escondida");
  await dialog.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png"]));
  expect((await order(page)).filter((c) => c[0] === "access_set")).toEqual([]);
});

for (const width of [390, 320])
test(`on a phone (${width} x 844) the dialog fits, the box and the scale's chips are 44 px targets and Importar is reachable by keyboard`, async ({ app, page }, info) => {
  await page.setViewportSize({ width, height: 844 });
  await atTable(app);
  const dialog = await importDialog(app, page);
  await dialog.locator('input[type="file"]').setInputFiles(upload());
  const box = dialog.getByLabel("Os jogadores ainda não veem esta imagem");
  await expect(box).toBeChecked();
  const label = await dialog.locator(".wb-import-check label").boundingBox();
  expect(label.height).toBeGreaterThanOrEqual(44);
  // The scale's four chips: 44 px, inside the window.
  for (const chip of await dialog.locator(".wb-import-chip").all()) {
    const c = await chip.boundingBox();
    expect(c.height).toBeGreaterThanOrEqual(44);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x + c.width).toBeLessThanOrEqual(width);
  }
  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${OUT}/${info.project.name}-import-${width}.png` });
  }
  const importar = dialog.getByRole("button", { name: "Importar", exact: true });
  await importar.scrollIntoViewIfNeeded();
  const b = await importar.boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(width);
  expect(b.y + b.height).toBeLessThanOrEqual(844);
  // The box is a real checkbox: Space toggles it.
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).not.toBeChecked();
  await importar.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect.poll(() => app.files()).toEqual(expect.arrayContaining(["gruta/gruta.png"]));
});
