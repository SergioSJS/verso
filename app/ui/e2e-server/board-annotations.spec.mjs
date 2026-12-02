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
// only sees the board (T10c) draws inside the scene too, in her reduced
// Desenho (pen, marker, eraser; ADR 0124 fork 3, 2026-11-20): outside the
// scene she changes nothing, and her eraser takes only her own strokes.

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
  // A player lands in Tokens mode (ADR 0124): she draws in Desenho.
  const rail = page.getByTestId("board-rail");
  if ((await rail.count()) > 0 && (await rail.getAttribute("data-mode")) !== "draw") {
    await page.getByTestId("board-rail-draw").click();
    await expect(rail).toHaveAttribute("data-mode", "draw");
  }
  await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "rectangle" }));
  // The point in her view, whatever her landing's camera: 200 px in.
  await page.evaluate(([x, y]) => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 1 }, scrollX: 200 - x, scrollY: 200 - y } }), at);
  await page.waitForTimeout(100);
  const p = await page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw canvas.interactive")?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: (x + s.scrollX) * s.zoom.value + r.left, y: (y + s.scrollY) * s.zoom.value + r.top, z: s.zoom.value };
  }, at);
  // 60 × 40 of the board, whatever her landing's zoom.
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 60 * p.z, p.y + 40 * p.z, { steps: 5 });
  await page.mouse.up();
}

const rectangles = (page) => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().filter((e) => e.type === "rectangle").map((e) => ({ id: e.id, width: Math.round(e.width), by: e.customData?.verso?.by ?? null })) ?? []);

const strokes = (page) => page.evaluate(() => window.__VERSO_TEST__?.board?.getSceneElements().filter((e) => e.type === "freedraw").map((e) => ({ id: e.id, x: Math.round(e.x), y: Math.round(e.y), by: e.customData?.verso?.by ?? null })) ?? []);

/** The page point of a board point on `page`. */
const pageAt = (page, at) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw canvas.interactive")?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: (x + s.scrollX) * s.zoom.value + r.left, y: (y + s.scrollY) * s.zoom.value + r.top, z: s.zoom.value };
  }, at);

/** A drag of the mouse on `page` from a board point, `dx`, `dy` board units. */
async function drag(page, at, dx, dy) {
  const p = await pageAt(page, at);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx * p.z, p.y + dy * p.z, { steps: 8 });
  await page.mouse.up();
}

/** One change of the element `id` in the window: moved a little. */
const nudge = (page, id) =>
  page.evaluate((i) => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === i ? { ...e, x: e.x + 30, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)), captureUpdate: "IMMEDIATELY" });
  }, id);

