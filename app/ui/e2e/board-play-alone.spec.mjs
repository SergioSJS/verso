// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A table player with no token in the scene she plays (the UX review of
// 2026-11-19, I6: she landed on a dark box with no word). A line on the
// stage says it — she has no token here, she sees what the game master
// shows — with the way back: the board view, and her token's scene when
// she has one in another. With a token here, no line. On a desktop and on
// a phone (390 × 844), in both languages' words of the catalogue.

import { test, expect } from "./fixtures.mjs";

/** The scene's chip in the bar (`testId`) on `id`: a press opens its menu,
 *  a press on the scene chooses it (a bare select before 2026-11-19).
 *  Nothing when it is already on it. */
async function pickScene(page, id, testId = "board-play-scene") {
  const pick = page.locator(`[data-testid='${testId}']:visible`);
  if ((await pick.getAttribute("data-value")) === id) return;
  await pick.click();
  await page.getByTestId(`${testId}-${id}`).click();
  await expect(pick).toHaveAttribute("data-value", id);
}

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
  await expect(app.page.getByTestId("board-play")).toBeVisible();
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("with no token anywhere she is told so, sees what the game master shows, and has the board view", async ({ app, page }) => {
      await furnish(app, [scene("cripta", "Cripta", 0), token("g1", "Mundo/Goblin.md", 140, "Goblin")]);
      const alone = page.getByTestId("board-play-alone");
      await expect(alone).toBeVisible();
      await expect(alone).toContainText("Você não tem token nesta cena");
      await expect(alone).toContainText("o que o mestre mostra");
      await expect(alone).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("board-play-alone-mine")).toHaveCount(0);
      await expect(page.getByTestId("board-play-mine")).toHaveCount(0);
      // The way back: the board.
      await page.getByTestId("board-play-alone-board").click();
      await expect(page.getByTestId("board-play")).toHaveCount(0);
    });

    test("with her token in another scene the line takes her there; with it here, there is no line", async ({ app, page }) => {
      await furnish(app, [scene("cripta", "Cripta", 0), scene("torre", "Torre", 2000), token("g1", "Mundo/Goblin.md", 140, "Goblin"), token("t1", "Mundo/Heroina.md", 2140, "Heroína")]);
      // In the Cripta she has none.
      if ((await page.getByTestId("board-play").getAttribute("data-scene")) !== "cripta") await pickScene(page, "cripta");
      await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "cripta");
      const alone = page.getByTestId("board-play-alone");
      await expect(alone).toBeVisible();
      await expect(alone).toBeInViewport({ ratio: 1 });
      const mine = page.getByTestId("board-play-alone-mine");
      await expect(mine).toHaveText(/Ir ao seu token em Torre/);
      await mine.click();
      await expect(page.getByTestId("board-play")).toHaveAttribute("data-scene", "torre");
      await expect(page.locator('[data-testid="board-play-token"][data-token="t1"]')).toBeInViewport();
      await expect(page.getByTestId("board-play-alone")).toHaveCount(0);
    });
  });
}
