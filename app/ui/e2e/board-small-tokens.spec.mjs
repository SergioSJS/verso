// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens smaller than one cell (the maintainer's decision of 2026-11-26),
// as lesson 20's "Tokens" teaches them: the HUD's − from one cell goes to
// ½, then ¼ (written as 0.5 and 0.25, shown as ½ and ¼, said in words);
// four tokens of ½ dropped in one cell sit in its four quarters; the
// arrows and W A S D move one a whole cell, its quarter kept; a token of ¼
// lands on one of a cell's sixteen spots. The size field of its dialog, and
// the HUD's −/+, on a phone (390 × 844). A token of ¼ written in whole
// numbers (18 across at 193, as the board writes a move) is read back at
// its exact spot and size (17.5 at 192.5) when the board is opened again,
// and opening writes nothing (corrected on read, decided 2026-11-26).

import { test, expect } from "./fixtures.mjs";
import { GRID, furnish, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const tok = (id, x, y, size) => ({ id, type: "file", file: "Mundo/Heroina.md", x, y, width: 70 * size, height: 70 * size, verso: { token: { size, name: "Heroína" } } });
/** One scene of cells of 70, no walls: a token of one cell, three of ½, one of ¼. */
const board = () => ({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } },
    tok("t1", 70, 70, 1),
    tok("t2", 210, 70, 0.5),
    tok("t3", 350, 70, 0.5),
    tok("t4", 490, 70, 0.5),
    tok("q1", 70, 490, 0.25),
  ],
  edges: [],
});

const nodeOf = async (app, id) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === id);
const el = (page, id) => page.evaluate((i) => {
  const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
  return e ? { x: e.x, y: e.y, width: e.width, height: e.height } : null;
}, id);
/** The view on a part of the board (board units), so a quarter cell is big enough to grab. */
const look = async (app, page, box) => {
  await page.evaluate((b) => window.__VERSO_TEST__.board.setViewport({ target: b, fit: "contain", animation: false }), box);
  // Grabbed only once the view stopped: a drag read off a view still being laid out misses the token.
  await app.settledView();
};

/** A drag of the token `id`, grabbed at its middle, let go with its middle at the board point (x, y). */
async function drag(app, page, id, x, y) {
  const e = await el(page, id);
  const from = await app.toPage(e.x + e.width / 2, e.y + e.height / 2);
  const to = await app.toPage(x, y);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  // Let go only once the board has drawn the last move (two frames): a pointer move is taken at the next
  // frame, and under load (WebKit in Docker) the button went up first, dropping the token a step short.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.mouse.up();
}

test("½ from the HUD's −; four of ½ dropped in one cell sit in its four quarters; the arrows move one a whole cell, its quarter kept", async ({ app, page }, info) => {
  await furnish(app, { board: board() });
  await app.railMode("tokens");
  // The − from one cell: ½, then ¼; the + back to ½ — written as the number.
  await app.hud("t1");
  await page.getByTestId("board-token-panel-menu").click();
  const less = page.getByTestId("board-token-panel-size-less");
  await less.click();
  await expect.poll(async () => (await nodeOf(app, "t1"))?.verso?.token?.size ?? null, { timeout: 8000 }).toBe(0.5);
  await expect(page.getByTestId("board-token-panel-size")).toHaveText("½ célula");
  await expect(page.locator(".board-token-hud-size")).toHaveAttribute("aria-label", "Tamanho: meia célula");
  expect((await nodeOf(app, "t1")).width).toBe(35);
  await less.click();
  await expect.poll(async () => (await nodeOf(app, "t1"))?.verso?.token?.size ?? null, { timeout: 8000 }).toBe(0.25);
  await expect(page.getByTestId("board-token-panel-size")).toHaveText("¼ de célula");
  await expect(page.locator(".board-token-hud-size")).toHaveAttribute("aria-label", "Tamanho: um quarto de célula");
  await expect(less).toBeDisabled();
  await page.getByTestId("board-token-panel-size-more").click();
  await expect.poll(async () => (await nodeOf(app, "t1"))?.verso?.token?.size ?? null, { timeout: 8000 }).toBe(0.5);
  // One Escape closes the menu, the next the token's buttons.
  await page.keyboard.press("Escape");
  await expect(less).toHaveCount(0);
  await expect(page.getByTestId("board-token-panel")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-token-panel")).toHaveCount(0);

  // Four of ½ dropped in the cell (280, 280): one in each quarter, a little
  // off each quarter's middle — every one snaps to its quarter's corner.
  await look(app, page, [0, 0, 560, 560]);
  const quarters = { t1: [280, 280], t2: [315, 280], t3: [280, 315], t4: [315, 315] };
  const off = { t1: [3, -4], t2: [-5, 2], t3: [6, 5], t4: [-3, -6] };
  for (const [id, [x, y]] of Object.entries(quarters)) {
    await drag(app, page, id, x + 17.5 + off[id][0], y + 17.5 + off[id][1]);
    await expect.poll(async () => { const e = await el(page, id); return e && [e.x, e.y]; }).toEqual([x, y]);
  }
  for (const [id, [x, y]] of Object.entries(quarters)) {
    await expect.poll(async () => { const n = await nodeOf(app, id); return [n.x, n.y, n.width, n.verso.token.size]; }, { timeout: 8000 }).toEqual([x, y, 35, 0.5]);
  }
  await shoot(page, info, "small-tokens-01-four-in-a-cell");

  // The arrows and W A S D: one whole cell, its quarter kept.
  await app.pickToken("t4");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => { const e = await el(page, "t4"); return [e.x, e.y]; }).toEqual([385, 315]);
  await page.keyboard.press("s");
  await expect.poll(async () => { const e = await el(page, "t4"); return [e.x, e.y]; }).toEqual([385, 385]);
  await page.keyboard.press("a");
  await page.keyboard.press("w");
  await expect.poll(async () => { const e = await el(page, "t4"); return [e.x, e.y]; }).toEqual([315, 315]);
  await expect.poll(async () => { const n = await nodeOf(app, "t4"); return [n.x, n.y]; }, { timeout: 8000 }).toEqual([315, 315]);
});

