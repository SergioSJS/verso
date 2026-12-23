// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's own torch (ADR 0121 item 11; the maintainer, 2026-12-23: may a
// player light and put out the torch of her own token? "Sim"). Her window
// is told only that the token carries a light and whether it is lit
// (`verso.token.torch`, the server's word): the token's buttons turn it, the
// room judges it as a move, and a refusal gives it back as it was.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const token = (id, file, x, y, more) => ({ id, type: "file", file, x, y, width: 70, height: 70, verso: { token: { size: 1, name: id === "t3" ? "Orc" : "Ana", ...more } } });
const BOARD = { nodes: [GROUP, token("t1", "Mundo/Ana.md", 420, 420, { torch: "lit" }), token("t2", "Mundo/Ana.md", 560, 280), token("t3", "Mundo/Orc.md", 560, 560, { torch: "lit" })], edges: [] };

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

/** What her window put in the room of the token `t1`: its torch and its place. */
const inTheRoom = (page) =>
  page.evaluate(() => {
    const e = window.__VERSO_TEST__.boardRoom?.resolved().get("t1");
    return e ? { torch: e.customData.canvas.verso.token.torch, x: e.x, y: e.y } : null;
  });

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a player lights and puts out her own token's light, and no other's", async ({ app, page }, testInfo) => {
      await app.open("?vault=empty&table=player");
      await page.evaluate(() => {
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
        const c = window.__harness.campaign;
        c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
        c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
        c.notes.set("Mundo/Orc.md", { path: "Mundo/Orc.md", released: true, secret_name: false, grant: { kind: "none" } });
        c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
        window.__harness.emit("campaign-changed", { paths: [] });
      });
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
      await app.writeOutside("Mundo/Orc.md", "# Orc\n");
      await app.writeOutside("Mundo/Cena.canvas", layout(BOARD));
      await app.folderChanged(["Mundo/Ana.md", "Mundo/Orc.md", "Mundo/Cena.canvas"], true);
      await app.quickOpen("Cena");
      await app.boardReady();
      await app.settledView();
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      const turn = page.getByTestId("board-token-panel-torch");
      const hud = page.getByTestId("board-token-panel");

      await app.hud("t1");
      await expect(turn).toHaveAccessibleName("Apagar a luz");
      await expect(turn).toHaveClass(/is-lit/);
      if (size) expect((await turn.boundingBox()).height).toBeGreaterThanOrEqual(44);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/own-torch-${size ? "phone" : "desk"}-${testInfo.project.name}.png` });
      await turn.click();
      await expect(turn).toHaveAccessibleName("Acender a luz");
      await expect(turn).not.toHaveClass(/is-lit/);
      await expect.poll(() => inTheRoom(page)).toEqual({ torch: "out", x: 420, y: 420 });
      // Nothing of it goes into ⌘Z's order: the button turns it back.
      await turn.click();
      await expect.poll(() => inTheRoom(page)).toEqual({ torch: "lit", x: 420, y: 420 });
      await expect(turn).toHaveAccessibleName("Apagar a luz");

      // The room refuses it, the scene paused meanwhile: said, and as it was.
      await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "paused: the game master paused the scene", id: "t1" }));
      await turn.click();
      await expect(page.getByTestId("board-move-said")).toHaveText("O mestre pausou a cena: nada se move agora.");
      await expect(turn).toHaveAccessibleName("Apagar a luz");

      // A token of hers with no light, and another's: no such button.
      await app.hud("t2");
      await expect(hud).toBeVisible();
      await expect(turn).toHaveCount(0);
      await app.hud("t3");
      await expect(hud).toBeVisible();
      await expect(turn).toHaveCount(0);
    });
  });
}
