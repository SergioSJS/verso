// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Several tokens at once in Tokens mode (the play test of 2026-12-22): Shift
// + a click adds one, Shift + a drag on the map takes those in its box, a
// drag of one of them moves them all as they stood, one step of the
// history, and the right click's menu acts on all. And what lies beside:
// a token pasted where the pointer is, "Duplicar", the states and the
// number of the hit points typed.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, shoot } from "./board-rail-kit.mjs";

const PATH = "Mundo/Cena.canvas";
const read = async (app) => JSON.parse(await app.file(PATH)).nodes;
const at = async (app, ...ids) => {
  const nodes = await read(app);
  return ids.map((id) => {
    const n = nodes.find((x) => x.id === id);
    return n ? [n.x, n.y] : null;
  });
};
const token = (page, id) => page.locator(`[data-testid="board-token"][data-token="${id}"]`);
const middle = async (page, id) => {
  const b = await token(page, id).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, cell: b.width };
};
/** Three in the heroine's room. */
const three = () => {
  const b = boardOf();
  const t = (id, x, y, name) => ({ id, type: "file", file: "Mundo/Heroina.md", x, y, width: 70, height: 70, verso: { token: { size: 1, name } } });
  b.nodes.splice(3, 0, t("t3", 350, 280, "Lobo"), t("t4", 280, 350, "Urso"));
  return b;
};
const mouse = (info) => test.skip(Boolean(info.project.use.hasTouch), "Shift and the right button are a mouse's");

