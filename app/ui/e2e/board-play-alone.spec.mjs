// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A table player with no token in the scene she looks at (the UX review of
// 2026-11-19, I6: she landed on a dark box with no word; ADR 0124 item 6:
// the line is on the board now, `board-rail-alone`). A line in the rail's
// stack of notes says it — she has no token here, she sees what the game
// master shows — with the way to her token's scene when she has one in
// another. With a token in the scene in view, no line; with none on the
// board, no Meu token either. On a desktop and on a phone (390 × 844), in
// the catalogue's words.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (id, label, x) => ({ id, type: "group", label, x, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } });
const token = (id, file, x, name) => ({ id, type: "file", file, x, y: 140, width: 70, height: 70, verso: { token: { size: 1, name } } });
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";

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

/** A table player's window (Ana edits Heroina.md; the goblin is the game master's). */
async function furnish(app, nodes) {
  // The first help put away already: this spec reads her other lines.
  await app.page.addInitScript(() => localStorage.setItem("verso.board.rail.help", "1"));
  await app.open("?vault=empty&table=player");
  const files = { "Mundo/Heroina.md": NOTE, "Mundo/Goblin.md": "# Goblin\n", "Mundo/Cena.canvas": layout({ nodes, edges: [] }) };
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-ana" } });
    // The goblin's note she reads, never edits: not hers to move.
    c.notes.set("Mundo/Goblin.md", { path: "Mundo/Goblin.md", released: true, secret_name: false, grant: { kind: "none" } });
    c.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map([["acc-ana", "edit"]]) });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // A player lands on the board, in Tokens mode (never in Jogar, which is gone).
  await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

/** The scene chip on her bar on `id`: the board glides there. */
async function pickScene(app, page, name) {
  const chip = page.getByTestId("board-scene-bar-scene");
  if ((await chip.getAttribute("aria-label")) === `Cena: ${name}`) return;
  await chip.click();
  const before = await app.view();
  await page.getByTestId("board-scene-bar-scene-menu").getByRole("menuitemradio", { name }).click();
  await app.settledView(before);
  await expect(chip).toHaveAccessibleName(`Cena: ${name}`);
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    // Jogar's way back ("Ver o board") went with Jogar: she is on the board.
    test("with no token anywhere she is told so, sees what the game master shows, and has no Meu token", async ({ app, page }) => {
      await furnish(app, [scene("cripta", "Cripta", 0), token("g1", "Mundo/Goblin.md", 140, "Goblin")]);
      const alone = page.getByTestId("board-rail-alone");
      await expect(alone).toBeVisible();
      await expect(alone).toContainText("Você não tem token nesta cena");
      await expect(alone).toContainText("o que o mestre mostra");
      await expect(alone).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("board-rail-alone-mine")).toHaveCount(0);
      await expect(page.getByTestId("board-rail-mine")).toHaveCount(0);
    });

    test("with her token in another scene the line takes her there; with it here, there is no line", async ({ app, page }) => {
      await furnish(app, [scene("cripta", "Cripta", 0), scene("torre", "Torre", 2000), token("g1", "Mundo/Goblin.md", 140, "Goblin"), token("t1", "Mundo/Heroina.md", 2140, "Heroína")]);
      // She lands on her token, in the Torre: no line.
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
      await expect(page.getByTestId("board-rail-alone")).toHaveCount(0);
      // In the Cripta she has none.
      await pickScene(app, page, "Cripta");
      const alone = page.getByTestId("board-rail-alone");
      await expect(alone).toBeVisible();
      await expect(alone).toBeInViewport({ ratio: 1 });
      const mine = page.getByTestId("board-rail-alone-mine");
      await expect(mine).toHaveText(/Ir ao seu token em Torre/);
      await mine.click();
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
      await expect(page.locator('[data-testid="board-token"][data-token="t1"]')).toBeInViewport();
      await expect(page.getByTestId("board-rail-alone")).toHaveCount(0);
    });
  });
}
