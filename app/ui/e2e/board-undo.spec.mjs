// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// ⌘Z (Ctrl+Z off a Mac) on a board, as the maintainer decided it on
// 2026-11-19 ("ctrl+z deveria desfazer movimento de token também, mesmo no
// modo Jogar"), against the harness: each window takes back its own token
// moves, on the board (in Tokens mode and in Desenho; Jogar went with ADR
// 0124 R7), among the board's own steps, in one
// order; a drag with its snap is one step; a move whose token another
// person moved since is never taken back (no square nobody chose); ⌘Z works
// with the focus left on the page (after a dialog or a blur) and under the
// tools (Paredes, Névoa, Teleporte), which stay open; a scene made is one
// step; a token removed just after an undo is said removed, with its
// Desfazer, not "Desfeito". The audit of the code before
// (~/.cache/verso-kit/scene-copy-undo-2026-11-19.md) saw each of these
// fail: the comments on the assertions name which.
// The room's half (a player's undo judged by the server, a door shut since,
// a teleport's undo) is e2e-server/board-undo.spec.mjs.

import { test, expect } from "./fixtures.mjs";

const UNDO = "ControlOrMeta+z";
const REDO = "ControlOrMeta+Shift+z";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";
const cena = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const tok = (dir, id, note, x, y) => ({ id, type: "file", file: `${dir}${note}.md`, x, y, width: 70, height: 70, verso: { token: { size: 1, name: note } } });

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

async function openBoard(app, nodes, notes = [], extra = []) {
  for (const n of notes) await app.writeOutside(n, NOTE);
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, ...extra, "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The board with one token (t1 at 140,140) in a scene, in folder `dir`. */
const heroBoard = (app, dir = "", more = []) => openBoard(app, [cena(), tok(dir, "t1", "Heroina", 140, 140), ...more.map((m) => tok(dir, ...m))], [`${dir}Heroina.md`, ...more.map((m) => `${dir}${m[1]}.md`)]);

/** Where a token stands on the board now. */
const at = (page, id = "t1") =>
  page.evaluate((i) => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
    return e ? [e.x, e.y] : null;
  }, id);
const live = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === i), id);

/** Elements selected on the board, once its state holds them: a selection
 *  set from outside (`updateScene`) is Excalidraw's only at its next render,
 *  and a key pressed before it found nothing selected (the arrow lost, the
 *  token left where it stood: 2026-11-26, WebKit under load). */
async function pick(app, page, ...ids) {
  await app.select(...ids);
  await expect.poll(() => page.evaluate((list) => list.every((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true), ids)).toBe(true);
}

/** The board's own keys: its canvas focused, a token picked. */
async function onBoard(app, page, id) {
  await pick(app, page, id);
  await page.locator(".board-canvas .excalidraw").focus();
}

async function furnishTable(app, query) {
  await app.open(query);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

/** A point of the board (board units) on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);
async function click(page, x, y) {
  const p = await onPage(page, x, y);
  await page.mouse.click(p.x, p.y);
}

/** The live scene record of the frame `id` on the board. */
const sceneRec = (page, id) =>
  page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === i)?.customData?.canvas?.verso?.scene ?? null, id);

