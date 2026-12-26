// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Moving tokens and pausing a scene (ADR 0121 items 5 and 20, step T10), as
// lesson 26's "Moving your token" teaches them, against the harness, on the
// board itself (ADR 0124 R2, R7: Jogar is gone, the rail always on): in
// Tokens mode a click selects a token, the arrows and W A S D move it one
// cell, a drag drops it snapped, Esc lets it go and keeps the mode. In a room
// each move is the room's to judge: a refusal (blocked) is said politely and
// never where. At a table the game master pauses the scene from the top bar
// (on a phone the ⋯ sheet's verb); every viewer is told in words beside an
// icon; a player's move while it is paused is said refused at once.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";

const board = (dir) => ({ nodes: [GROUP, { id: "t1", type: "file", file: `${dir}Heroina.md`, x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } }], edges: [] });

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

async function openBoard(app, dir = "") {
  await app.writeOutside(`${dir}Heroina.md`, NOTE);
  await app.writeOutside(`${dir}Cena.canvas`, layout(board(dir)));
  await app.folderChanged([`${dir}Heroina.md`, `${dir}Cena.canvas`], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The pause, from the top bar (on a phone the ⋯ sheet's verb). */
async function togglePause(page, phone) {
  if (phone) {
    await page.locator(".pane.focused .phone-title").click();
    await page.locator('.phone-sheet-board [data-verb="pause"]').click();
    return;
  }
  await page.getByTestId("board-scene-bar-pause").click();
}

const tokenX = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.x);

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

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("in Tokens mode a token moves one cell a key, a drag drops it snapped, Esc lets it go and keeps the mode", { tag: "@alone" }, async ({ app, page }) => {
      await app.open("");
      await openBoard(app);
      // The game master's window names a token by its note (Jogar's "Mover …"
      // button went with Jogar: the board's token is named as a picture).
      await expect(page.locator('[data-testid="board-token"][data-token="t1"]')).toHaveAttribute("aria-label", /Heroína|Heroina/);
      await app.pickToken("t1");
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => tokenX(page)).toBe(210);
      await page.keyboard.press("d");
      await expect.poll(() => tokenX(page)).toBe(280);
      await page.keyboard.press("a");
      await expect.poll(() => tokenX(page)).toBe(210);
      // Esc lets the token go and never changes the mode.
      await page.keyboard.press("Escape");
      await expect.poll(() => page.evaluate(() => Object.values(window.__VERSO_TEST__.board.getAppState().selectedElementIds).some(Boolean))).toBe(false);
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      // A drag drops it on the grid (one cell and a bit to the right: snapped to the next cell).
      const c = await app.centerOf("t1");
      const zoom = (await app.view()).zoom;
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 80 * zoom, c.y + 5 * zoom, { steps: 6 });
      await page.mouse.up();
      await expect.poll(() => tokenX(page)).toBe(280);
      // The file follows (no room: the game master's edit, saved as any).
      await expect.poll(async () => JSON.parse(await app.file("Cena.canvas")).nodes.find((n) => n.id === "t1").x).toBe(280);
    });

    test("in a room a refused move is said, never where, and the token goes back", async ({ app, page }) => {
      await app.open("");
      // A player's room (the server's shadow): a refusal is taken back in place.
      await page.evaluate(() => {
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
      });
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      await openBoard(app);
      await expect
        .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow, t1: r ? r.resolved().has("t1") : null }; }))
        .toEqual({ room: true, shadow: true, t1: true });
      await app.pickToken("t1");
      await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "blocked: the token cannot go there", id: "t1" }));
      await page.keyboard.press("ArrowDown");
      // The words of who runs the scene, as this window does (a player's own are the server suite's, board-token-moves.spec.mjs there).
      await expect(page.getByTestId("board-move-said")).toHaveText(/^Há uma parede no caminho\. Para passar, (segure Alt ao soltar ou )?ligue Mover livre\.$/);
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y)).toBe(140);
      // The next press is taken.
      await app.pickToken("t1");
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y)).toBe(210);
    });

    test("the game master pauses the scene, every viewer is told in words, and goes on", async ({ app, page }) => {
      await furnishTable(app, "?vault=empty&table=owner");
      await openBoard(app, "Mundo/");
      if (!phone) await expect(page.getByTestId("board-scene-bar-pause")).toHaveAccessibleName("Pausar a cena");
      await togglePause(page, phone);
      if (!phone) await expect(page.getByTestId("board-scene-bar-pause")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada, só você move: Cripta");
      await expect.poll(() => page.evaluate(() => window.__harness.core.handlers["table_pauses"]({ table: "Mundo", board: "Mundo/Cena.canvas" }).scenes)).toEqual(["cena"]);
      // The game master still moves anything.
      await app.pickToken("t1");
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => tokenX(page)).toBe(210);
      await togglePause(page, phone);
      await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
    });

    // The real-app test of 2026-11-21, M2 and UX 10: a player's first T
    // needed a click on the board; the board takes the keys as she lands.
    test("a player's first key reaches the board with no click first", async ({ app, page }) => {
      test.skip(phone, "a keyboard's");
      await furnishTable(app, "?vault=empty&table=player");
      await openBoard(app, "Mundo/");
      await expect(page.getByTestId("board-tokens-mode")).toBeFocused({ timeout: 8000 });
      const c = await app.centerOf("t1");
      await page.mouse.move(c.x, c.y);
      await page.keyboard.press("t");
      // Named as the game master names the token: its note's name (board-targets).
      await expect(page.locator("#status")).toHaveText("Alvo: Heroina.");
    });

    // The real-app test of 2026-11-21, I5: a drag of a token not hers was
    // taken back in silence. One line says it, never whose it is: over the
    // board, as "Bloqueado" is (a phone draws no status bar, 2026-12-22).
    test("a player's drag of a token not hers is said in one line, and the map pans as before", async ({ app, page }) => {
      await furnishTable(app, "?vault=empty&table=player");
      await page.evaluate(() => {
        const c = window.__harness.campaign;
        c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "none" } });
        window.__harness.emit("campaign-changed", { paths: [] });
      });
      await openBoard(app, "Mundo/");
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      const c = await app.centerOf("t1");
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 60, c.y + 10, { steps: 6 });
      await page.mouse.up();
      const said = page.getByTestId("board-move-said");
      await expect(said).toHaveText("Esse token não é seu.");
      await expect(said).toHaveAttribute("data-shown", "1");
      await expect(said).toBeVisible();
      expect(await tokenX(page)).toBe(140);
    });

    test("a player is told the scene is paused and her move is refused at once, and moves again after", async ({ app, page }) => {
      await furnishTable(app, "?vault=empty&table=player");
      await openBoard(app, "Mundo/");
      // A table player lands on the board in Tokens mode, with no Pausar.
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await expect(page.getByTestId("board-scene-bar-pause")).toHaveCount(0);
      await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"], "Mundo"));
      await expect(page.getByTestId("board-pause-note")).toHaveText("Cena pausada pelo mestre: Cripta");
      await app.pickToken("t1");
      await page.keyboard.press("ArrowRight");
      await expect(page.getByTestId("board-move-said")).toHaveText("O mestre pausou a cena: nada se move agora.");
      expect(await tokenX(page)).toBe(140);
      await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", [], "Mundo"));
      await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
      await app.pickToken("t1");
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => tokenX(page)).toBe(210);
    });
  });
}

