// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Jogar's pieces on the board (ADR 0124 step R4, item 6), in the browser
// harness with the rail on:
//
// - a player lands on the board with the camera on her own token (36–96 px
//   across), and a first-use help line shows once;
// - *Meu token* is her rail's foot after a divider (hidden with no token on
//   the board); it and H glide to her token, at least 44 px across;
// - C opens a token's sheet beside: the selected one, else her own;
// - with no token of hers in the scene in view, I6's line says so on the
//   board, with the way to her token in another scene;
// - a call (the game master's Trazer todos aqui to those elsewhere) asks
//   her first: Não keeps her where she is, no answer in 5 s lands her on
//   her token on the board — never in Jogar;
// - the rail's notes stack at the board's top, inside it, over nothing of
//   the rail's, at a desktop's and a phone's size.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, inside, layout, overlap, railBoxes, shoot } from "./board-rail-kit.mjs";

const T1 = { x: 280, y: 280, width: 70, height: 70 };
/** Where a board box is on the screen, and how big. */
const onScreen = async (app, b) => {
  const v = await app.view();
  return { x: (b.x + v.scrollX) * v.zoom, y: (b.y + v.scrollY) * v.zoom, width: b.width * v.zoom, height: b.height * v.zoom, vw: v.width, vh: v.height };
};
const look = (page, x, y, z) => page.evaluate(([a, b, c]) => window.__VERSO_TEST__.board.updateScene({ appState: { scrollX: a, scrollY: b, zoom: { value: c } } }), [x, y, z]);
const heroineOpen = (page) => page.locator(".pane .leaf:not([hidden]):not(:has(.board-root))", { hasText: "Heroína" }).first();

test("a player lands on her token; the first help once; Meu token and H take her back to it", async ({ app, page }, info) => {
  // The help not seen yet in this browser (once: a window opened again keeps what it was told).
  await page.addInitScript(() => {
    if (sessionStorage.getItem("help-reset")) return;
    sessionStorage.setItem("help-reset", "1");
    localStorage.removeItem("verso.board.rail.help");
  });
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  // On her token: in view, 36–96 px across.
  await expect.poll(async () => {
    const s = await onScreen(app, T1);
    return s.x >= 0 && s.y >= 0 && s.x + s.width <= s.vw && s.y + s.height <= s.vh && s.width >= 35 && s.width <= 97;
  }).toBe(true);
  await expect(page.getByTestId("board-play")).toHaveCount(0);
  // The first-use help, once.
  const help = page.getByTestId("board-rail-help");
  await expect(help).toBeVisible();
  await expect(help).toContainText("H centra no seu token");
  await shoot(page, info, "play-01-landed");
  await page.getByTestId("board-rail-help-ok").click();
  await expect(help).toHaveCount(0);
  // Meu token: the rail's foot, after a divider.
  const mine = page.getByTestId("board-rail-mine");
  await expect(mine).toBeVisible();
  await expect(mine).toHaveAccessibleName("Meu token");
  // Far away, then H.
  await look(page, -2000, -2000, 0.3);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("h");
  await expect.poll(async () => {
    const s = await onScreen(app, T1);
    return Math.abs(s.x + s.width / 2 - s.vw / 2) < 4 && Math.abs(s.y + s.height / 2 - s.vh / 2) < 4 && s.width >= 43;
  }).toBe(true);
  // The foot does the same.
  await look(page, -2000, -2000, 0.3);
  await mine.click();
  await expect.poll(async () => {
    const s = await onScreen(app, T1);
    return Math.abs(s.x + s.width / 2 - s.vw / 2) < 4;
  }).toBe(true);
  // Opened again: no help.
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("board-rail-help")).toHaveCount(0);
});

// The real-Mac review of 2026-11-23: the game master revealed a goblin and
// her view jumped back to her token. A token coming into her board (shown
// to her, or the board told again from outside) leaves her view where she
// put it.
test("a token revealed to her leaves her view where she put it", async ({ app, page }) => {
  const board = boardOf({ two: true });
  await furnish(app, { seat: "player", board });
  await expect.poll(async () => (await onScreen(app, T1)).width >= 35).toBe(true);
  await page.waitForTimeout(400);
  // She looks elsewhere in the scene.
  await look(page, -600, -300, 0.8);
  await page.waitForTimeout(300);
  const before = await app.view();
  const goblin = { id: "gob", type: "file", file: "Mundo/Pista.md", x: 900, y: 600, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin" } } };
  await app.writeOutside("Mundo/Cena.canvas", layout({ ...board, nodes: [...board.nodes, goblin] }));
  await app.folderChanged(["Mundo/Cena.canvas"], false);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "gob"))).toBe(true);
  // The board told again with the token gone and back (a reveal undone and done).
  await app.writeOutside("Mundo/Cena.canvas", layout(board));
  await app.folderChanged(["Mundo/Cena.canvas"], false);
  await page.waitForTimeout(300);
  await app.writeOutside("Mundo/Cena.canvas", layout({ ...board, nodes: [...board.nodes, goblin] }));
  await app.folderChanged(["Mundo/Cena.canvas"], false);
  await page.waitForTimeout(300);
  // The table's state told again, for a moment without her table (a
  // reveal changes who sees what: the campaign is read again).
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    window.__gone = c.tables;
    c.tables = [];
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.__harness.campaign.tables = window.__gone;
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await page.waitForTimeout(900);
  const after = await app.view();
  expect({ x: after.scrollX, y: after.scrollY, z: after.zoom }, "her view where she put it").toEqual({ x: before.scrollX, y: before.scrollY, z: before.zoom });
});

