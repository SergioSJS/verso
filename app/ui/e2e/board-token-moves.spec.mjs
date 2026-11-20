// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Moving tokens and pausing a scene (ADR 0121 items 5 and 20, step T10), as
// lesson 26's "Moving your token" teaches them, against the harness: in the
// play view a token the viewer moves takes the focus, the arrows and W A S D
// move it one cell, a drag drops it snapped, Esc lets it go; on the board the
// same keys move a selected token. In a room each move is the room's to judge:
// a refusal (blocked) is said politely and never where. At a table the game
// master pauses the scene from the play view (and the board's toolbar); every
// viewer is told in words beside an icon; a player's move while it is paused
// is said refused at once. At a phone's size the pause is reached from the
// play view's bar and the ⋯ sheet.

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

async function openScene(page, phone) {
  // A table player is already there (she lands in Play).
  if (await page.getByTestId("board-play").isVisible()) return;
  if (phone) {
    await page.locator(".pane.focused .phone-title").click();
    const verb = page.locator('.phone-sheet-board [data-verb="play"]');
    await expect(verb).toBeVisible();
    await verb.click();
  } else {
    await page.getByTestId("board-scene-bar-play").click();
  }
  await expect(page.getByTestId("board-play")).toBeVisible();
}

const tokenX = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.x);
const token = (page) => page.locator('[data-testid="board-play-token"][data-token="t1"]');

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

    test("in the play view a token moves one cell a key, a drag drops it snapped, Esc lets it go", async ({ app, page }) => {
      await app.open("");
      await openBoard(app);
      await openScene(page, phone);
      const t = token(page);
      await expect(t).toHaveAttribute("role", "button");
      // The game master's window names a token by its note.
      await expect(t).toHaveAccessibleName("Mover Heroina");
      await t.focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => tokenX(page)).toBe(210);
      await page.keyboard.press("d");
      await expect.poll(() => tokenX(page)).toBe(280);
      await page.keyboard.press("a");
      await expect.poll(() => tokenX(page)).toBe(210);
      // Esc lets the token go: the stage has the keys, and arrows move the map again.
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-play-stage")).toBeFocused();
      await expect(page.getByTestId("board-play")).toBeVisible();
      // A drag drops it on the grid (one cell and a bit to the right: snapped to the next cell).
      // The play view shows the token where it went at once.
      // (Placed by a transform, playTokens.tsx `placed`: its first term is the world's x.)
      await expect.poll(() => t.evaluate((e) => parseFloat(/translate\(([-\d.e]+)px/.exec(e.style.transform)?.[1] ?? "NaN"))).toBe(210);
      const b = await t.boundingBox();
      const zoom = Number(await page.getByTestId("board-play-stage").getAttribute("data-zoom"));
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 80 * zoom, b.y + b.height / 2 + 5 * zoom, { steps: 6 });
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
      await openScene(page, phone);
      await token(page).focus();
      await expect
        .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow, t1: r ? r.resolved().has("t1") : null }; }))
        .toEqual({ room: true, shadow: true, t1: true });
      await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "blocked: the token cannot go there", id: "t1" }));
      await page.keyboard.press("ArrowDown");
      await expect(page.getByTestId("board-play-move-said")).toHaveText("Bloqueado: o token não pode ir até lá.");
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y)).toBe(140);
      // The next press is taken.
      await token(page).focus();
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")?.y)).toBe(210);
    });

    test("the game master pauses the scene, every viewer is told in words, and goes on", async ({ app, page }) => {
      await furnishTable(app, "?vault=empty&table=owner");
      await openBoard(app, "Mundo/");
      await openScene(page, phone);
      const pause = page.getByTestId("board-play-pause");
      await expect(pause).toHaveAccessibleName("Pausar a cena");
      await pause.click();
      await expect(pause).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("board-play-paused")).toHaveText("Cena pausada: só você move");
      await expect(page.getByTestId("board-play-move-said")).toHaveText("A cena Cripta foi pausada pelo mestre.");
      await expect.poll(() => page.evaluate(() => window.__harness.core.handlers["table_pauses"]({ table: "Mundo", board: "Mundo/Cena.canvas" }).scenes)).toEqual(["cena"]);
      // The game master still moves anything.
      await token(page).focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => tokenX(page)).toBe(210);
      // On the board, the note says it with the names of the scenes.
      await page.keyboard.press("Escape");
      await page.getByTestId("board-play-prepare").click();
      await expect(page.getByTestId("board-pause-note")).toContainText("Cripta");
      if (phone) {
        await page.locator(".pane.focused .phone-title").click();
        await expect(page.locator('.phone-sheet-board [data-verb="pause"]')).toBeVisible();
        await page.locator('.phone-sheet-board [data-verb="pause"]').click();
      } else {
        await page.getByTestId("board-scene-bar-pause").click();
      }
      await expect(page.getByTestId("board-pause-note")).toHaveCount(0);
    });

    test("a player is told the scene is paused and her move is refused at once, and moves again after", async ({ app, page }) => {
      await furnishTable(app, "?vault=empty&table=player");
      await openBoard(app, "Mundo/");
      // A table player lands in Play (decided 2026-11-17).
      await expect(page.getByTestId("board-play")).toBeVisible();
      await expect(page.getByTestId("board-play-pause")).toHaveCount(0);
      await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"], "Mundo"));
      await expect(page.getByTestId("board-play-paused")).toHaveText("Cena pausada pelo mestre");
      await expect(page.getByTestId("board-play-move-said")).toHaveText("A cena Cripta foi pausada pelo mestre.");
      const t = token(page);
      await expect(t).toHaveAttribute("aria-disabled", "true");
      await t.focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByTestId("board-play-move-said")).toHaveText("O mestre pausou a cena: nada se move agora.");
      expect(await tokenX(page)).toBe(140);
      await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", [], "Mundo"));
      await expect(page.getByTestId("board-play-paused")).toHaveCount(0);
      await expect(page.getByTestId("board-play-move-said")).toHaveText("A cena Cripta continua: os tokens voltam a se mover.");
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
