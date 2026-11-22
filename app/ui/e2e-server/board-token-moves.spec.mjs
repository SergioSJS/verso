// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players move their own tokens and the game master pauses the scene (ADR
// 0121 items 5 and 20, step T10), as the server's end-to-end test: a real
// `verso serve`, a game master and a player who only sees the board and
// edits her sheet, in their own browsers. On the board, in Tokens mode (ADR
// 0124 R2, R7), she selects her token by a click; the arrows move it one
// cell and the game master's board follows; a move through the wall is
// refused and said, never where; the game master pauses the scene, her
// window says so in words (the pause note) and her move is refused; he goes
// on and she moves again.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, boardToPage, invoke, keyOnToken, seeBoard, signedIn, tryInvoke } from "./access-helpers.mjs";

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

    // She lands on the board in Tokens mode: the token is hers to move (her
    // rail's Meu token is there only for a token she moves).
    await seeBoard(ana.page);
    await expect(ana.page.getByTestId("board-rail-mine")).toBeVisible({ timeout: 30_000 });
    const step = (key) => keyOnToken(ana.page, "t-ana", key);
    await step("ArrowLeft");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(140);
    // Through the wall (x = 350): refused, said, never where.
    await step("ArrowRight");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(210);
    await step("ArrowRight");
    await ana.page.keyboard.press("ArrowRight");
    await expect(ana.page.getByTestId("board-move-said")).toHaveText("Bloqueado: o token não pode ir até lá.", { timeout: 30_000 });
    expect(await xOf(gm)).toBe(280);

    // The game master pauses the scene: her window says so in words, her move is refused.
    const paused = await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: true });
    expect(paused.scenes).toEqual(["cena"]);
    await expect(ana.page.getByTestId("board-pause-note")).toContainText("Cena pausada pelo mestre", { timeout: 30_000 });
    await expect(ana.page.getByTestId("board-pause-note")).toContainText("Cripta");
    const mine = await tryInvoke(ana.page, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });
    expect(mine.error, JSON.stringify(mine)).toBeTruthy();
    await step("ArrowLeft");
    await expect(ana.page.getByTestId("board-move-said")).toHaveText("O mestre pausou a cena: nada se move agora.");
    expect(await xOf(gm)).toBe(280);
    // He goes on: she moves again.
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });
    await expect(ana.page.getByTestId("board-pause-note")).toHaveCount(0, { timeout: 30_000 });
    await step("ArrowLeft");
    await expect.poll(() => xOf(gm), { timeout: 30_000 }).toBe(210);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

// The real-phone test of 2026-11-22: a player alone on a board no window of
// the game master's drew into its room (he was not on it), her token moved
// by a drag. Whatever the room answers, the token is never taken off her
// board: moved where she let it go, or drawn back where it stood — and
// another look (a reload) shows it at the same place.
test("a player alone on a board, her drag of her token never takes it off her board", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `alone-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Sozinha ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Sozinha ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    // Only she opens the board.
    await openBoard(ana.page, folder.id, "Cena");
    await seeBoard(ana.page);
    await expect(ana.page.getByTestId("board-rail-mine")).toBeVisible({ timeout: 30_000 });
    const mine = () => ana.page.evaluate(() => {
      const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t-ana");
      return e ? { x: e.x, y: e.y } : null;
    });
    expect(await mine()).toEqual({ x: 210, y: 280 });
    // A drag one cell left (the wall is at x = 350, to the right).
    const from = await boardToPage(ana.page, 245, 315);
    const to = await boardToPage(ana.page, 175, 315);
    await ana.page.mouse.move(from.x, from.y);
    await ana.page.mouse.down();
    await ana.page.mouse.move(to.x, to.y, { steps: 8 });
    await ana.page.mouse.up();
    await ana.page.waitForTimeout(3000);
    const said = (await ana.page.getByTestId("board-move-said").count()) > 0 ? await ana.page.getByTestId("board-move-said").textContent() : null;
    const after = await mine();
    console.log("ANSWER", JSON.stringify({ said, after }));
    expect([{ x: 140, y: 280 }, { x: 210, y: 280 }]).toContainEqual(after);
    // Another look shows the same place.
    await ana.page.reload();
    await ana.page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2, null, { timeout: 30_000 });
    await expect.poll(mine, { timeout: 30_000 }).toEqual(after);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
