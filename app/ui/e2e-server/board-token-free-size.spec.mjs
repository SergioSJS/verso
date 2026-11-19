// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token whose box is not its cells of its scene's cell, at a real
// server's table (the gate of 2026-11-19): a token teleported before the
// size in cells, or a grid resized since.
//
// - I2: her plain move was refused (the room refused any new size before
//   judging, and her window sets a token down at its size in cells); it is
//   taken now, at one cell of 70, in both windows.
// - Her undo of a teleport of a free-sized token (100 in a scene of 70)
//   failed: her window sent it back at one cell, not her record's box. It
//   comes back at its own 100, in both windows.
//
// The server's rules: crates/verso-server/src/board_moves_tests.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const UNDO = "ControlOrMeta+z";

/** A hall with a wall down its middle and a door in it, a shown teleport
 *  point to the cellar beside it, and her token at `at`. */
const board = (at, side) =>
  JSON.stringify({
    nodes: [
      {
        id: "cena", type: "group", label: "Salão", x: 0, y: 0, width: 700, height: 700,
        verso: { scene: { version: 1, grid: { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true },
          walls: { version: 1, segments: [{ id: "w1", line: [350, 0, 350, 280] }, { id: "porta", line: [350, 280, 350, 350], door: {} }, { id: "w2", line: [350, 350, 350, 700] }] },
          teleports: [{ id: "tp-desce", at: [245, 105], to: "tp-chega", shown: true }] } },
      },
      {
        id: "porao", type: "group", label: "Porão", x: 1000, y: 0, width: 700, height: 700,
        verso: { scene: { version: 1, grid: { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true }, teleports: [{ id: "tp-chega", at: [245, 245] }] } },
      },
      { id: "t-ana", type: "file", file: "Ficha.md", x: at[0], y: at[1], width: side, height: side, verso: { token: { size: 1, name: "Heroína" } } },
    ],
    edges: [],
  });

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 3 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** Where a window has her token. */
const at = (page) =>
  page.evaluate(() => {
    const e = window.__VERSO_TEST__?.board?.getSceneElements().find((x) => x.id === "t-ana");
    return e ? [e.x, e.y, e.width] : null;
  });
const byRoom = (page) => expect.poll(() => at(page), { timeout: 30_000 });

/** The game master's folder and table, the board with her token at
 *  `start`, Ana (who sees the board and edits her sheet) and both windows
 *  on it; her token's button in her Play. */
async function stage(browser, gm, info, name, start, side, opened) {
  const tag = `${name}-${info.project.name}`;
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(gm, ADMIN.email, ADMIN.password);
  const folder = await api(gm, "POST", "/api/folders", { name: `Tamanho ${tag}` });
  await gm.goto(`/?folder=${folder.id}`);
  await expect(gm.locator("#folder")).toHaveText(`Tamanho ${tag}`, { timeout: 30_000 });
  await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
  const laid = await invoke(gm, "board_text", { json: board(start, side) });
  expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
  await invoke(gm, "campaign_make", { root: "" });
  const ana = await account(browser, gm, { email: `ana-size-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
  opened.push(ana.context);
  const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
  await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
  await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
  await openBoard(gm, folder.id, "Cena");
  await openBoard(ana.page, folder.id, "Cena");
  // A table player lands in Play (decided 2026-11-17).
  await expect(ana.page.getByTestId("board-play")).toBeVisible({ timeout: 30_000 });
  const token = ana.page.locator('[data-testid="board-play-token"][data-token="t-ana"]');
  await expect(token).toHaveAccessibleName("Mover Ficha", { timeout: 30_000 });
  return { ana: ana.page, token };
}


test.describe("a token of a free size at a table", () => {
  test.setTimeout(240_000);
  let opened;
  test.beforeEach(({}, info) => {
    opened = [];
    test.skip(info.project.name === "phone", "the keys of a large screen");
  });
  test.afterEach(async () => {
    for (const c of opened) await c.close().catch(() => {});
  });

  test("her plain move of a token of 100 in a scene of 70 is taken, at one cell", async ({ browser, page: gm }, info) => {
    const { ana, token } = await stage(browser, gm, info, "move", [70, 490], 100, opened);
    await token.focus();
    await ana.keyboard.press("ArrowRight");
    // Its centre (120, 540) a cell on, one cell of 70 about it, snapped.
    await byRoom(gm).toEqual([140, 490, 70]);
    await byRoom(ana).toEqual([140, 490, 70]);
  });

  test("her undo of a teleport of a token of 100 brings it back at 100, where it stood", async ({ browser, page: gm }, info) => {
    const { ana, token } = await stage(browser, gm, info, "tp", [140, 70], 100, opened);
    await token.focus();
    await ana.keyboard.press("ArrowRight");
    // Onto the point's square (210, 70): she lands at its pair in the cellar, one cell of 70.
    await byRoom(gm).toEqual([1210, 210, 70]);
    await byRoom(ana).toEqual([1210, 210, 70]);
    await ana.getByTestId("board-play-undo").click();
    await byRoom(gm).toEqual([140, 70, 100]);
    await byRoom(ana).toEqual([140, 70, 100]);
  });
});
