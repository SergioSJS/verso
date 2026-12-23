// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Hiding things from the players (ADR 0121 step T5), as lesson 20's "Hiding
// from the players" teaches it: a drawn element is hidden from the
// selection's button and the right-click menu, shown with a lock and a
// dashed outline; the "New items hidden" mode makes what the game master
// places born hidden, in the very write that first carries it, and is
// remembered per board on the device; "Show everything hidden" asks first,
// with a count. At a phone's size (390 x 844) the same is the ⋯ sheet's.

import { test, expect } from "./fixtures.mjs";
import { furnish } from "./board-rail-kit.mjs";

const BOARD = "Mesa.canvas";
const CARD = { id: "nota", type: "text", text: "Goblin", x: 0, y: 0, width: 200, height: 80 };
const canvas = (...nodes) => `{\n\t"nodes":[\n${nodes.map((n) => `\t\t${JSON.stringify(n)}`).join(",\n")}\n\t],\n\t"edges":[]\n}`;

async function openBoard(app) {
  await app.open("?side=server");
  await app.writeOutside(BOARD, canvas(CARD));
  await app.folderChanged([BOARD], true);
  await expect(app.page.locator("#notes")).toContainText(BOARD);
  await app.quickOpen("Mesa");
  await app.boardReady();
}

/** The ids of the scene's elements that carry the flag, on any of the two places. */
const flagged = (page) =>
  page.evaluate(() =>
    window.__VERSO_TEST__.board
      .getSceneElements()
      .filter((e) => e.customData?.verso?.secret || e.customData?.canvas?.verso?.secret)
      .map((e) => e.id),
  );

/** A rectangle drawn with the tool, away from the card; its id. */
async function draw(app, page, at = [400, 300]) {
  const before = new Set((await app.scene()).map((e) => e.id));
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.click(box.x + 120, box.y + box.height / 2 + 100);
  await page.keyboard.press("r");
  const a = await app.toPage(at[0], at[1]);
  const b = await app.toPage(at[0] + 160, at[1] + 90);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  const made = (await app.scene()).find((e) => e.type === "rectangle" && !before.has(e.id));
  expect(made).toBeTruthy();
  return made.id;
}

/** The text card's prompt, filled and saved. */
async function fillPrompt(page, text) {
  const field = page.locator(".prompt-field");
  await expect(field).toBeVisible();
  await field.fill(text);
  await page.locator(".prompt-box button.save").click();
}

/** Every board the window wrote: the drawn elements each carried. */
const writes = async (app) => (await app.calls("write_board")).map((a) => JSON.parse(a.json));
const drawing = (json) => json.verso?.drawing ?? [];
const secret = (e) => Boolean(e.customData?.verso?.secret);