test.describe("on the board", () => {
  test("a token moved by a key: ⌘Z puts it back, ⇧⌘Z moves it again", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app);
    await onBoard(app, page, "t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await page.keyboard.press(REDO);
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // And the file follows the redo.
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "t1").x, { timeout: 8000 }).toBe(210);
  });

  test("several tokens selected: an arrow steps the group a cell, snapped; one ⌘Z puts them all back, one ⇧⌘Z moves them again", async ({ app, page }) => {
    // The triage of 2026-11-19: with two tokens selected the arrows moved
    // them 1 unit a press (Excalidraw's own nudge), not a cell.
    await app.open("");
    await heroBoard(app, "", [["t2", "Bia", 285, 143]]);
    await pick(app, page, "t1", "t2");
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("ArrowRight");
    // A cell each; the one off the grid snapped onto it.
    await expect.poll(() => at(page, "t1")).toEqual([210, 140]);
    await expect.poll(() => at(page, "t2")).toEqual([350, 140]);
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => at(page, "t1")).toEqual([210, 210]);
    await expect.poll(() => at(page, "t2")).toEqual([350, 210]);
    // One ⌘Z: the last press, both tokens.
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page, "t1")).toEqual([210, 140]);
    await expect.poll(() => at(page, "t2")).toEqual([350, 140]);
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page, "t1")).toEqual([140, 140]);
    await expect.poll(() => at(page, "t2")).toEqual([285, 143]);
    await page.keyboard.press(REDO);
    await expect.poll(() => at(page, "t1")).toEqual([210, 140]);
    await expect.poll(() => at(page, "t2")).toEqual([350, 140]);
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "t2").x, { timeout: 8000 }).toBe(350);
  });

  test("a token dragged and snapped to the grid: one ⌘Z puts it back where it was", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app);
    await app.select("t1");
    const c = await app.centerOf("t1");
    const zoom = (await app.view()).zoom;
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 80 * zoom, c.y + 5 * zoom, { steps: 8 });
    await page.mouse.up();
    // Snapped to the next cell.
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // The audit before: two presses (the drag, then the snap as a step of its own),
    // the first leaving the token off the grid.
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await page.keyboard.press(REDO);
    await expect.poll(() => at(page)).toEqual([210, 140]);
  });

  test("a token dragged, then moved by someone else: ⌘Z leaves it where they put it", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app);
    await app.select("t1");
    const c = await app.centerOf("t1");
    const zoom = (await app.view()).zoom;
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 80 * zoom, c.y + 5 * zoom, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // Another window's move of the same token, outside this board's history.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "t1" ? { ...e, y: e.y + 140, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)),
        captureUpdate: "NEVER",
      });
    });
    await expect.poll(() => at(page)).toEqual([210, 280]);
    await page.keyboard.press(UNDO);
    await page.waitForTimeout(600);
    // Excalidraw's own step would have put back x alone: [140, 280].
    expect(await at(page)).toEqual([210, 280]);
  });

  test("with the focus left on the page (a blur, a dialog closed), ⌘Z still undoes the move", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app);
    await onBoard(app, page, "t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    await page.evaluate(() => document.activeElement?.blur());
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    // The audit before: on the page's body ⌘Z did nothing.
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await page.keyboard.press(REDO);
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // The grid aligner (Grade…, in the scene chip's menu), opened and closed with nothing changed.
    await page.getByTestId("board-scene-bar-scene").click();
    await page.getByTestId("board-scene-bar-settings").click();
    const dialog = page.getByTestId("board-grid-strip");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
  });

  test("a scene made of a picture is taken back by one ⌘Z", async ({ app, page }) => {
    await app.open("");
    const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
    await page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))), ["Mapa.png", PNG]);
    await openBoard(app, [{ id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 800, height: 600 }], [], ["Mapa.png"]);
    const groups = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.type === "frame").length);
    expect(await groups()).toBe(0);
    await app.select("foto");
    await page.getByTestId("board-tool-scene").click();
    // The grid aligner opens over the map (2026-11-19).
    const dialog = page.getByTestId("board-grid-strip");
    await expect(dialog).toBeVisible();
    await expect.poll(groups).toBe(1);
    // Its first scene record is written before the aligner shows (default grid, anchor).
    await expect.poll(async () => {
      const f = await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.type === "frame")?.id);
      return f ? !!(await sceneRec(page, f))?.grid : false;
    }).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // The audit before: three presses (the group, the default grid, the anchor).
    await page.keyboard.press(UNDO);
    await expect.poll(groups).toBe(0);
    // The file: the picture alone again, no group. (The picture keeps the
    // deleted group's id as its frameId on the live board, as Excalidraw
    // leaves it; nothing of it reaches the file.)
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.map((n) => n.type).join(), { timeout: 8000 }).toBe("file");
    await page.keyboard.press(REDO);
    await expect.poll(groups).toBe(1);
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.type === "group")?.verso?.scene?.map ?? null, { timeout: 8000 }).toBe("foto");
  });

  // The audit of 2026-11-19 saw two presses here; the undo round found
  // one. Checked: two — the making, then its dialog's Apply (which writes
  // the token as applied even unchanged), the first press taking back only
  // the Apply. Now one step.
  test("a note's card made a token (Tornar token) is taken back by one ⌘Z, and given again by one ⇧⌘Z", async ({ app, page }) => {
    await app.open("");
    await openBoard(app, [cena(), { id: "g1", type: "file", file: "Goblin.md", x: 100, y: 100, width: 250, height: 60 }], ["Goblin.md"]);
    const card = () =>
      page.evaluate(() => {
        const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "g1");
        return e ? { box: [e.x, e.y, e.width, e.height], token: !!e.customData?.canvas?.verso?.token } : null;
      });
    const before = await card();
    expect(before).toEqual({ box: [100, 100, 250, 60], token: false });
    await app.select("g1");
    await page.getByTestId("board-tool-token").click();
    const dialog = page.getByTestId("board-token-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("board-token-apply").click();
    await expect(dialog).toBeHidden();
    // Made: one cell, held to the cells (where the card's middle was).
    await expect.poll(async () => { const c = await card(); return c && [c.token, c.box[2], c.box[3], c.box[0] % 70, c.box[1] % 70]; }).toEqual([true, 70, 70, 0, 0]);
    const made = await card();
    // Let any later step of the making land before the undo.
    await page.waitForTimeout(600);
    expect(await card()).toEqual(made);
    // One press: the card as it was, whole.
    await page.keyboard.press(UNDO);
    await expect.poll(card).toEqual(before);
    await page.waitForTimeout(600);
    expect(await card()).toEqual(before);
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "g1")?.verso?.token ?? null, { timeout: 8000 }).toBeNull();
    // One press again: the token, whole.
    await page.keyboard.press(REDO);
    await expect.poll(card).toEqual(made);
    await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "g1")?.width ?? null, { timeout: 8000 }).toBe(70);
  });

  test("a token removed just after an undo is said removed, with its Desfazer, not undone", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app, "", [["t2", "Vilao", 420, 140]]);
    // Delete reaches a token in Desenho only (Tokens mode refuses it, ADR 0124 R2).
    await app.railMode("draw");
    await onBoard(app, page, "t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
    // Half a second on: inside the 1.5 s the code before took any change
    // for the undo's.
    await page.waitForTimeout(500);
    await onBoard(app, page, "t2");
    await page.keyboard.press("Delete");
    await expect.poll(() => live(page, "t2")).toBe(false);
    const line = page.getByTestId("board-token-gone");
    await expect(line).toBeVisible();
    // The audit before: "Desfeito: Vilao", with no Desfazer.
    await expect(line).toContainText("Vilao saiu do board");
    await expect(line).not.toContainText("Desfeito");
    await expect(line.getByTestId("board-token-gone-undo")).toBeVisible();
    // And the undo that came before it is the token's move, not the removal.
    expect(await at(page)).toEqual([140, 140]);
  });
  // Found by this spec on 2026-11-19 and fixed: the board hands its
  // elements to the token layer coalesced, 300 ms after the last change, so a
  // Delete within 300 ms of the undo's own move came in the same update and
  // was taken for the undo's. The undo now names the tokens it takes away.
  test("a token removed at once after an undo (the same 300 ms) is still said removed", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app, "", [["t2", "Vilao", 420, 140]]);
    // Delete reaches a token in Desenho only (Tokens mode refuses it, ADR 0124 R2).
    await app.railMode("draw");
    await onBoard(app, page, "t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // t2 picked first; then the undo (of t1's move) and Delete, back to back.
    await onBoard(app, page, "t2");
    await page.keyboard.press(UNDO);
    await page.keyboard.press("Delete");
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await expect.poll(() => live(page, "t2")).toBe(false);
    const line = page.getByTestId("board-token-gone");
    await expect(line).toBeVisible();
    await expect(line).toContainText("Vilao saiu do board", { timeout: 3000 });
  });
});