// The real-Mac review of 2026-11-23, again: a reveal closes her room (what
// she may see changed) and her window draws the board again from its room.
// Drawn again, the board keeps her view, and she is not landed again.
test("her board drawn again from its room keeps her view", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf({ two: true }), live: true });
  await expect.poll(async () => (await onScreen(app, T1)).width >= 35).toBe(true);
  await page.waitForTimeout(400);
  await look(page, -600, -300, 0.8);
  await page.waitForTimeout(700);
  const before = await app.view();
  await app.emit("collab-closed", { path: "Mundo/Cena.canvas" });
  await page.waitForTimeout(400);
  await app.boardReady();
  await page.waitForTimeout(1200);
  const after = await app.view();
  expect({ x: after.scrollX, y: after.scrollY, z: after.zoom }, "her view where she put it").toEqual({ x: before.scrollX, y: before.scrollY, z: before.zoom });
});

// The real-Mac review of 2026-11-23: a goblin hidden from her came back at
// the version its deletion had, the scene's sum of versions the same, and
// her window drew its face where it stood before. A token that comes back
// elsewhere at the same version is drawn where it is now.
test("a token come back elsewhere at the same version is drawn where it is now", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  await expect.poll(async () => (await onScreen(app, T1)).width >= 35).toBe(true);
  await look(page, 0, 0, 1);
  await page.waitForTimeout(500);
  /** Whether the tokens' canvas draws anything at a board point. */
  const drawnAt = (x, y) =>
    page.evaluate(([x, y]) => {
      const c = document.querySelector('[data-testid="board-scene-tokens"]');
      const s = window.__VERSO_TEST__.board.getAppState();
      const k = c.width / c.clientWidth;
      const px = Math.round((x + s.scrollX) * s.zoom.value * k);
      const py = Math.round((y + s.scrollY) * s.zoom.value * k);
      return c.getContext("2d").getImageData(px, py, 1, 1).data[3] > 0;
    }, [x, y]);
  await expect.poll(() => drawnAt(T1.x + 35, T1.y + 35)).toBe(true);
  // The same element, 300 units east, at the same version, another nonce
  // (and the scene's sum the same): as a shadow's renumbered version comes.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const els = a.getSceneElements().map((e) => (e.id === "t1" ? { ...e, x: e.x + 300, versionNonce: e.versionNonce + 1 } : e));
    a.updateScene({ elements: els, captureUpdate: "NEVER" });
  });
  await expect.poll(() => drawnAt(T1.x + 335, T1.y + 35), { timeout: 3000 }).toBe(true);
  expect(await drawnAt(T1.x + 35, T1.y + 35), "nothing left where it stood").toBe(false);
});

test("C opens her own sheet beside, the selected token's when one is", async ({ app, page }) => {
  await furnish(app, { seat: "player" });
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("c");
  await expect(heroineOpen(page)).toBeVisible();
});

test("the game master: no Meu token; C with nothing selected says so", async ({ app, page }) => {
  await furnish(app);
  await expect(page.getByTestId("board-rail-mine")).toHaveCount(0);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("c");
  await expect(page.locator("#status")).toHaveText("Nenhum token selecionado para abrir a ficha.");
  const at = await app.centerOf("t1");
  await page.mouse.click(at.x, at.y);
  await page.getByTestId("board-tokens-mode").focus();
  await page.keyboard.press("c");
  await expect(heroineOpen(page)).toBeVisible();
});

test("no token of hers in the scene in view: I6's line on the board, and the way to her token", async ({ app, page }, info) => {
  const board = boardOf({ two: true, token: false });
  await furnish(app, { seat: "player", board });
  // Her only token is in the Torre; she looks at the Cripta.
  await look(page, 0, 0, 0.6);
  const alone = page.getByTestId("board-rail-alone");
  await expect(alone).toContainText("Você não tem token nesta cena");
  await shoot(page, info, "play-02-alone");
  await page.getByTestId("board-rail-alone-mine").click();
  await expect.poll(async () => {
    const s = await onScreen(app, { x: 3140, y: 140, width: 70, height: 70 });
    return s.x >= 0 && s.x + s.width <= s.vw;
  }).toBe(true);
  await expect(alone).toHaveCount(0);
});