test.describe("several tokens at once", () => {
  test("Shift + a click adds, a drag moves them as they stood, one undo brings them back", async ({ app, page }, info) => {
    mouse(info);
    await furnish(app, { solo: true, board: three() });
    const a = await middle(page, "t1");
    const b = await middle(page, "t3");
    await page.mouse.click(a.x, a.y);
    await page.keyboard.down("Shift");
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up("Shift");
    await expect(token(page, "t1")).toHaveClass(/is-selected/);
    await expect(token(page, "t3")).toHaveClass(/is-selected/);
    await expect(token(page, "t4")).not.toHaveClass(/is-selected/);
    await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y - a.cell, { steps: 4 });
    await page.mouse.move(a.x, a.y - 2 * a.cell, { steps: 4 });
    await expect(page.getByTestId("board-tokens-mate")).toHaveCount(1);
    await shoot(page, info, "group-drag");
    await page.mouse.up();
    await expect.poll(() => at(app, "t1", "t3", "t4")).toEqual([[280, 140], [350, 140], [280, 350]]);
    await expect(token(page, "t1")).toHaveClass(/is-selected/);
    await expect(token(page, "t3")).toHaveClass(/is-selected/);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => at(app, "t1", "t3", "t4")).toEqual([[280, 280], [350, 280], [280, 350]]);
    // Esc lets them all go.
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="board-token"].is-selected')).toHaveCount(0);
  });

  test("Shift + a drag on the map takes those in its box; the menu hides, duplicates and removes them", async ({ app, page }, info) => {
    mouse(info);
    await furnish(app, { board: three() });
    const a = await middle(page, "t1");
    await page.keyboard.down("Shift");
    await page.mouse.move(a.x - a.cell, a.y - a.cell);
    await page.mouse.down();
    await page.mouse.move(a.x + a.cell, a.y, { steps: 3 });
    await page.mouse.move(a.x + 1.4 * a.cell, a.y + 1.4 * a.cell, { steps: 3 });
    await expect(page.getByTestId("board-tokens-box")).toBeVisible();
    await shoot(page, info, "group-box");
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await expect(page.locator('[data-testid="board-token"].is-selected')).toHaveCount(3);
    await page.mouse.click(a.x, a.y, { button: "right" });
    const menu = page.getByTestId("board-empty-menu");
    await expect(menu).toBeVisible();
    await expect(menu).toContainText("3");
    await shoot(page, info, "group-menu");
    await page.getByTestId("board-empty-menu-group-hide").click();
    await expect.poll(async () => (await read(app)).filter((n) => n.verso?.token && n.verso.secret === true).length).toBe(3);
    await page.mouse.click(a.x, a.y, { button: "right" });
    await page.getByTestId("board-empty-menu-group-copy").click();
    await expect.poll(async () => (await read(app)).filter((n) => n.verso?.token).length).toBe(6);
    const spots = (await read(app)).filter((n) => n.verso?.token).map((n) => `${n.x},${n.y}`);
    expect(new Set(spots).size).toBe(6);
    // The copies are the ones selected now: the menu on one of the first is
    // that token's own.
    await page.mouse.click(a.x, a.y, { button: "right" });
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
  });

  const select = (page, ...ids) => page.evaluate((l) => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: Object.fromEntries(l.map((id) => [id, true])) } }), ids);

  // It opened by a mouse's right click alone: a finger, which can pick
  // several by holding each, and the keyboard had no way to it.
  test("@layout a finger's tap on one of them, or the menu key, opens the same menu", async ({ app, page }, info) => {
    const touch = Boolean(info.project.use.hasTouch);
    await furnish(app, { board: three() });
    await select(page, "t1", "t3");
    const picked = page.locator('[data-testid="board-token"].is-selected');
    await expect(picked).toHaveCount(2);
    const menu = page.getByRole("menu", { name: "Tokens selecionados" });
    const a = await middle(page, "t3");
    if (touch) await page.touchscreen.tap(a.x, a.y);
    else {
      await page.locator('[data-testid="board-tokens-mode"]').first().focus();
      await page.keyboard.press("Shift+F10");
    }
    await expect(menu).toBeVisible();
    await page.waitForTimeout(400);
    await expect(menu, "its own lift does not close it, nor press a line").toBeVisible();
    await shoot(page, info, "group-menu-other-ways");
    await expect(picked).toHaveCount(2);
    if (touch) for (const b of await menu.getByRole("menuitem").all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const line = page.getByTestId("board-empty-menu-group-hide");
    if (touch) await line.tap();
    else await line.click();
    await expect.poll(async () => (await read(app)).filter((n) => n.verso?.token && n.verso.secret === true).map((n) => n.id)).toEqual(["t1", "t3"]);
    // One alone: its own buttons, as before.
    await select(page, "t3");
    await expect(picked).toHaveCount(1);
    if (touch) await page.touchscreen.tap(a.x, a.y);
    else {
      await page.locator('[data-testid="board-tokens-mode"]').first().focus();
      await page.keyboard.press("Shift+F10");
    }
    await expect(page.getByTestId("board-token-panel")).toBeVisible();
  });

  test("tokens pasted stand under the pointer, each on a free cell, one undo away", async ({ app, page }, info) => {
    mouse(info);
    await furnish(app, { solo: true, board: three() });
    const a = await middle(page, "t1");
    await page.mouse.click(a.x, a.y);
    const text = await page.evaluate(() => JSON.stringify({ type: "excalidraw/clipboard", elements: window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.id === "t1"), files: {} }));
    await page.mouse.move(a.x + a.cell * 0.2, a.y - 2 * a.cell);
    await page.evaluate((t) => {
      const d = new DataTransfer();
      d.setData("text/plain", t);
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    }, text);
    const others = async () => (await read(app)).filter((n) => n.verso?.token && !["t1", "t3", "t4"].includes(n.id)).map((n) => [n.x, n.y]);
    await expect.poll(others).toEqual([[280, 140]]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(others).toEqual([]);
  });

  test("two boards side by side, the keyboard on neither: tokens pasted go to the one under the pointer alone", async ({ app, page }, info) => {
    mouse(info);
    await page.setViewportSize({ width: 1440, height: 900 });
    await furnish(app, { solo: true, board: three() });
    const text = await page.evaluate(() => JSON.stringify({ type: "excalidraw/clipboard", elements: window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.id === "t1"), files: {} }));
    const OTHER = "Mundo/Outra.canvas";
    await app.writeOutside(OTHER, await app.file(PATH));
    await app.folderChanged([OTHER], true);
    await app.command("Dividir à direita");
    await expect(page.locator(".pane")).toHaveCount(2);
    await app.quickOpen("Outra");
    await expect(page.locator(".board-canvas:visible")).toHaveCount(2);
    await expect(page.getByTestId("board-rail").filter({ visible: true })).toHaveCount(2);
    await app.settledView();
    const count = async (path) => JSON.parse(await app.file(path)).nodes.filter((n) => n.verso?.token).length;
    for (const [i, want] of [[1, [3, 4]], [0, [4, 4]]]) {
      const b = await page.locator(".pane").nth(i).locator(".board-canvas").boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.evaluate((t) => {
        document.activeElement?.blur?.();
        const d = new DataTransfer();
        d.setData("text/plain", t);
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
      }, text);
      await expect.poll(async () => [await count(PATH), await count(OTHER)]).toEqual(want);
      await page.waitForTimeout(1500);
      expect([await count(PATH), await count(OTHER)]).toEqual(want);
    }
  });
});