test("a player annotates inside a scene, never the game master's items, and his pause, switch and clearing hold", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `notes-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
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
    // Her board at zoom 1 (her landing put the camera on her token).
    await ana.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 50, scrollY: 50, zoom: { value: 1 } } }));

    // She draws in the scene: the game master holds it with an author, she without.
    await drawRectangle(ana.page, [100, 100]);
    // Her stroke as she let it go (the room is sent its last frame a moment later).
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
    // The scene's dialog: the chip's Ajustes da cena… (ADR 0124 item 10).
    await gm.getByTestId("board-scene-bar-scene").click();
    await gm.getByTestId("board-scene-bar-scene-settings").click();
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
    // The scene's dialog: the chip's Ajustes da cena… (ADR 0124 item 10).
    await gm.getByTestId("board-scene-bar-scene").click();
    await gm.getByTestId("board-scene-bar-scene-settings").click();
    await expect(gm.getByTestId("board-scene-clear")).toHaveText("Limpar 1 anotação dos jogadores");
    await gm.getByTestId("board-scene-clear").click();
    await gm.getByTestId("board-scene-clear-yes").click();
    await expect.poll(async () => (await rectangles(ana.page)).length, { timeout: 30_000 }).toBe(0);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});

test("a player who only sees the board draws in her Desenho (pen, marker, eraser) inside the scene, nothing outside it, and erases only her own strokes, after a reload too", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(300_000);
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
    const caio = await account(browser, gm, { email: `caio-${tag}@verso.test`, name: "Caio", password: "a senha do caio", folder: folder.id, role: "reader" });
    opened.push(caio.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
    await openBoard(gm, folder.id, "Cena");
    await openBoard(bia.page, folder.id, "Cena");
    await seeBoard(bia.page);
    const b = bia.page;
    // Her board at zoom 1 (her landing put the camera on her token).
    await b.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 50, scrollY: 50, zoom: { value: 1 } } }));
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled), { timeout: 30_000 }).toBe(false);

    // Her rail: Tokens · Desenho · Medir · Notas, the same order as a player's.
    const rail = b.getByTestId("board-rail");
    expect(await rail.locator(".board-rail-btn[data-mode]").evaluateAll((xs) => xs.map((x) => x.dataset.mode))).toEqual(["tokens", "draw", "measure", "notes"]);
    // The first time's help line, put away (it lies over the scene's top).
    const help = b.getByRole("button", { name: "Entendi" });
    if (await help.count()) await help.click();
    await b.getByTestId("board-rail-draw").click();
    await expect(rail).toHaveAttribute("data-mode", "draw");
    // Her Desenho: the pen, the marker, the eraser; Excalidraw's toolbar and its shape panel hidden.
    for (const t of ["pen", "marker", "eraser"]) await expect(b.getByTestId(`board-rail-reader-${t}`)).toBeVisible();
    await expect(b.locator(".App-menu_top .shapes-section").first()).toBeHidden();
    for (const sel of [".selected-shape-actions", ".compact-shape-actions"]) for (const el of await b.locator(sel).all()) await expect(el).toBeHidden();
    await expect(b.getByTestId("board-rail-reader-pen")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");
    // Any other of Excalidraw's tools is taken back to hers.
    await b.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "rectangle" }));
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");
    await b.keyboard.press("r");
    expect(await b.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");

    // Inside the scene, with her pen: the game master holds it, with her as its author.
    await drag(b, [100, 400], 80, 40);
    await expect.poll(async () => (await strokes(gm)).length, { timeout: 30_000 }).toBe(1);
    const hers = (await strokes(gm))[0];
    expect(hers.by).toMatch(/^[A-Za-z0-9_-]{8,}$/);
    // Outside the scene: never sent, gone from her board, said.
    await drag(b, [800, 400], 80, 40);
    await expect(b.locator("#status")).toHaveText("Você só vê este quadro: fora de uma cena onde os jogadores podem anotar, você não muda nada.", { timeout: 30_000 });
    await expect.poll(async () => (await strokes(b)).length, { timeout: 30_000 }).toBe(1);
    expect((await strokes(gm)).length).toBe(1);

    // Caio's stroke, inside the scene (put on his board as Excalidraw would).
    await openBoard(caio.page, folder.id, "Cena");
    await caio.page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const s = { id: "caio-traco", type: "freedraw", x: 100, y: 600, width: 80, height: 40, points: [[0, 0], [40, 20], [80, 40]], pressures: [], simulatePressure: true, lastCommittedPoint: [80, 40], angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 9, version: 2, versionNonce: 13, index: null, isDeleted: false, boundElements: null, updated: Date.now(), link: null, locked: false };
      a.updateScene({ elements: [...a.getSceneElementsIncludingDeleted(), s], captureUpdate: "IMMEDIATELY" });
    });
    await expect.poll(async () => (await strokes(gm)).length, { timeout: 30_000 }).toBe(2);
    await expect.poll(async () => (await strokes(b)).length, { timeout: 30_000 }).toBe(2);
    // Her eraser over Caio's: it stays, on the game master's board and back on hers.
    await b.getByTestId("board-rail-reader-eraser").click();
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("eraser");
    await drag(b, [140, 600], 0, 40);
    await b.waitForTimeout(1500);
    expect((await strokes(gm)).map((x) => x.id)).toContain("caio-traco");
    await expect.poll(async () => (await strokes(b)).map((x) => x.id), { timeout: 30_000 }).toContain("caio-traco");
    // Over her own, after a reload (ADR 0124 fork 3, 2026-11-21): her
    // window knows it is hers from her shadow (`mine`), never whose Caio's
    // is; it goes, for the game master too.
    await b.reload();
    await openBoard(b, folder.id, "Cena");
    await seeBoard(b);
    await b.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: 50, scrollY: 50, zoom: { value: 1 } } }));
    expect(await b.evaluate(() => JSON.stringify(window.__VERSO_TEST__.board.getSceneElements()))).not.toContain('"by"');
    await b.getByTestId("board-rail-draw").click();
    await b.getByTestId("board-rail-reader-eraser").click();
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("eraser");
    await drag(b, [140, 400], 0, 40);
    await expect.poll(async () => (await strokes(gm)).map((x) => x.id), { timeout: 30_000 }).toEqual(["caio-traco"]);

    // His switch off: her board is read-only again, her Desenho dimmed in its place.
    await gm.getByTestId("board-scene-bar-scene").click();
    await gm.getByTestId("board-scene-bar-scene-settings").click();
    await gm.getByTestId("board-scene-annotate").uncheck();
    await gm.getByTestId("board-scene-apply").click();
    await expect.poll(() => b.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled), { timeout: 30_000 }).toBe(true);
    await expect(b.getByTestId("board-rail-draw")).toHaveAttribute("aria-disabled", "true");
    await expect(rail).toHaveAttribute("data-mode", "tokens");
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
