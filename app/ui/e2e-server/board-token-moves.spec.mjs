// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players move their own tokens and the game master pauses the scene (ADR
// 0121 items 5 and 20, step T10), as the server's end-to-end test: a real
// `verso serve`, a game master and a player who only sees the board and
// edits her sheet, in their own browsers. In the scene's screen her token is
// a button; the arrows move it one cell and the game master's board follows;
// a move through the wall is refused and said, never where; the game master
// pauses the scene, her window says so in words and her move is refused; he
// goes on and she moves again.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, tryInvoke } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({
  nodes: [
    {
      id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700,
      verso: { scene: { version: 1, grid: { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true },
        walls: { version: 1, segments: [{ id: "zqwall", line: [350, 0, 350, 700] }] } } },
    },
    { id: "t-ana", type: "file", file: "Ficha.md", x: 210, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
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
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

const xOf = (page) => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().find((e) => e.id === "t-ana")?.x);

test("a player moves her own token by keys, a wall refuses it, the game master's pause stops her and is told", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `moves-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Movimentos ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Movimentos ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(ana.page, folder.id, "Cena");

    // Her scene's screen: the token is hers to move.
    // A table player lands in Play (decided 2026-11-17).
    await expect(ana.page.getByTestId("board-play")).toBeVisible({ timeout: 30_000 });
    const token = ana.page.locator('[data-testid="board-play-token"][data-token="t-ana"]');
    await expect(token).toHaveAccessibleName("Mover Ficha", { timeout: 30_000 });
    await token.focus();
    await ana.page.keyboard.press("ArrowLeft");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(140);
    // Through the wall (x = 350): refused, said, never where.
    await token.focus();
    await ana.page.keyboard.press("ArrowRight");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(210);
    await token.focus();
    await ana.page.keyboard.press("ArrowRight");
    await ana.page.keyboard.press("ArrowRight");
    await expect(ana.page.getByTestId("board-play-move-said")).toHaveText("Bloqueado: o token não pode ir até lá.", { timeout: 30_000 });
    expect(await xOf(gm)).toBe(280);

    // The game master pauses the scene: her window says so in words, her move is refused.
    const paused = await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: true });
    expect(paused.scenes).toEqual(["cena"]);
    await expect(ana.page.getByTestId("board-play-paused")).toHaveText("Cena pausada pelo mestre", { timeout: 30_000 });
    const mine = await tryInvoke(ana.page, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });
    expect(mine.error, JSON.stringify(mine)).toBeTruthy();
    await token.focus();
    await ana.page.keyboard.press("ArrowLeft");
    await expect(ana.page.getByTestId("board-play-move-said")).toHaveText("O mestre pausou a cena: nada se move agora.");
    expect(await xOf(gm)).toBe(280);
    // He goes on: she moves again.
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });
    await expect(ana.page.getByTestId("board-play-paused")).toHaveCount(0, { timeout: 30_000 });
    await token.focus();
    await ana.page.keyboard.press("ArrowLeft");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(210);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
