// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's drag the table refuses (ADR 0121 item 5, step T10): the
// real-phone test of 2026-11-22 — a player dragged "Ana 1" (one of three
// tokens of the same note, with an aura), the table refused it ("A mesa
// recusou o movimento do token."), and the token went from her board, the
// others' numbers shifting (Ana 3 became Ana 2), until she reloaded. After
// a refusal the token is drawn back at once exactly where it stood, with
// its aura and its label, and the others keep theirs. Her room is one no
// game master's window drew the file into (he was not on the board): the
// room holds none of the tokens, and the token she moved went back to
// nothing.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const AURA = { radius: 2, color: "#e8590c", seen: "all" };
const token = (id, x, y, auras) => ({ id, type: "file", file: "Mundo/Ana.md", x, y, width: 70, height: 70, verso: { token: { size: 1, name: "Ana", ...(auras ? { auras } : {}) } } });
const BOARD = { nodes: [GROUP, token("t1", 140, 420, [AURA]), token("t2", 420, 280), token("t3", 700, 140)], edges: [] };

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

/** Each token as the board draws it: where it is, and its label. */
const drawn = (page) =>
  page.evaluate(() => {
    const els = window.__VERSO_TEST__.board.getSceneElements();
    const out = {};
    for (const id of ["t1", "t2", "t3"]) {
      const e = els.find((x) => x.id === id);
      const card = document.querySelector(`[data-testid="board-token"][data-token="${id}"]`);
      out[id] = e ? { x: e.x, y: e.y, label: card?.getAttribute("aria-label") ?? null } : null;
    }
    return out;
  });

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a player's drag the table refuses draws the token back where it stood, with its aura and label", { tag: "@alone" }, async ({ app, page }) => {
      await app.open("?vault=empty&table=player");
      // A player's room: the server's shadow, whose refusal is taken back in place.
      await page.evaluate(() => {
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
        const c = window.__harness.campaign;
        c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
        c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
        // Her character's sheet, which she edits: its tokens are hers to move.
        c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
        window.__harness.emit("campaign-changed", { paths: [] });
      });
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
      await app.writeOutside("Mundo/Cena.canvas", layout(BOARD));
      await app.folderChanged(["Mundo/Ana.md", "Mundo/Cena.canvas"], true);
      await app.quickOpen("Cena");
      await app.boardReady();
      await app.settledView();
      // Her shadow of a room no game master's window drew the file into:
      // the room holds none of the tokens, she only reads the board.
      await expect.poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { shadow: r?.shadow, held: r ? r.resolved().size : null }; })).toEqual({ shadow: true, held: 0 });
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await expect(page.locator(".board-token-aura")).toHaveCount(1);
      const before = await drawn(page);
      expect(before.t1).toMatchObject({ x: 140, y: 420 });

      // The table refuses the move plainly (not a wall, not the pause).
      await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "refused: not a move", id: "t1" }));
      const c = await app.centerOf("t1");
      const zoom = (await app.view()).zoom;
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 150 * zoom, c.y - 140 * zoom, { steps: 8 });
      await page.mouse.up();
      await expect(page.getByTestId("board-move-said")).toHaveText("A mesa recusou o movimento do token.");

      // Back at once, exactly where it stood, its aura round it, every label kept.
      await expect.poll(() => drawn(page), { timeout: 3000 }).toEqual(before);
      await expect(page.locator('[data-testid="board-token"][data-token="t1"]')).toBeVisible();
      await expect(page.locator(".board-token-aura")).toHaveCount(1);
      // And it stays: nothing takes it away a moment later.
      await page.waitForTimeout(800);
      expect(await drawn(page)).toEqual(before);
      await expect(page.locator('[data-testid="board-token"][data-token="t1"]')).toBeVisible();
    });
  });
}
