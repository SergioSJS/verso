// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// ⌘Z (Ctrl+Z off a Mac) at a real server's table (the maintainer's decision
// of 2026-11-19: "ctrl+z deveria desfazer movimento de token também, mesmo
// no modo Jogar" — Jogar is gone since ADR 0124 R7, her moves are on the
// board, in Tokens mode): a game master and a player who only sees the board
// and edits her sheet, in their own browsers. Her top bar's undo button (and
// her ⌘Z) takes back her own last move, and both
// windows show the token back; the game master's ⌘Z never takes back a move she made after his; a
// door shut since refuses her undo with words, and the token stays; after
// she stepped onto a shown teleport point, her ⌘Z brings her back across
// scenes to the square she left. The server's rules and canaries are
// crates/verso-server/src/tests_board_undo.rs; the window's own half is
// e2e/board-undo.spec.mjs. Before 2026-11-19 her ⌘Z did nothing at all
// (the audit ~/.cache/verso-kit/scene-copy-undo-2026-11-19.md), and there
// was no undo button in her bar.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, keyOnToken, seeBoard, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const UNDO = "ControlOrMeta+z";

/** A hall with a wall down its middle and a door in it, a shown teleport
 *  point to the cellar beside it, and her token at `at`. */
const board = (at) =>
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
      { id: "t-ana", type: "file", file: "Ficha.md", x: at[0], y: at[1], width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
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
    return e ? [e.x, e.y] : null;
  });
const byRoom = (page) => expect.poll(() => at(page), { timeout: 30_000 });

/** The game master's folder and table, the board with her token at
 *  `start`, Ana (who sees the board and edits her sheet) and both windows
 *  on it; `step` presses a key on her token, selected on her board. */
