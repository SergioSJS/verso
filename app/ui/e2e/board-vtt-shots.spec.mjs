// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The virtual tabletop, photographed from the real harness UI so the maintainer can SEE how it looks (ADR 0121):
// runs only with SHOTS=<dir>, in chromium, and asserts nothing about looks (it only waits for things to appear).
// A dungeon map is drawn on a canvas at test time and put in the folder as the scene's map picture; walls and doors
// follow its rooms. What a player is served is what the server would serve: the fog as squares and no map picture
// at all while the scene is fogged (T11a), her own token and the ones standing in the clear.
//
//   01 the game master's board     02 painting fog     03 a player's play view under the fog
//   04 a refused move, said        05 the scene paused 06 a player's annotations
//   07 the scene dialog            08 a phone          09 the co-game-master switch

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, WALLS, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;

// Skipped for the whole file, before any fixture opens a window.
test.skip(!OUT, "SHOTS not set");

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = "Mundo/Cena.canvas";
const PLAYERS = [
  { id: "acc-ana", name: "Ana" },
  { id: "acc-bia", name: "Bia" },
  { id: "acc-caio", name: "Caio" },
];
const TABLE = { root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 };

const shot = (page, name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta dos Sussurros", x: 0, y: 0, width: W, height: H, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS, ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: W, height: H };
const token = (id, note, name, cx, cy) => ({ id, type: "file", file: `Mundo/${note}.md`, x: cx * 70, y: cy * 70, width: 70, height: 70, verso: { token: { size: 1, name } } });
const ANA = token("t-ana", "Ana", "Ana", 2, 2);
const BIA = token("t-bia", "Bia", "Bia", 4, 3);
const GOBLIN = token("t-gob", "Goblin", "Goblin", 14, 2);
const NOTES = { Ana: "personagem", Bia: "personagem", Goblin: "criatura" };

/** The fog the game master paints in shot 02, as strokes (relative to the scene), and what a player is served from it. */
const FOG_OPS = [
  ["rect", "cover", 700, 70, 560, 280],
  ["rect", "cover", 700, 560, 420, 350],
  ["brush", "cover", 45, [150, 600, 280, 640, 400, 700, 430, 820, 300, 880, 200, 860]],
];

/** A table the window is the game master's (`owner`) or a player of (`player`). */
async function openTable(app, who) {
  const page = app.page;
  await app.open(`?vault=empty&table=${who}`);
  await page.evaluate(
    ([table, players]) => {
      const c = window.__harness.campaign;
      c.tables = [table];
      c.players = players;
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      for (const n of ["Ana", "Bia", "Goblin"]) c.notes.set(`Mundo/${n}.md`, { path: `Mundo/${n}.md`, released: true, secret_name: false, grant: { kind: n === "Ana" ? "group" : "none" } });
      window.__harness.emit("campaign-changed", { paths: [] });
    },
    [TABLE, PLAYERS],
  );
  for (const [n, tipo] of Object.entries(NOTES)) await app.writeOutside(`Mundo/${n}.md`, `---\ntipo: ${tipo}\n---\n# ${n}\n`);
}

/** The board's file written and opened, with the map picture drawn into the folder when the board has one. */
async function putBoard(app, nodes, { scene: s = scene(), drawing = [], map = true } = {}) {
  if (map) await drawDungeon(app.page, "Mundo/mapa.png");
  const board = { nodes: [s, ...(map ? [MAP] : []), ...nodes], edges: [], ...(drawing.length ? { verso: { version: 1, drawing } } : {}) };
  await app.writeOutside(BOARD, layout(board));
  await app.folderChanged(["Mundo/Ana.md", "Mundo/Bia.md", "Mundo/Goblin.md", BOARD, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function furnish(app, who, nodes, opts) {
  await openTable(app, who);
  await putBoard(app, nodes, opts);
}

/** The scene filling the window, and the map's picture drawn. */
async function fit(app) {
  const page = app.page;
  await page.evaluate(
    ([w, h]) => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      const zoom = Math.min(st.width / w, st.height / h) * 0.97;
      a.updateScene({ appState: { zoom: { value: zoom }, scrollX: (st.width / zoom - w) / 2, scrollY: (st.height / zoom - h) / 2 } });
    },
    [W, H],
  );
  await app.settledView();
  await page.waitForFunction(() => Object.keys(window.__VERSO_TEST__.board.getFiles()).length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
}

const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

async function drag(page, pts) {
  const p = [];
  for (const [x, y] of pts) p.push(await onPage(page, x, y));
  await page.mouse.move(p[0].x, p[0].y);
  await page.mouse.down();
  for (const q of p.slice(1)) await page.mouse.move(q.x, q.y, { steps: 5 });
  await page.mouse.up();
}

/** A press at a board point: a tap on a phone, a click on a desktop. */
async function press(page, phone, x, y) {
  const p = await onPage(page, x, y);
  if (phone) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** A verb of the board's ⋯ sheet on a phone. */
async function verb(page, id) {
  await page.locator(".pane.focused .phone-title").click();
  const v = page.locator(`.phone-sheet-board [data-verb="${id}"]`);
  await expect(v).toBeVisible();
  await v.click();
}

async function openScene(page, phone) {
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

test("the game master's board: the map, the grid, the walls and doors, three tokens (01)", async ({ app, page }) => {
  await furnish(app, "owner", [ANA, BIA, GOBLIN]);
  await fit(app);
  await expect(page.getByTestId("board-token").first()).toBeVisible();
  await shot(page, "01-gm-board");
  // The wall and door editor, which draws the walls and the doors in colour.
  await page.getByTestId("board-scene-bar-walls-edit").click();
  await expect(page.getByTestId("board-walls")).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "01b-gm-walls-editor");
  // A line being drawn: its first point placed.
  await press(page, false, 140, 770);
  await page.waitForTimeout(300);
  await shot(page, "01c-gm-walls-drawing");
  await page.keyboard.press("Escape");
  // A door picked: what belongs to it.
  await page.getByTestId("board-walls-mode-select").click();
  await press(page, false, 490, 175);
  await expect(page.getByTestId("board-walls-picked")).toHaveAttribute("data-picked", "d0");
  await page.waitForTimeout(300);
  await shot(page, "01d-gm-walls-door-picked");
  // The rare actions, behind ⋯ (where there is one).
  const more = page.getByTestId("board-walls-more");
  if ((await more.count()) > 0) {
    await more.click();
    await page.waitForTimeout(300);
    await shot(page, "01e-gm-walls-more");
    await page.keyboard.press("Escape");
  }
  // The same in the dark.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await shot(page, "01f-gm-walls-dark");
});

test("the game master paints fog: a rectangle and a brush, the Fog panel open (02)", async ({ app, page }) => {
  await furnish(app, "owner", [ANA, BIA, GOBLIN]);
  await fit(app);
  await page.getByTestId("board-scene-bar-fog").click();
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await page.getByTestId("board-fog-cover").click();
  await page.getByTestId("board-fog-shape-rect").click();
  await drag(page, [[700, 70], [980, 210], [1260, 350]]);
  await expect(page.getByTestId("board-fog-said")).toContainText(/1 área coberta/);
  // The first stroke asks about the map's picture: photographed as it is asked.
  await expect(page.getByTestId("board-fog-ask")).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "02a-gm-fog-first-stroke-asks");
  await page.getByTestId("board-fog-ask").getByRole("button").nth(1).click();
  await page.getByTestId("board-fog-shape-rect").click();
  await drag(page, [[700, 560], [900, 700], [1120, 910]]);
  await page.getByTestId("board-fog-shape-brush").click();
  await drag(page, [[150, 600], [280, 640], [400, 700], [430, 820], [300, 880], [200, 860]]);
  // Each stroke an item of its own in the drawing (T11a′), under the scene by its id.
  await expect.poll(async () => (JSON.parse(await app.file(BOARD)).verso?.drawing ?? []).filter((e) => !e.isDeleted && e.customData?.verso?.fog?.of === "cena").length, { timeout: 8000 }).toBe(3);
  await page.waitForTimeout(400);
  await shot(page, "02-gm-fog-painting");
  // The rare actions, behind ⋯ (where there is one).
  const more = page.getByTestId("board-fog-more");
  if ((await more.count()) > 0) {
    await more.click();
    await page.waitForTimeout(300);
    await shot(page, "02b-gm-fog-more");
    await page.keyboard.press("Escape");
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await shot(page, "02c-gm-fog-dark");
});

test("a player's annotations in the scene, as the game master sees them (06)", async ({ app, page }) => {
  const circle = [];
  for (let i = 0; i <= 36; i++) circle.push([Math.round(60 + 60 * Math.cos((i / 36) * 2 * Math.PI)), Math.round(60 + 60 * Math.sin((i / 36) * 2 * Math.PI))]);
  const drawn = { id: "ana-circulo", type: "freedraw", x: 850, y: 680, width: 120, height: 120, angle: 0, strokeColor: "#e03131", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 3, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 3, version: 2, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, points: circle, pressures: [], simulatePressure: true, lastCommittedPoint: null, customData: { verso: { by: "acc-ana" } } };
  const text = { id: "ana-nota", type: "text", text: "armadilha?", x: 846, y: 720, width: 130, height: 40, color: "#e03131", verso: { by: "acc-ana" } };
  await furnish(app, "owner", [ANA, BIA, GOBLIN, text], { drawing: [drawn] });
  await fit(app);
  await expect(page.getByTestId("board-token").first()).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "06-gm-sees-player-annotations");
});

test("the scene dialog: players may annotate here, and the grid options (07)", async ({ app, page }) => {
  await furnish(app, "owner", [ANA, BIA, GOBLIN]);
  await fit(app);
  await app.select("cena");
  await page.getByTestId("board-scene-bar-settings").click();
  // The bar's Grade opens the grid aligner; the scene's dialog is its "Mais da cena…".
  await page.getByTestId("board-grid-more").click();
  const dialog = page.getByTestId("board-scene-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("board-scene-annotate")).toBeChecked();
  await page.waitForTimeout(300);
  await shot(page, "07a-scene-dialog-grid");
  await page.getByTestId("board-scene-annotate").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await shot(page, "07-scene-dialog-annotate");
});

test("the co-game-master switch in the table's players list (09)", async ({ app, page }) => {
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Cripta.md", "# Cripta\n");
  await app.folderChanged(["Cripta.md"], true);
  await page.evaluate(
    ([table, players]) => {
      const c = window.__harness.campaign;
      c.tables = [{ ...table, root: "" }];
      c.players = players;
      c.notes.set("Cripta.md", { path: "Cripta.md", released: true, audience: { kind: "table" }, secret_name: false, grant: { kind: "none" } });
      window.__harness.emit("campaign-changed", { paths: [] });
    },
    [TABLE, PLAYERS],
  );
  await page.evaluate(() => document.body.classList.remove("no-right"));
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  await expect(page.locator(".table-view")).toBeVisible();
  await page.locator(".table-view").getByRole("button", { name: "Abrir a janela da Mesa" }).click();
  const dialog = page.getByRole("dialog", { name: /^Mesa da pasta/ });
  await expect(dialog).toBeVisible();
  const t = dialog.getByRole("table", { name: "Jogadores da mesa e o que cada um pode fazer" });
  const sw = dialog.getByRole("switch", { name: "Bia é co-mestre da mesa" });
  await expect(sw).toBeVisible();
  await sw.focus();
  await page.keyboard.press("Space");
  await expect(sw).toBeChecked();
  await expect(dialog.locator(".cd-role-badge:not([hidden])")).toHaveText("Co-mestre");
  await page.waitForTimeout(500);
  await shot(page, "09-co-game-master-switch");
});

/** What a player of the table is served: the fog's squares (8 units each, "covered when any fog lies in it"). */
const squares = (page) =>
  page.evaluate(
    async ([ops, w, h]) => {
      const step = 8;
      const cols = Math.ceil(w / step);
      const rows = Math.ceil(h / step);
      const c = document.createElement("canvas");
      c.width = cols;
      c.height = rows;
      const g = c.getContext("2d");
      g.fillStyle = g.strokeStyle = "#000";
      g.lineCap = g.lineJoin = "round";
      for (const o of ops) {
        g.beginPath();
        if (o[0] === "rect") {
          g.rect(o[2] / step, o[3] / step, o[4] / step, o[5] / step);
          g.fill();
          continue;
        }
        for (let i = 0; i < o[3].length; i += 2) (i ? g.lineTo : g.moveTo).call(g, o[3][i] / step, o[3][i + 1] / step);
        g.lineWidth = (o[2] * 2) / step;
        g.stroke();
      }
      const px = g.getImageData(0, 0, cols, rows).data;
      const packed = new Uint8Array(Math.ceil((cols * rows) / 8));
      for (let i = 0; i < cols * rows; i++) if (px[i * 4 + 3] > 0) packed[i >> 3] |= 1 << (i & 7);
      const z = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
      let bin = "";
      for (const b of z) bin += String.fromCharCode(b);
      return { v: 1, step, cols, rows, bits: btoa(bin) };
    },
    [FOG_OPS, W, H],
  );

/** A player's window in a room: the board as the server serves it (fog as squares, the map's picture withheld, the goblin under the fog not sent). */
async function openPlayer(app) {
  const page = app.page;
  await openTable(app, "player");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
  });
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  const fog = await squares(page);
  await putBoard(app, [ANA, BIA], { map: false, scene: scene({ map: undefined, walls: undefined, fog }) });
}

test("a player's play view under the fog, then a refused move, then the pause (03, 04, 05)", async ({ app, page }) => {
  await openPlayer(app);
  await openScene(page, false);
  await expect(page.getByTestId("board-play-token").first()).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "03-player-play-view-fog");
  // The same fog on the board itself, where the grid's canvas draws it: the play view is closed.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-play")).toBeHidden();
  await page.waitForTimeout(800);
  await shot(page, "03b-player-board-fog");
  await openScene(page, false);
  // A move into a wall: the room refuses and the window says so politely.
  const mine = page.locator('[data-testid="board-play-token"][data-token="t-ana"]');
  await mine.focus();
  await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "blocked: the token cannot go there", id: "t-ana" }));
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("board-play-move-said")).toHaveText("Bloqueado: o token não pode ir até lá.");
  await page.waitForTimeout(300);
  await shot(page, "04-player-blocked-by-wall");
  // The game master pauses the scene: told in words beside an icon.
  await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"], "Mundo"));
  await expect(page.getByTestId("board-play-paused")).toHaveText("Cena pausada pelo mestre");
  await page.waitForTimeout(300);
  await shot(page, "05-player-scene-paused");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the game master's wall editor and fog on a phone (10)", async ({ app, page }) => {
    await furnish(app, "owner", [ANA, BIA, GOBLIN]);
    await fit(app);
    await verb(page, "walls");
    await expect(page.getByTestId("board-walls")).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, "10a-phone-walls-editor");
    await page.getByTestId("board-walls-mode-select").click();
    await press(page, true, 490, 175);
    await page.waitForTimeout(400);
    await shot(page, "10b-phone-walls-door-picked");
    const more = page.getByTestId("board-walls-more");
    if ((await more.count()) > 0) {
      await more.click();
      await page.waitForTimeout(300);
      await shot(page, "10c-phone-walls-more");
      await page.keyboard.press("Escape");
    }
    await page.getByTestId("board-walls-done").click();
    await expect(page.getByTestId("board-walls")).toHaveCount(0);
    await verb(page, "fog");
    await expect(page.getByTestId("board-fog")).toBeVisible();
    await page.getByTestId("board-fog-shape-brush").click();
    await page.waitForTimeout(400);
    await shot(page, "10d-phone-fog");
  });

  test("a player's play view, fogged and paused (08)", async ({ app, page }) => {
    await openPlayer(app);
    await openScene(page, true);
    await expect(page.getByTestId("board-play-token").first()).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, "08a-phone-player-fog");
    await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["cena"], "Mundo"));
    await expect(page.getByTestId("board-play-paused")).toHaveText("Cena pausada pelo mestre");
    await page.waitForTimeout(300);
    await shot(page, "08-phone-player-fog-and-pause");
    await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-play")).toBeHidden();
    await page.waitForTimeout(800);
    await shot(page, "08b-phone-player-board-fog");
  });
});
