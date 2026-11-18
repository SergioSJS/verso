// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens on the board (ADR 0121 step T4), as lesson 20's "Tokens" teaches
// them: a note's card made a token from the selection's tools, sized to one
// cell of the scene and held to its cells, drawn round with the note's
// initials and its bar (the note's first tracker, its value as text); its
// public face and the players' bar set in its dialog; two tokens of one
// note numbered, with what the players would read beside; made a card
// again. Also at a phone's size (390 × 844).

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 100, y: 100, width: 250, height: 60 };
const TWO = { id: "g2", type: "file", file: "Goblin.md", x: 100, y: 400, width: 250, height: 60 };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n\n```statblock\nlayout: cairn-monster\nname: Goblin\nhp: 12\nhp_current: 7\n```\n";

const nodesOf = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes;
const nodeOf = async (app, id) => (await nodesOf(app)).find((n) => n.id === id);

async function openBoard(app) {
  await app.open("");
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside("Cena.canvas", layout({ nodes: [SCENE, ONE, TWO], edges: [] }));
  await app.folderChanged(["Goblin.md", "Cena.canvas"], true);
  await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function makeToken(app, page, id) {
  await app.select(id);
  const tool = page.getByTestId("board-tool-token");
  await expect(tool).toHaveAccessibleName("Tornar token");
  await tool.click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a note's card made a token: one cell, held to the cells, round, with its bar and its face", async ({ app, page }) => {
      await openBoard(app);
      const dialog = await makeToken(app, page, "g1");
      await page.getByTestId("board-token-name").fill("Vulto");
      await page.getByTestId("board-token-bar").check();
      await page.getByTestId("board-token-apply").click();
      await expect(dialog).toBeHidden();
      // Written: one cell, its corner on a cell's, the face and the bar's state.
      await expect
        .poll(async () => (await nodeOf(app, "g1"))?.verso?.token ?? null, { timeout: 8000 })
        .toEqual({ size: 1, name: "Vulto", bar: true, state: "hurt" });
      const n = await nodeOf(app, "g1");
      expect([n.width, n.height]).toEqual([70, 70]);
      expect([n.x % 70, n.y % 70]).toEqual([0, 0]);
      expect(n.color).toBeUndefined();
      // Drawn round, the note's initials, its bar's value as text.
      const token = page.locator('[data-testid="board-token"][data-token="g1"]');
      await expect(token).toBeVisible();
      await expect(token).toHaveAttribute("aria-label", /Goblin/);
      await expect(token).toHaveAttribute("aria-label", /7 de 12/);
      await expect(token.locator(".board-token-initials")).toHaveText("G");
      expect(await token.evaluate((el) => getComputedStyle(el).borderRadius)).toBe("50%");

      // A second token of the same note: both numbered, the players' name beside.
      const second = await makeToken(app, page, "g2");
      await page.getByTestId("board-token-apply").click();
      await expect(second).toBeHidden();
      // The outline lists them, each named as this viewer reads it.
      await app.boardVerb("outline", "board-tool-outline");
      const panel = page.getByTestId("board-tokens-panel");
      await expect(panel.locator('[data-token-row="g1"]')).toContainText("Goblin 1");
      await expect(panel.locator('[data-token-row="g1"]')).toContainText("jogadores: Vulto");
      await expect(panel.locator('[data-token-row="g2"]')).toContainText("Goblin 2");
      await expect(panel.locator('[data-token-row="g2"]')).toContainText("sem rosto");

      // From its row in the list, made a card again: no token key left.
      await panel.locator("li").filter({ has: page.locator('[data-token-row="g2"]') }).getByRole("button", { name: "Token", exact: true }).click();
      await page.getByTestId("board-token-unmake").click();
      await expect.poll(async () => (await nodeOf(app, "g2"))?.verso?.token ?? null, { timeout: 8000 }).toBeNull();
      await expect(page.locator('[data-token="g2"]')).toHaveCount(0);
    });

    test("a selected token shows its own panel, not Excalidraw's stroke and fill (2026-11-17)", async ({ app, page }) => {
      await openBoard(app);
      const dialog = await makeToken(app, page, "g1");
      await page.getByTestId("board-token-apply").click();
      await expect(dialog).toBeHidden();
      await app.select("g1");
      const panel = page.getByTestId("board-token-panel");
      await expect(panel).toBeVisible();
      await expect(panel).toContainText("Goblin");
      await expect(page.getByTestId("board-token-panel-value")).toHaveText("7 / 12");
      await expect(page.getByTestId("board-token-panel-open")).toBeVisible();
      await expect(page.locator(".excalidraw .selected-shape-actions-container .selected-shape-actions")).toBeHidden();
      // The size, one step up: two cells on a side, held to the grid.
      await panel.getByRole("button", { name: "Aumentar uma célula" }).click();
      await expect.poll(async () => (await nodeOf(app, "g1"))?.verso?.token?.size ?? null, { timeout: 8000 }).toBe(2);
      expect((await nodeOf(app, "g1")).width).toBe(140);
      // The bar: one less, written to the note's one value.
      await page.getByTestId("board-token-panel-less").click();
      await expect.poll(async () => (await app.file("Goblin.md")).includes("hp_current: 6"), { timeout: 8000 }).toBe(true);
      // A card that is not a token keeps no token panel.
      await app.select("g2");
      await expect(panel).toHaveCount(0);
    });
  });
}