test.describe("on a desktop", () => {
  test("the selection's button hides a drawn element, shows its lock, and takes it back", async ({ app, page }) => {
    await openBoard(app);
    const id = await draw(app, page);
    await app.select(id);
    const hide = page.getByTestId("board-tool-hide");
    await expect(hide).toHaveAttribute("aria-pressed", "false");
    await hide.click();
    await expect(hide).toHaveAttribute("aria-pressed", "true");
    expect(await flagged(page)).toEqual([id]);
    // A lock and an outline, not colour alone, with words for a screen reader.
    const mark = page.locator(`.board-hidden-mark[data-id="${id}"]`);
    await expect(mark).toBeVisible();
    await expect(mark.locator(".sr-only")).toHaveText("Escondido dos jogadores: desenho");
    expect(await mark.evaluate((m) => getComputedStyle(m).borderStyle)).toBe("dashed");
    await expect.poll(async () => drawing((await writes(app)).at(-1) ?? {}).some(secret)).toBe(true);
    await hide.click();
    await expect(hide).toHaveAttribute("aria-pressed", "false");
    expect(await flagged(page)).toEqual([]);
    await expect(mark).toHaveCount(0);
    await expect.poll(async () => drawing((await writes(app)).at(-1) ?? {}).some(secret)).toBe(false);
  });

  test("the keyboard reaches the button and the mode: Enter and Space press them", async ({ app, page }) => {
    await openBoard(app);
    const id = await draw(app, page);
    await app.select(id);
    await page.getByTestId("board-tool-hide").focus();
    await page.keyboard.press("Enter");
    expect(await flagged(page)).toEqual([id]);
    await page.keyboard.press("Space");
    expect(await flagged(page)).toEqual([]);
    const mode = page.getByTestId("board-tool-new-hidden");
    await mode.focus();
    await page.keyboard.press("Space");
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(mode).toHaveAttribute("aria-pressed", "false");
  });

  test("the right-click menu has the item, checked while hidden", async ({ app, page }) => {
    await openBoard(app);
    const id = await draw(app, page);
    // On the left edge: an unfilled rectangle is not hit in its middle.
    const shape = (await app.scene()).find((e) => e.id === id);
    const at = await app.toPage(shape.x, shape.y + shape.height / 2);
    await page.mouse.click(at.x, at.y);
    await page.mouse.click(at.x, at.y, { button: "right" });
    const item = page.getByTestId("board-menu-hide");
    await expect(item).toBeVisible();
    await expect(item).toContainText("Esconder dos jogadores");
    await item.click();
    await expect(page.locator(".board-canvas .context-menu")).toHaveCount(0);
    expect(await flagged(page)).toEqual([id]);
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(page.getByTestId("board-menu-hide")).toContainText("Mostrar aos jogadores");
    await expect(page.getByTestId("board-menu-hide").locator("button")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("board-menu-hide").click();
    expect(await flagged(page)).toEqual([]);
  });

  test("New items hidden: off by default, on shows pressed; what is placed is born hidden in its first write; remembered per board", async ({ app, page }) => {
    await openBoard(app);
    const mode = page.getByTestId("board-tool-new-hidden");
    await expect(mode).toHaveAttribute("aria-pressed", "false");
    // Off: a drawing placed is not hidden.
    const plain = await draw(app, page, [400, 300]);
    expect(await flagged(page)).toEqual([]);
    await mode.click();
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await expect(mode).toHaveClass(/is-on/);
    const born = await draw(app, page, [650, 300]);
    await expect.poll(() => flagged(page)).toEqual([born]);
    // A card put on it is born hidden too (a text card, by the toolbar's verb).
    await app.boardVerb("text", "board-tool-textcard");
    await fillPrompt(page, "Um cartão novo");
    await expect.poll(async () => (await flagged(page)).length).toBe(2);
    // Never a write that carried the new drawing without the flag; the
    // first write that has it already says so; the older one stays plain.
    await expect.poll(async () => drawing((await writes(app)).at(-1) ?? {}).length).toBe(2);
    for (const json of await writes(app)) {
      for (const e of drawing(json)) if (e.id === born) expect(secret(e), "a write carried the new drawing un-hidden").toBe(true);
      for (const e of drawing(json)) if (e.id === plain) expect(secret(e)).toBe(false);
    }
    // Not written to the file: the mode is the window's, kept on the device.
    expect(await app.file(BOARD)).not.toContain("new-hidden");
    expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes("new-hidden")))).toBe(true);
    // Closed and opened again: still on, and still visible in the toolbar.
    await app.key("Mod+w");
    await app.quickOpen("Mesa");
    await app.boardReady();
    await expect(page.getByTestId("board-tool-new-hidden")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("board-tool-new-hidden").click();
    await expect(page.getByTestId("board-tool-new-hidden")).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes("new-hidden")))).toBe(false);
  });

  test("Show everything hidden asks first, with how many, and shows them all", async ({ app, page }) => {
    await openBoard(app);
    await expect(page.getByTestId("board-tool-show-hidden")).toHaveCount(0);
    const a = await draw(app, page, [400, 300]);
    const b = await draw(app, page, [650, 300]);
    await app.select(a, b);
    await page.getByTestId("board-tool-hide").click();
    expect((await flagged(page)).sort()).toEqual([a, b].sort());
    const all = page.getByTestId("board-tool-show-hidden");
    await expect(all).toBeVisible();
    await all.click();
    const ask = page.getByTestId("board-hidden-ask");
    await expect(ask).toContainText("Mostrar aos jogadores 2 itens escondidos?");
    // Cancelled: nothing changes, the way back is the Escape key.
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    expect((await flagged(page)).length).toBe(2);
    await all.click();
    await page.getByTestId("board-hidden-ask-yes").click();
    await expect(ask).toHaveCount(0);
    expect(await flagged(page)).toEqual([]);
    await expect(page.locator(".board-hidden-mark")).toHaveCount(0);
    await expect(page.getByTestId("board-tool-show-hidden")).toHaveCount(0);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("New items hidden and Show everything hidden are the ⋯ sheet's; the toggle's state stays on the canvas", async ({ app, page }) => {
    await openBoard(app);
    await page.locator(".pane.focused .phone-title").click();
    const verb = page.locator('.phone-sheet-board [data-verb="new-hidden"]');
    await expect(verb).toBeVisible();
    await expect(verb).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('.phone-sheet-board [data-verb="show-hidden"]')).toHaveCount(0);
    await verb.click();
    // The state is on the canvas while on, so it is never forgotten.
    const mode = page.getByTestId("board-tool-new-hidden");
    await expect(mode).toBeVisible();
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    const box = await mode.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(32);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // What is placed is born hidden.
    await app.boardVerb("text", "board-tool-textcard");
    await fillPrompt(page, "Um cartão novo");
    await expect.poll(async () => (await flagged(page)).length).toBe(1);
    // Show everything hidden: in the sheet now, asks first, and works by touch.
    await page.locator(".pane.focused .phone-title").click();
    const all = page.locator('.phone-sheet-board [data-verb="show-hidden"]');
    await expect(all).toBeVisible();
    await all.click();
    const ask = page.getByTestId("board-hidden-ask");
    await expect(ask).toContainText("Mostrar aos jogadores 1 item escondido?");
    const yes = await page.getByTestId("board-hidden-ask-yes").boundingBox();
    expect(yes.height).toBeGreaterThanOrEqual(40);
    await page.getByTestId("board-hidden-ask-yes").tap();
    await expect.poll(() => flagged(page)).toEqual([]);
    // The mode is still on; its way back is the canvas button.
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await mode.tap();
    await expect(page.getByTestId("board-tool-new-hidden")).toHaveCount(0);
  });
});