test("a token of ¼ lands on one of a cell's sixteen spots", async ({ app, page }, info) => {
  await furnish(app, { board: board() });
  await app.railMode("tokens");
  await look(app, page, [0, 350, 350, 700]);
  // The cell (140, 420): its sixteen spots, each reached once, a little off its middle.
  const spots = new Set();
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const want = [140 + i * 17.5, 420 + j * 17.5];
      await drag(app, page, "q1", want[0] + 8.75 + (i % 2 ? 2 : -2), want[1] + 8.75 + (j % 2 ? -2 : 2));
      await expect.poll(async () => { const e = await el(page, "q1"); return [e.x, e.y]; }).toEqual(want);
      spots.add(want.join(","));
    }
  }
  expect(spots.size).toBe(16);
  // The file holds what moved in whole numbers (decided 2026-10-01, `model.ts`
  // `fromElements`): 192.5 is written 193; its width, unchanged, keeps the
  // file's 17.5. The board keeps the exact place.
  await expect.poll(async () => { const q = await nodeOf(app, "q1"); return [q.x, q.y, q.width, q.verso.token.size]; }, { timeout: 8000 }).toEqual([193, 473, 17.5, 0.25]);
  expect(await el(page, "q1")).toEqual({ x: 192.5, y: 472.5, width: 17.5, height: 17.5 });
  await shoot(page, info, "small-tokens-02-quarter");
});

test("a ¼ token written in whole numbers is shown at its exact spot when the board is opened again, and opening writes nothing", async ({ app, page }) => {
  // The file as an older window wrote it: 18 across, not 17.5.
  const written = board();
  written.nodes = written.nodes.map((n) => (n.id === "q1" ? { ...n, width: 18, height: 18 } : n));
  await furnish(app, { board: written });
  await app.railMode("tokens");
  await expect.poll(() => el(page, "q1")).toEqual({ x: 70, y: 490, width: 17.5, height: 17.5 });
  expect((await nodeOf(app, "q1")).width, "the file still says 18").toBe(18);
  // Moved to the spot (192.5, 472.5): the file takes it in whole numbers.
  await look(app, page, [0, 350, 350, 700]);
  await drag(app, page, "q1", 192.5 + 8.75 + 2, 472.5 + 8.75 - 2);
  await expect.poll(() => el(page, "q1")).toEqual({ x: 192.5, y: 472.5, width: 17.5, height: 17.5 });
  await expect.poll(async () => { const q = await nodeOf(app, "q1"); return [q.x, q.y, q.width, q.height]; }, { timeout: 8000 }).toEqual([193, 473, 18, 18]);
  // Closed and opened again: the file shown at its exact spot, its text unchanged by the open.
  const text = await app.file(PATH);
  const writes = (await app.calls("write_board")).length;
  await app.key("Mod+w");
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect.poll(() => el(page, "q1")).toEqual({ x: 192.5, y: 472.5, width: 17.5, height: 17.5 });
  expect(await app.file(PATH)).toBe(text);
  expect((await app.calls("write_board")).length).toBe(writes);
  // The three of ½ and the token of one cell are where the file has them.
  expect(await el(page, "t2")).toEqual({ x: 210, y: 70, width: 35, height: 35 });
  expect(await el(page, "t1")).toEqual({ x: 70, y: 70, width: 70, height: 70 });
});

test("on a phone: the HUD's −/+ and the dialog's size say ½ and ¼, every control in reach @layout", async ({ app, page }, info) => {
  await furnish(app, { board: board() });
  await app.railMode("tokens");
  await app.hud("t2");
  await page.getByTestId("board-token-panel-menu").click();
  await expect(page.getByTestId("board-token-panel-size")).toHaveText("½ célula");
  const vw = page.viewportSize();
  for (const id of ["board-token-panel-size-less", "board-token-panel-size-more", "board-token-panel-settings"]) {
    const b = await page.getByTestId(id).boundingBox();
    expect(b, id).not.toBeNull();
    expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width + 1 && b.y + b.height <= vw.height + 1, id).toBe(true);
  }
  await shoot(page, info, "small-tokens-03-hud");
  // The dialog's size: ¼, ½, 1 … 8, each said in words; ¼ chosen and applied.
  await page.getByTestId("board-token-panel-settings").click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  const field = page.getByTestId("board-token-size");
  await expect(field).toHaveValue("0.5");
  expect(await field.locator("option").allTextContents()).toEqual(["¼", "½", "1", "2", "3", "4", "5", "6", "7", "8"]);
  await expect(field.locator('option[value="0.25"]')).toHaveAttribute("aria-label", "um quarto de célula");
  const fb = await field.boundingBox();
  expect(fb.x >= 0 && fb.x + fb.width <= vw.width + 1).toBe(true);
  await shoot(page, info, "small-tokens-04-dialog");
  await field.selectOption("0.25");
  await page.getByTestId("board-token-apply").click();
  await expect(dialog).toBeHidden();
  // On the board 17.5 across; in the file, in whole numbers (2026-10-01), 18.
  await expect.poll(async () => { const n = await nodeOf(app, "t2"); return [n.verso.token.size, n.width]; }, { timeout: 8000 }).toEqual([0.25, 18]);
  expect((await el(page, "t2")).width).toBe(17.5);
});
