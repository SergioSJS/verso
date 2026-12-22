// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's "Visão" in its dialog (ADR 0121 item 10; who sees through a
// token decided 2026-11-18), the game master's, against the harness: "Este
// token dá visão" off writes `range: 0` and on again gives 12 cells in the
// grid's units; the range, angle and facing; "Quem vê por este token" —
// the note's editors (the key left out), every player, chosen players (a
// checkbox per player of the table), the game master alone — each written
// to the token's `verso.token.vision` and read back by the dialog opened
// again. And the players' sight outlined for him drawn smooth, along the
// line of sight (decided 2026-11-18), where the token's sight is the one
// served. Desktop and 390 × 844.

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

const PATH = "Mundo/Cena.canvas";
// 50 units a cell of 5 ft: 12 cells are 60 ft, 600 units.
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 400, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 400, height: 400 };
/** A picture of one pixel: the map's (the scene's anchor reads its hash). */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const hero = (vision) => ({ id: "t1", type: "file", file: "Mundo/Heroina.md", x: 150, y: 150, width: 50, height: 50, verso: { token: vision === undefined ? { size: 1, name: "Heroína" } : { size: 1, name: "Heroína", vision } } });

async function furnish(app) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

async function openBoard(app, nodes) {
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mundo/mapa.png", PNG]);
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Heroina.md", PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const visionOf = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "t1").verso.token.vision;

/** The token's dialog, opened from its panel's ⋯ (the HUD, a right
 *  click's in Tokens mode, ADR 0124). */
async function dialogOf(app, page) {
  await app.hud("t1");
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-settings").click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("board-token-vision")).toBeVisible();
  return dialog;
}

/** Applied, and the file holds `want` as the token's vision. */
async function apply(app, page, want) {
  await page.getByTestId("board-token-apply").click();
  await expect(page.getByTestId("board-token-dialog")).toHaveCount(0);
  await expect.poll(() => visionOf(app), { timeout: 8000 }).toEqual(want);
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("the token's sight off and on again, its darkvision, angle and facing, written and read back", async ({ app, page }) => {
      await furnish(app);
      await openBoard(app, [scene({ vision: {} }), MAP, hero(undefined)]);
      let d = await dialogOf(app, page);
      // No vision: sees, all around without limit, its note's editors through it.
      // No range field (2026-11-21): one field, darkvision.
      await expect(d.getByTestId("board-token-vision-on")).toBeChecked();
      await expect(d.getByTestId("board-token-vision-range")).toHaveCount(0);
      await expect(d.getByTestId("board-token-darkvision")).toHaveValue("");
      await expect(d.getByTestId("board-token-vision")).toContainText(/Visão no escuro \(ft\)|Darkvision \(ft\)/);
      await expect(d.getByTestId("board-token-vision-angle")).toHaveValue("360");
      await expect(d.getByTestId("board-token-vision-who-editors")).toBeChecked();
      // Off: a range of 0, the fields gone.
      await d.getByTestId("board-token-vision-on").uncheck();
      await expect(d.getByTestId("board-token-darkvision")).toHaveCount(0);
      await expect(d.getByTestId("board-token-vision-who")).toHaveCount(0);
      await apply(app, page, { range: 0 });
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-on")).not.toBeChecked();
      await expect(d.getByTestId("board-token-darkvision")).toHaveCount(0);
      // On again: the 0 taken away, no range given (in light it sees its whole line of sight).
      await d.getByTestId("board-token-vision-on").check();
      await expect(d.getByTestId("board-token-darkvision")).toHaveValue("");
      await apply(app, page, undefined);
      d = await dialogOf(app, page);
      await d.getByTestId("board-token-darkvision").fill("45");
      await d.getByTestId("board-token-vision-angle").fill("120");
      await d.getByTestId("board-token-vision-facing").fill("90");
      await apply(app, page, { darkvision: 45, angle: 120, facing: 90 });
      // Read back as written.
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-on")).toBeChecked();
      await expect(d.getByTestId("board-token-darkvision")).toHaveValue("45");
      await expect(d.getByTestId("board-token-vision-angle")).toHaveValue("120");
      await expect(d.getByTestId("board-token-vision-facing")).toHaveValue("90");
      await expect(d.getByTestId("board-token-vision-old-range")).toHaveCount(0);
      await d.getByRole("button", { name: /^(Cancelar|Cancel)$/ }).click();
      await expect(page.getByTestId("board-token-dialog")).toHaveCount(0);
      expect(await visionOf(app)).toEqual({ darkvision: 45, angle: 120, facing: 90 });
    });

    test("who sees through the token: every player, chosen players, the game master alone, its note's editors again", async ({ app, page }) => {
      await furnish(app);
      await openBoard(app, [scene({ vision: {} }), MAP, hero({ range: 30 })]);
      let d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-who-editors")).toBeChecked();
      await d.getByTestId("board-token-vision-who-players").check();
      await apply(app, page, { range: 30, who: "players" });
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-who-players")).toBeChecked();
      // Chosen: a checkbox per player of the table (the harness's game
      // master is Ana's account, Bia its one player), nobody chosen said.
      await d.getByTestId("board-token-vision-who-chosen").check();
      const chosen = d.getByTestId("board-token-vision-chosen");
      await expect(chosen).toContainText("Bia");
      await expect(chosen.getByRole("checkbox")).toHaveCount(1);
      await expect(chosen.getByRole("note")).toBeVisible();
      await d.getByTestId("board-token-vision-chosen-acc-bia").check();
      await expect(chosen.getByRole("note")).toHaveCount(0);
      // Another choice looked at and left: the players ticked are still
      // ticked (2026-12-22; the list came back empty).
      await d.getByTestId("board-token-vision-who-gm").check();
      await expect(chosen).toHaveCount(0);
      await d.getByTestId("board-token-vision-who-chosen").check();
      await expect(d.getByTestId("board-token-vision-chosen-acc-bia")).toBeChecked();
      await apply(app, page, { range: 30, who: ["acc-bia"] });
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-who-chosen")).toBeChecked();
      await expect(d.getByTestId("board-token-vision-chosen-acc-bia")).toBeChecked();
      // Its darkvision given keeps who and the file's old range (said,
      // never dropped: 2026-11-21); the game master alone.
      await expect(d.getByTestId("board-token-vision-old-range")).toContainText("30 ft");
      await d.getByTestId("board-token-darkvision").fill("40");
      await d.getByTestId("board-token-vision-who-gm").check();
      await apply(app, page, { range: 30, darkvision: 40, who: "gm" });
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-who-gm")).toBeChecked();
      await expect(d.getByTestId("board-token-darkvision")).toHaveValue("40");
      // Its note's editors again: the key left out, the rest kept.
      await d.getByTestId("board-token-vision-who-editors").check();
      await apply(app, page, { range: 30, darkvision: 40 });
      d = await dialogOf(app, page);
      await expect(d.getByTestId("board-token-vision-who-editors")).toBeChecked();
    });

    test("the players' sight is drawn smooth for him, along the line of sight (2026-11-18)", async ({ app, page }) => {
      await furnish(app);
      // 12 ft at 50 units a 5 ft cell: 120 units, the harness's own reach,
      // so the shape the window sweeps is the sight the harness serves. In
      // the dark: by day (and in dim light) a token sees its whole line of
      // sight, no range (decided 2026-11-21, ADR 0121 item 11).
      await openBoard(app, [scene({ vision: {}, light: "dark" }), MAP, hero({ range: 12 })]);
      const layer = page.locator(".board-vision-ghosts");
      // Off by default (2026-11-19): he sees everything, no line.
      await expect(layer).toHaveAttribute("data-fog-mode", "off");
      await expect(layer).toHaveAttribute("data-sight-shapes", "0");
      const fogMode = page.getByTestId("board-scene-bar-fog-mode").first();
      if (!(await fogMode.isVisible())) await page.getByTestId("board-scene-bar-more").click();
      await page.getByTestId("board-scene-bar-fog-mode").first().click();
      await expect(layer).toHaveAttribute("data-sight-shapes", "1", { timeout: 8000 });
      await expect(layer).toHaveAttribute("data-players-fog", "1");
      // The line drawn just past the range's circle, at 45° from the token's centre.
      const at = (r) => [175 + r * Math.SQRT1_2, 175 + r * Math.SQRT1_2];
      const alpha = (p) =>
        page.evaluate(([x, y]) => {
          const s = window.__VERSO_TEST__.board.getAppState();
          const c = document.querySelector('[data-testid="board-scene-grid"]');
          const z = s.zoom.value * (window.devicePixelRatio || 1);
          const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z) - 2, Math.round((y + s.scrollY) * z) - 2, 4, 4).data;
          let most = 0;
          for (let i = 3; i < d.length; i += 4) most = Math.max(most, d[i]);
          return most;
        }, p);
      await expect.poll(() => alpha(at(121)), { timeout: 8000 }).toBeGreaterThan(120);
      // Fog mode off again: no shape.
      if (!(await fogMode.isVisible())) await page.getByTestId("board-scene-bar-more").click();
      await page.getByTestId("board-scene-bar-fog-mode").first().click();
      await expect(layer).toHaveAttribute("data-sight-shapes", "0");
      await expect(layer).toHaveAttribute("data-players-fog", "0");
    });
  });
}
