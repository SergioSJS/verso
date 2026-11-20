// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players annotate inside a scene (ADR 0121 steps T10b and T10c), as the
// server's end-to-end test: a real `verso serve`, a game master and a
// player who edits the board, in their own browsers. She draws a rectangle
// inside the scene with Excalidraw's own tool; the game master's board holds
// it with her account as its author, hers never with one; a change of his
// card is refused and said, never whose it is; the pause refuses her stroke;
// his switch "Players may annotate here" turned off refuses it too; and his
// "Clear the players' annotations" takes hers off her board. A player who
// only sees the board (T10c) draws inside the scene too, never his card;
// outside the scene she changes nothing.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } },
    { id: "mestre", type: "text", text: "a porta do mestre", x: 420, y: 420, width: 200, height: 80 },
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

/** A rectangle drawn inside the scene with Excalidraw's own tool. */
async function drawRectangle(page, at) {
  await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "rectangle" }));
  const p = await page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw canvas.interactive")?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: (x + s.scrollX) * s.zoom.value + r.left, y: (y + s.scrollY) * s.zoom.value + r.top };
  }, at);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 40, { steps: 5 });
  await page.mouse.up();
}

const rectangles = (page) => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().filter((e) => e.type === "rectangle").map((e) => ({ id: e.id, width: Math.round(e.width), by: e.customData?.verso?.by ?? null })) ?? []);

/** One change of the element `id` in the window: moved a little. */
const nudge = (page, id) =>
  page.evaluate((i) => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === i ? { ...e, x: e.x + 30, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)), captureUpdate: "IMMEDIATELY" });
  }, id);

test("a player annotates inside a scene, never the game master's items, and his pause, switch and clearing hold", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `notes-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Anotações ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Anotações ${tag}`, { timeout: 30_000 });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "edit", rows: [] }, secret_name: null } });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(ana.page, folder.id, "Cena");
    await seeBoard(ana.page);
    // Her board at its first zoom (Play hands its own back): the strokes below are drawn in screen pixels.
    await ana.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 50, scrollY: 50, zoom: { value: 1 } } }));

    // She draws in the scene: the game master holds it with an author, she without.
    await drawRectangle(ana.page, [100, 100]);
    // Her stroke as she let it go (the room is sent its last frame a moment later).
    // (About 60: her board's zoom is where Play left it.)
    await expect.poll(async () => (await rectangles(gm)).map((r) => Math.round(r.width / 10) * 10).join(), { timeout: 30_000 }).toBe("60");
    const [held] = await rectangles(gm);
    expect(held.by).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    expect((await rectangles(ana.page))[0].by).toBeNull();

    // His card, changed by her: refused, said, never whose.
    await nudge(ana.page, "mestre");
    await expect(ana.page.locator("#status")).toHaveText("Dentro da cena os jogadores mudam só o que os jogadores puseram.", { timeout: 30_000 });
    await expect.poll(() => gm.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "mestre")?.x)).toBe(420);

    // Paused: her new stroke is refused as paused.
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: true });
    await drawRectangle(ana.page, [100, 300]);
    await expect(ana.page.locator("#status")).toHaveText("O mestre pausou a cena: nada se move agora.", { timeout: 30_000 });
    // Her board takes the room's state back: the stroke she drew while paused goes
    // (a frame of it sent after he goes on would be judged then, and taken).
    await expect.poll(async () => (await rectangles(ana.page)).length, { timeout: 30_000 }).toBe(1);
    expect((await rectangles(gm)).length).toBe(1);
    await invoke(gm, "table_pause_set", { table: "", board: "Cena.canvas", scene: "cena", paused: false });

    // His switch off, in the scene's dialog: refused with T10's words.
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
    await gm.getByTestId("board-scene-bar-settings").click();
    // The bar's Grade opens the grid aligner; the scene's dialog is its "Mais da cena…".
    await gm.getByTestId("board-grid-more").click();
    await gm.getByTestId("board-scene-annotate").uncheck();
    await gm.getByTestId("board-scene-apply").click();
    await expect
      .poll(() => ana.page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "cena")?.customData?.canvas?.verso?.scene?.annotate), { timeout: 30_000 })
      .toBe("off");
    await drawRectangle(ana.page, [300, 100]);
    await expect(ana.page.locator("#status")).toHaveText("Dentro desta cena só o mestre muda algo agora.", { timeout: 30_000 });
    await expect.poll(async () => (await rectangles(ana.page)).length, { timeout: 30_000 }).toBe(1);
    expect((await rectangles(gm)).length).toBe(1);

    // He clears the players' annotations: hers leaves her board.
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
    await gm.getByTestId("board-scene-bar-settings").click();
    // The bar's Grade opens the grid aligner; the scene's dialog is its "Mais da cena…".
    await gm.getByTestId("board-grid-more").click();
    await expect(gm.getByTestId("board-scene-clear")).toHaveText("Limpar 1 anotação dos jogadores");
    await gm.getByTestId("board-scene-clear").click();
    await gm.getByTestId("board-scene-clear-yes").click();
    await expect.poll(async () => (await rectangles(ana.page)).length, { timeout: 30_000 }).toBe(0);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

test("a player who only sees the board annotates inside the scene, and nothing outside it", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `notes-reader-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Anotações ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Anotações ${tag}`, { timeout: 30_000 });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const bia = await account(browser, gm, { email: `bia-${tag}@verso.test`, name: "Bia", password: "a senha da bia", folder: folder.id, role: "reader" });
    opened.push(bia.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(bia.page, folder.id, "Cena");
    await seeBoard(bia.page);
    // Her board at its first zoom (Play hands its own back): the strokes below are drawn in screen pixels.
    await bia.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 50, scrollY: 50, zoom: { value: 1 } } }));
    // Her board draws (the switch is on), though she only sees it.
    await expect.poll(() => bia.page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled), { timeout: 30_000 }).toBe(false);

    // Inside the scene, with Excalidraw's own tool: the game master holds it, with her as its author.
    await drawRectangle(bia.page, [100, 100]);
    // Its size as her board's zoom made it (about 60).
    await expect.poll(async () => (await rectangles(gm)).filter((r) => Math.abs(r.width - 60) <= 4).length, { timeout: 30_000 }).toBe(1);
    expect((await rectangles(gm))[0].by).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    // His card: refused, said, his still.
    await nudge(bia.page, "mestre");
    await expect(bia.page.locator("#status")).toHaveText("Dentro da cena os jogadores mudam só o que os jogadores puseram.", { timeout: 30_000 });
    await expect.poll(() => gm.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "mestre")?.x)).toBe(420);
    // Outside the scene: never sent, gone from her board, said.
    await drawRectangle(bia.page, [800, 100]);
    await expect(bia.page.locator("#status")).toHaveText("Você só vê este quadro: fora de uma cena onde os jogadores podem anotar, você não muda nada.", { timeout: 30_000 });
    await expect.poll(async () => (await rectangles(bia.page)).length, { timeout: 30_000 }).toBe(1);
    expect((await rectangles(gm)).length).toBe(1);
    // His switch off: her board is read-only again.
    await gm.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { cena: true } } }));
    await gm.getByTestId("board-scene-bar-settings").click();
    // The bar's Grade opens the grid aligner; the scene's dialog is its "Mais da cena…".
    await gm.getByTestId("board-grid-more").click();
    await gm.getByTestId("board-scene-annotate").uncheck();
    await gm.getByTestId("board-scene-apply").click();
    await expect.poll(() => bia.page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled), { timeout: 30_000 }).toBe(true);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