test("on the board, a selected token moves one cell a key and Excalidraw's own nudge is not used", async ({ app, page }) => {
  await app.open("");
  await openBoard(app);
  await page.evaluate(() => {
    const api = window.__VERSO_TEST__.board;
    api.updateScene({ appState: { selectedElementIds: { t1: true } } });
  });
  await page.locator(".board-canvas .excalidraw").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => tokenX(page)).toBe(210);
  await page.keyboard.press("s");
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y)).toBe(210);
});

test("W A S D step a token as the arrows in Tokens; in Desenho the letters are Excalidraw's, the arrows still step (decided 2026-11-20)", async ({ app, page }) => {
  await app.open("");
  await openBoard(app);
  const tokenY = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y);
  await app.pickToken("t1");
  await page.keyboard.press("s");
  await expect.poll(tokenY).toBe(210);
  await page.keyboard.press("w");
  await expect.poll(tokenY).toBe(140);
  await page.keyboard.press("d");
  await expect.poll(() => tokenX(page)).toBe(210);
  // Desenho: D is Excalidraw's diamond, the token stays; an arrow steps it.
  await app.railMode("draw");
  await app.select("t1");
  await page.locator(".board-canvas .excalidraw").focus();
  await page.keyboard.press("d");
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("diamond");
  expect(await tokenX(page)).toBe(210);
  await page.keyboard.press("Escape");
  await app.select("t1");
  await page.locator(".board-canvas .excalidraw").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => tokenX(page)).toBe(280);
});