// Hiding from the players is of who runs the table: the server refuses it
// from anyone else, so a player who may edit the board is offered none of it
// (found in the live round of 2026-12-23).
for (const seat of ["owner", "player"]) {
  test(`at a table, ${seat === "owner" ? "who runs it has" : "a player who edits the board is not offered"} what hides from the players`, async ({ app, page }) => {
    const runs = seat === "owner";
    await furnish(app, { seat });
    // The board is the whole table's to edit.
    await page.evaluate(() => {
      window.__harness.campaign.sets.set("Mundo/Cena.canvas", { whole: "edit", rows: new Map() });
      window.__harness.emit("access-changed", { paths: ["Mundo/Cena.canvas"] });
    });
    const draw = page.getByTestId("board-rail-draw");
    await expect(draw).toBeEnabled();
    await draw.click();
    await expect(draw).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("board-tool-new-hidden")).toHaveCount(runs ? 1 : 0);
    // A drawn element selected: its button, and the right-click menu's item.
    const id = await page.evaluate(() => {
      const board = window.__VERSO_TEST__.board;
      const one = { id: "risco", type: "rectangle", x: -400, y: -300, width: 160, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "#ffc9c9", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false };
      const z = board.getAppState().zoom.value;
      board.updateScene({ elements: [...board.getSceneElementsIncludingDeleted(), one], appState: { selectedElementIds: { risco: true }, scrollX: 400 / z + 300, scrollY: 400 / z + 200 } });
      return one.id;
    });
    await expect(page.getByTestId("board-tool-hide")).toHaveCount(runs ? 1 : 0);
    const at = await app.centerOf(id);
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(page.locator(".context-menu")).toBeVisible();
    await expect(page.getByTestId("board-menu-hide")).toHaveCount(runs ? 1 : 0);
  });
}