test("a call asks her first: Não keeps her view; no answer lands her on her token on the board", async ({ app, page }) => {
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  await look(page, -2400, 0, 0.5);
  const summon = (n) => page.evaluate((k) => window.__harness.emit("table-summon", { table: "Mundo", board: "Mundo/Cena.canvas", scene: "torre", rect: [3000, 0, 700, 700], n: k }), n);
  await summon(101);
  const ask = page.getByTestId("table-call-ask");
  await expect(ask).toBeVisible();
  await expect(ask).toContainText("O mestre está chamando você para uma cena");
  const before = await app.view();
  await page.getByTestId("table-call-no").click();
  await expect(ask).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(await app.view()).toEqual(before);
  // Esc answers Não too, said in the status (Fable 2026-11-21 board-ui M14).
  await summon(103);
  await expect(ask).toBeVisible();
  await expect(page.locator("#status")).toContainText("Esc ou N");
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(await app.view()).toEqual(before);
  // Again, with no answer: after 5 s she is on her token in the Torre, on the board.
  await summon(102);
  await expect(ask).toBeVisible();
  await expect(page.getByTestId("table-call-left")).toHaveText(/^[1-5] s$/);
  await expect(page.locator("#status")).toContainText("Esc ou N");
  await expect(ask).toHaveCount(0, { timeout: 8000 });
  // The keys' line goes with the question (2026-12-22).
  await expect(page.locator("#status")).not.toContainText("Esc ou N");
  await expect.poll(async () => {
    const s = await onScreen(app, { x: 3140, y: 140, width: 70, height: 70 });
    return s.x >= 0 && s.x + s.width <= s.vw && s.width >= 35;
  }, { timeout: 8000 }).toBe(true);
  await expect(page.getByTestId("board-play")).toHaveCount(0);
});

// Fable 2026-11-22 ui M7: a call landing took the focus from wherever it
// was (the file tree, a note in another pane, the chat); only a board just
// opened takes it from outside the board's tab.
test("a call landing leaves the focus where it was outside the board", async ({ app, page }, info) => {
  test.skip(/phone|tablet/.test(info.project.name), "a keyboard's");
  await furnish(app, { seat: "player", board: boardOf({ two: true }) });
  await look(page, -2400, 0, 0.5);
  const outside = page.locator('.ribbon-item[data-id="settings"]');
  await outside.focus();
  await expect(outside).toBeFocused();
  await page.evaluate(() => window.__harness.emit("table-summon", { table: "Mundo", board: "Mundo/Cena.canvas", scene: "torre", rect: [3000, 0, 700, 700], n: 201 }));
  const ask = page.getByTestId("table-call-ask");
  await expect(ask).toBeVisible();
  await expect(ask).toHaveCount(0, { timeout: 8000 });
  await expect.poll(async () => {
    const s = await onScreen(app, { x: 3140, y: 140, width: 70, height: 70 });
    return s.x >= 0 && s.x + s.width <= s.vw && s.width >= 35;
  }, { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(300);
  await expect(outside).toBeFocused();
});

test("@layout the rail's notes at this size: one stack at the top, inside the board, over nothing of the rail's", async ({ app, page }, info) => {
  // The help not seen yet in this browser (once: a window opened again keeps what it was told).
  await page.addInitScript(() => {
    if (sessionStorage.getItem("help-reset")) return;
    sessionStorage.setItem("help-reset", "1");
    localStorage.removeItem("verso.board.rail.help");
  });
  await furnish(app, { seat: "player", board: boardOf({ two: true, token: false }) });
  await look(page, 0, 0, 0.6);
  await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"], "Mundo"));
  await expect(page.getByTestId("board-rail-alone")).toBeVisible();
  // One card of hers at a time: no help about a token she does not have here.
  await expect(page.getByTestId("board-rail-help")).toHaveCount(0);
  await expect(page.getByTestId("board-pause-note")).toBeVisible();
  const canvas = await page.locator(".board-canvas").boundingBox();
  const stack = await page.getByTestId("board-rail-stack").boundingBox();
  expect(inside(stack, canvas), "the stack inside the board").toBe(true);
  const b = await railBoxes(page);
  for (const k of ["rail", "sub", "foot", "bar"]) expect(overlap(stack, b[k]), `the stack over the ${k}`).toBe(false);
  for (const isl of await page.locator(".excalidraw .Island").all()) if (await isl.isVisible()) expect(overlap(stack, await isl.boundingBox()), "the stack over the board's top tools").toBe(false);
  // Each note whole, none over another.
  const notes = [];
  for (const id of ["board-pause-note", "board-rail-alone"]) notes.push(await page.getByTestId(id).boundingBox());
  for (const n of notes) expect(inside(n, canvas)).toBe(true);
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) expect(overlap(notes[i], notes[j])).toBe(false);
  await shoot(page, info, "play-03-notes");
  // On her token, the help takes the other's place; on a finger's window it
  // stands without the mode's hint, which says the same at the foot.
  await page.getByTestId("board-rail-alone-mine").click();
  await expect(page.getByTestId("board-rail-help")).toBeVisible();
  await expect(page.getByTestId("board-rail-alone")).toHaveCount(0);
  const hint = page.locator(".board-edit-foot.is-quiet");
  const finger = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  await expect(hint).toBeVisible({ visible: !finger });
  await shoot(page, info, "play-04-help");
  await page.getByTestId("board-rail-help-ok").click();
  await expect(hint).toBeVisible();
});