test.describe("under the tools, which stay open", () => {
  const WGRID = { ...GRID, size: 50 };
  const wallsBoard = (app) => openBoard(app, [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 2000, verso: { scene: { version: 1, grid: WGRID } } }]);
  const wallCount = async (page) => (await sceneRec(page, "cena"))?.walls?.segments?.length ?? 0;

  test("Paredes: a wall drawn, ⌘Z takes it back, ⇧⌘Z gives it again", async ({ app, page }) => {
    await app.open("");
    await wallsBoard(app);
    await app.railMode("walls");
    await expect(page.getByTestId("board-walls")).toBeVisible();
    await click(page, 200, 400);
    await expect(page.getByTestId("board-walls-said")).toHaveText("Ponto 1 posto.");
    await click(page, 400, 400);
    await expect(page.getByTestId("board-walls-said")).toHaveText("Parede acrescentada.");
    await page.getByTestId("board-walls-finish").click();
    await expect.poll(() => wallCount(page)).toBe(1);
    await expect(page.getByTestId("board-walls-text")).toContainText("1 parede, 0 portas");
    // The audit before: inside the editor ⌘Z did nothing.
    await page.keyboard.press(UNDO);
    await expect.poll(() => wallCount(page)).toBe(0);
    await expect(page.getByTestId("board-walls")).toBeVisible();
    await expect(page.getByTestId("board-walls-text")).toContainText("0 paredes, 0 portas");
    await page.keyboard.press(REDO);
    await expect.poll(() => wallCount(page)).toBe(1);
    await expect(page.getByTestId("board-walls")).toBeVisible();
    await expect(page.getByTestId("board-walls-text")).toContainText("1 parede, 0 portas");
  });

  test("Névoa: a stroke painted, ⌘Z takes it back, ⇧⌘Z gives it again", async ({ app, page }) => {
    await app.open("");
    await openBoard(app, [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 1000, verso: { scene: { version: 1, grid: WGRID, map: "mapa" } } }, { id: "mapa", type: "file", file: "Anexos/mapa.png", x: 0, y: 0, width: 1000, height: 1000 }]);
    const strokes = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.customData?.verso?.fog?.of === "cena").length);
    await app.railMode("fog");
    await expect(page.getByTestId("board-fog")).toBeVisible();
    await page.getByTestId("board-fog-cover").click();
    await page.getByTestId("board-fog-shape-rect").click();
    const a = await onPage(page, 100, 100);
    const b = await onPage(page, 300, 250);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(strokes).toBe(1);
    await page.keyboard.press(UNDO);
    await expect.poll(strokes).toBe(0);
    await expect(page.getByTestId("board-fog")).toBeVisible();
    await page.keyboard.press(REDO);
    await expect.poll(strokes).toBe(1);
    await expect(page.getByTestId("board-fog")).toBeVisible();
  });

  test("Teleporte: a pair linked, ⌘Z takes both points back, ⇧⌘Z gives them again", async ({ app, page }) => {
    await app.open("");
    const torre = { id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
    await openBoard(app, [{ ...cena(), width: 700, height: 700 }, torre]);
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      const zoom = Math.min(st.width / 2000, st.height / 1100);
      a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 850, scrollY: st.height / (2 * zoom) - 350 } });
    });
    const points = async () => [(await sceneRec(page, "cena"))?.teleports?.length ?? 0, (await sceneRec(page, "torre"))?.teleports?.length ?? 0];
    await app.railMode("teleport");
    await expect(page.getByTestId("board-teleports")).toBeVisible();
    await click(page, 245, 455);
    await expect(page.getByTestId("board-teleports")).toHaveAttribute("data-pending", "1");
    await click(page, 1455, 455);
    await expect(page.getByTestId("board-tp-said")).toHaveText("Pontos ligados: Cripta e Torre.");
    await expect.poll(points).toEqual([1, 1]);
    // The audit before: inside the tool ⌘Z did nothing (its spec pressed Concluído
    // and focused the board first).
    await page.keyboard.press(UNDO);
    await expect.poll(points).toEqual([0, 0]);
    await expect(page.getByTestId("board-teleports")).toBeVisible();
    await page.keyboard.press(REDO);
    await expect.poll(points).toEqual([1, 1]);
    await expect(page.getByTestId("board-teleports")).toBeVisible();
  });
});