test.describe("a token's states and hit points", () => {
  test("@layout the number is typed; at 0 the skull is one press away; a state is drawn on the token and kept in the board", async ({ app, page }, info) => {
    await furnish(app, { solo: true });
    await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n\n```statblock\nlayout: cairn-monster\nname: Heroína\nhp: 12\nhp_current: 12\n```\n");
    await app.folderChanged(["Mundo/Heroina.md"]);
    await app.hud("t1");
    const value = page.getByTestId("board-token-panel-value");
    await expect(value).toContainText("12 / 12");
    await value.click();
    await page.getByTestId("board-token-panel-field").fill("-9");
    await page.keyboard.press("Enter");
    // What the folder's watcher says once the note is written.
    const written = async (hp) => {
      await expect.poll(async () => (await app.file("Mundo/Heroina.md")).includes(`hp_current: ${hp}\n`)).toBe(true);
      await app.folderChanged(["Mundo/Heroina.md"]);
    };
    await written(3);
    await expect(value).toContainText("3 / 12");
    await value.click();
    await page.getByTestId("board-token-panel-field").fill("3");
    await page.getByTestId("board-token-panel-less").click();
    await written(0);
    await expect(value).toContainText("0 / 12");
    await page.getByTestId("board-token-panel-dead").click();
    await expect.poll(async () => (await read(app)).find((n) => n.id === "t1").verso.token.marks).toEqual(["dead"]);
    await expect(token(page, "t1")).toHaveAttribute("data-marks", "dead");
    await page.getByTestId("board-token-panel-menu").click();
    await page.getByTestId("board-token-panel-states").click();
    await shoot(page, info, "token-states-menu");
    await page.getByTestId("board-token-panel-state-prone").click();
    await expect.poll(async () => (await read(app)).find((n) => n.id === "t1").verso.token.marks).toEqual(["dead", "prone"]);
    await page.keyboard.press("Escape");
    await shoot(page, info, "token-states");
  });

  test("@layout a torch is one choice of the token's menu, and taken away by another (2026-12-22)", async ({ app, page }, info) => {
    await furnish(app, { solo: true });
    const light = async () => (await read(app)).find((n) => n.id === "t1").verso.token.light;
    const c = await middle(page, "t1");
    if (info.project.use.hasTouch) {
      await page.touchscreen.tap(c.x, c.y);
      await page.waitForTimeout(500);
      await page.touchscreen.tap(c.x, c.y);
    } else await page.mouse.click(c.x, c.y, { button: "right" });
    await page.getByTestId("board-token-panel-menu").click();
    await page.getByTestId("board-token-panel-light").click();
    const menu = page.getByTestId("board-token-panel-menu-list");
    await expect(page.getByTestId("board-token-panel-light-none")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("board-token-panel-light-torch")).toContainText("6 / 12 m");
    await page.getByTestId("board-token-panel-light-torch").click();
    await expect.poll(light).toEqual({ flicker: true, bright: 6, dim: 12 });
    await expect(page.getByTestId("board-token-panel-light-torch")).toHaveAttribute("aria-checked", "true");
    // By day a light shows nothing: said, not left to be wondered at.
    await expect(menu).toContainText("A cena está clara");
    await shoot(page, info, "token-light");
    await page.getByTestId("board-token-panel-light-none").click();
    await expect.poll(light).toBeUndefined();
  });

  test("the size's − and + stay under the pointer while the token grows", async ({ app, page }, info) => {
    mouse(info);
    await furnish(app, { solo: true });
    const a = await middle(page, "t1");
    await page.mouse.click(a.x, a.y, { button: "right" });
    await page.getByTestId("board-token-panel-menu").click();
    const more = page.getByTestId("board-token-panel-size-more");
    const was = await more.boundingBox();
    await page.mouse.click(was.x + was.width / 2, was.y + was.height / 2);
    await page.mouse.click(was.x + was.width / 2, was.y + was.height / 2);
    await expect.poll(async () => (await read(app)).find((n) => n.id === "t1").verso.token.size).toBe(3);
  });
});