// A hex grid's slanted neighbours are two keys pressed together (ADR 0124,
// DECIDED 2026-11-21): W+D the north-east, S+D the south-east, the arrows
// alike, on a flat-top and a pointy-top grid; the first key never steps
// alone as well.
/** Keys pressed and let go together, in one turn of the page: sent one by
 *  one they reach a slow WebKit 300 to 600 ms apart (measured 2026-12-23),
 *  and the window waits 90 ms for the second. */
const together = (page, keys) =>
  page.evaluate((ks) => {
    for (const kind of ["keydown", "keyup"]) for (const [key, code] of ks) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(kind, { key, code, bubbles: true, cancelable: true, composed: true }));
  }, keys);
for (const type of ["hex-flat", "hex-pointy"]) {
  test(`on a ${type} grid two keys together step to the slanted neighbour`, async ({ app, page }) => {
    await app.open("");
    const hexGroup = { ...GROUP, verso: { scene: { version: 1, grid: { ...GRID, type, size: 60 } } } };
    const hexBoard = { nodes: [hexGroup, { id: "t1", type: "file", file: "Heroina.md", x: 300, y: 300, width: 60, height: 60, verso: { token: { size: 1, name: "Heroína" } } }], edges: [] };
    await app.writeOutside("Heroina.md", NOTE);
    await app.writeOutside("Cena.canvas", layout(hexBoard));
    await app.folderChanged(["Heroina.md", "Cena.canvas"], true);
    await app.quickOpen("Cena");
    await app.boardReady();
    await app.settledView();
    const centre = () => page.evaluate(() => {
      const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "t1");
      return e ? [e.x + e.width / 2, e.y + e.height / 2] : null;
    });
    await app.pickToken("t1");
    const settle = async (before) => {
      await expect.poll(async () => JSON.stringify(await centre())).not.toBe(JSON.stringify(before));
      return centre();
    };
    const h = (60 * Math.sqrt(3)) / 2;
    const ne = type === "hex-flat" ? [h, -30] : [30, -h];
    const se = type === "hex-flat" ? [h, 30] : [30, h];
    const near = (a, b, d) => expect(Math.abs(a[0] + d[0] - b[0]) < 1 && Math.abs(a[1] + d[1] - b[1]) < 1, `${a} + ${d} → ${b}`).toBe(true);
    // One key alone first: the token set on a cell's centre (a step snaps).
    let at = await centre();
    await page.keyboard.press("s");
    at = await settle(at);
    await together(page, [["w", "KeyW"], ["d", "KeyD"]]);
    let next = await settle(at);
    near(at, next, ne);
    at = next;
    await together(page, [["ArrowDown", "ArrowDown"], ["ArrowRight", "ArrowRight"]]);
    next = await settle(at);
    near(at, next, se);
  });
}