test.describe("Tokens mode", () => {
  test("the game master's key move: ⌘Z on the Tokens layer takes it back, ⇧⌘Z moves it again, the token let go or picked", async ({ app, page }) => {
    await app.open("");
    await heroBoard(app);
    await app.pickToken("t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // Esc lets it go; the focus stays on the layer.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("board-tokens-mode")).toBeFocused();
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await page.keyboard.press(REDO);
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // And with the token picked again.
    await app.pickToken("t1");
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([140, 140]);
  });

  test("at a table, the game master's ⌘Z after another person's move of the same token never takes it back", async ({ app, page }) => {
    await furnishTable(app, "?vault=empty&table=owner");
    await heroBoard(app, "Mundo/");
    await app.pickToken("t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    // A player's move of the same token arrives through the room (outside the
    // board's history, as a room's merge writes it): two cells down.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "t1" ? { ...e, y: e.y + 140, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)),
        captureUpdate: "NEVER",
      });
    });
    await expect.poll(() => at(page)).toEqual([210, 280]);
    await app.pickToken("t1");
    await page.keyboard.press(UNDO);
    await page.waitForTimeout(600);
    // The audit before: [140, 280], his x put back onto her y (a square nobody chose).
    expect(await at(page)).toEqual([210, 280]);
    // And it says why nothing went back (2026-12-22); once more, that there is nothing.
    await expect(page.getByTestId("board-move-said")).toHaveText("Outra pessoa mexeu no token depois: nada a desfazer.");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-undo-none.png` });
    // His own next move is his to take back.
    await app.pickToken("t1");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => at(page)).toEqual([210, 350]);
    await page.keyboard.press(UNDO);
    await expect.poll(() => at(page)).toEqual([210, 280]);
  });

  // Found 2026-11-19: a player had Desfazer in her Play bar, the game master
  // none, and on a phone he has no ⌘Z. Since the rail (ADR 0124 R3, R7) it
  // is the top bar's, the first of its session, on every size: in the row,
  // or behind ⋯ in the row's order on a narrow one.
  test("the game master's Desfazer in the top bar takes his last move back, first of the session, on every size @layout", async ({ app, page }) => {
    await furnishTable(app, "?vault=empty&table=owner");
    await heroBoard(app, "Mundo/");
    const bar = page.getByTestId("board-scene-bar");
    const more = page.getByTestId("board-scene-bar-more");
    /** The bar's entries in order, the row's then those behind ⋯. */
    const entries = async () => {
      const open = (await more.count()) > 0 && (await more.getAttribute("aria-expanded")) !== "true";
      if (open) await more.click();
      const ids = await bar.locator("button.tbar-btn, [role='menuitem']").evaluateAll((bs) => bs.map((b) => ({ id: b.dataset.testid, group: b.dataset.group ?? "", off: b.disabled || b.getAttribute("aria-disabled") === "true" })));
      if (open) await page.keyboard.press("Escape");
      return ids;
    };
    /** Desfazer pressed, in the row or behind ⋯. */
    const undo = async () => {
      if (!(await bar.getByTestId("board-play-undo").isVisible())) await more.click();
      await bar.getByTestId("board-play-undo").click();
    };
    const before = await entries();
    const session = before.filter((e) => e.group === "session").map((e) => e.id);
    expect(session[0]).toBe("board-play-undo");
    // Nothing to take back yet.
    expect(before.find((e) => e.id === "board-play-undo")?.off).toBe(true);
    await app.pickToken("t1");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => at(page)).toEqual([210, 140]);
    await expect.poll(async () => (await entries()).find((e) => e.id === "board-play-undo")?.off).toBe(false);
    await undo();
    await expect.poll(() => at(page)).toEqual([140, 140]);
    await expect.poll(async () => (await entries()).find((e) => e.id === "board-play-undo")?.off).toBe(true);
  });
});