async function stage(browser, gm, info, name, start, opened) {
  const tag = `${name}-${info.project.name}`;
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(gm, ADMIN.email, ADMIN.password);
  const folder = await api(gm, "POST", "/api/folders", { name: `Desfazer ${tag}` });
  await gm.goto(`/?folder=${folder.id}`);
  await expect(gm.locator("#folder")).toHaveText(`Desfazer ${tag}`, { timeout: 30_000 });
  await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
  const laid = await invoke(gm, "board_text", { json: board(start) });
  expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
  await invoke(gm, "campaign_make", { root: "" });
  const ana = await account(browser, gm, { email: `ana-undo-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
  opened.push(ana.context);
  const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
  await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
  await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
  await openBoard(gm, folder.id, "Cena");
  await openBoard(ana.page, folder.id, "Cena");
  // A table player lands on the board in Tokens mode (ADR 0124 R7); her
  // rail's Meu token is there only for a token she moves.
  await seeBoard(ana.page);
  await expect(ana.page.getByTestId("board-rail-mine")).toBeVisible({ timeout: 30_000 });
  return { ana: ana.page, step: (key) => keyOnToken(ana.page, "t-ana", key) };
}

const door = (gm, open) => invoke(gm, "table_doors_edit", { table: "", board: "Cena.canvas", change: { kind: "set", scene: "cena", wall: "porta", open, locked: false } });

test.describe("a player's undo at a table", () => {
  test.setTimeout(240_000);
  let opened;
  test.beforeEach(({}, info) => {
    // Before the skip: a skipped test's afterEach reads it too.
    opened = [];
    test.skip(info.project.name === "phone", "the keys of a large screen");
  });
  test.afterEach(async () => {
    for (const c of opened) await c.close().catch(() => {});
  });

  test("her bar's undo button takes her own last move back in both windows", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "button", [140, 210], opened);
    const button = ana.getByTestId("board-play-undo");
    await expect(button).toBeDisabled();
    await step("ArrowDown");
    await byRoom(gm).toEqual([140, 280]);
    // Before 2026-11-19 her bar had no undo.
    await expect(button).toBeEnabled();
    await button.click();
    await byRoom(gm).toEqual([140, 210]);
    await byRoom(ana).toEqual([140, 210]);
    await expect(button).toBeDisabled();
  });

  // Found by this spec on 2026-11-19 and fixed: a table player's ⌘Z in
  // Jogar did nothing (her bar's button worked): Play's root was a modal
  // dialog, and useUndo's key listener passed modal dialogs over. Its board
  // twin: her ⌘Z in Tokens mode, with her token selected and with none.
  test("her ⌘Z on the board takes her own last move back in both windows", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "keys", [140, 210], opened);
    await step("ArrowDown");
    await byRoom(gm).toEqual([140, 280]);
    // With her token selected, and with nothing selected.
    await ana.keyboard.press(UNDO);
    await expect.poll(() => at(gm), { timeout: 8000 }).toEqual([140, 210]);
    await byRoom(ana).toEqual([140, 210]);
    await step("ArrowRight");
    await byRoom(gm).toEqual([210, 210]);
    await ana.keyboard.press("Escape");
    await expect.poll(() => ana.evaluate(() => Object.values(window.__VERSO_TEST__.board.getAppState().selectedElementIds).some(Boolean))).toBe(false);
    await expect(ana.locator(".board-tokens-mode")).toBeFocused();
    await ana.keyboard.press(UNDO);
    await expect.poll(() => at(gm), { timeout: 8000 }).toEqual([140, 210]);
  });

  test("the game master's ⌘Z never takes back a move she made after his", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "after", [140, 210], opened);
    // His move, by a key on the board (Tokens mode: his moves there are free).
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { "t-ana": true } } }));
    await gm.locator(".board-tokens-mode").focus();
    await gm.keyboard.press("ArrowDown");
    await byRoom(ana).toEqual([140, 280]);
    // Hers, after.
    await step("ArrowRight");
    await byRoom(gm).toEqual([210, 280]);
    // His ⌘Z: his move's token is not where he left it; nothing is taken back.
    await gm.locator(".board-tokens-mode").focus();
    await gm.keyboard.press(UNDO);
    await gm.waitForTimeout(1500);
    expect(await at(gm)).toEqual([210, 280]);
    expect(await at(ana)).toEqual([210, 280]);
    // Her own undo is still hers (by her top bar's button, as on a phone).
    await ana.getByTestId("board-play-undo").click();
    await byRoom(gm).toEqual([140, 280]);
  });

  test("a door shut since refuses her undo with words, the token stays, and it is taken once the door opens", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "door", [280, 280], opened);
    await door(gm, true);
    await step("ArrowRight");
    await byRoom(gm).toEqual([350, 280]);
    await door(gm, false);
    await ana.waitForTimeout(500);
    // By her bar's button (her ⌘Z is the test above).
    const button = ana.getByTestId("board-play-undo");
    await button.click();
    await expect(ana.getByTestId("board-move-said")).toHaveText("Não deu para desfazer: o caminho de volta está fechado.", { timeout: 30_000 });
    await ana.waitForTimeout(800);
    expect(await at(gm)).toEqual([350, 280]);
    expect(await at(ana)).toEqual([350, 280]);
    // The door opens: the same undo is taken.
    await door(gm, true);
    await ana.waitForTimeout(500);
    await expect(button).toBeEnabled();
    await button.click();
    await byRoom(gm).toEqual([280, 280]);
    await byRoom(ana).toEqual([280, 280]);
  });

  test("after she steps onto a shown teleport point, her undo brings her back across scenes to the square she left", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "tp", [140, 70], opened);
    await step("ArrowRight");
    // Onto the point (210, 70): she lands at its pair in the cellar.
    await byRoom(gm).toEqual([1210, 210]);
    await byRoom(ana).toEqual([1210, 210]);
    // By her bar's button (her ⌘Z is the test above).
    await ana.getByTestId("board-play-undo").click();
    await byRoom(gm).toEqual([140, 70]);
    await byRoom(ana).toEqual([140, 70]);
  });

  // Found 2026-11-19 (it predates the undo): after every teleport her window
  // sent the token's old place, the room refused it as "blocked", and the
  // refusal made her window join the room again. A landing from the room is
  // final: nothing of hers goes out after it, nothing is refused.
  test("a teleport's landing is final: nothing refused, no rejoin, nothing said", async ({ browser, page: gm }, info) => {
    const { ana, step } = await stage(browser, gm, info, "landing", [140, 70], opened);
    // Count what her window asks the room, what it refuses, and her joins.
    await ana.evaluate(() => {
      const t = window.__TAURI_INTERNALS__;
      const inv = t.invoke.bind(t);
      window.__ROOM_CALLS__ = { join: 0, refused: [], moves: [] };
      t.invoke = async (c, a, o) => {
        if (c === "collab_join") window.__ROOM_CALLS__.join++;
        try {
          return await inv(c, a, o);
        } catch (e) {
          if (c === "collab_update" || c === "collab_canvas") window.__ROOM_CALLS__.refused.push(`${c}: ${typeof e === "string" ? e : JSON.stringify(e)}`);
          throw e;
        }
      };
      const room = window.__VERSO_TEST__.boardRoom;
      const move = room.moveToken.bind(room);
      room.moveToken = (e, back) => {
        window.__ROOM_CALLS__.moves.push([e.x, e.y]);
        return move(e, back);
      };
    });
    await step("ArrowRight");
    // Onto the point (210, 70): she lands at its pair in the cellar.
    await byRoom(gm).toEqual([1210, 210]);
    await byRoom(ana).toEqual([1210, 210]);
    // Long enough for her window's file of the board and any late word.
    await ana.waitForTimeout(5000);
    const calls = await ana.evaluate(() => window.__ROOM_CALLS__);
    expect(calls.refused).toEqual([]);
    expect(calls.moves).toEqual([[210, 70]]);
    expect(calls.join).toBe(0);
    await expect(ana.getByTestId("board-move-said")).toHaveText("");
    expect(await at(gm)).toEqual([1210, 210]);
    expect(await at(ana)).toEqual([1210, 210]);
    // And her next step from the cellar is taken.
    await step("ArrowDown");
    await byRoom(gm).toEqual([1210, 280]);
  });
});
