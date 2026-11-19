// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The player window (ADR 0121 item 13, step T7b'), as lesson 26's "A window for
// the players' screen" teaches it: the lens's page opened for a screen shows one
// scene on a screen of its own — no way back to a board, whose eyes it shows,
// full screen by a button or F — draws only what it is served (a hidden thing is
// never drawn, even if the window held one), follows the game master's "Bring
// everyone here", and waits, saying so, until there is a scene. The page is
// marked by the lens's page (`lensPage.ts`) with the attributes set here; what the
// server serves it is `tests_lens_play.rs` and e2e-server/board-play-window.

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const BOARD = "Cena.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 1400, height: 1000 };
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin", bar: false } } };
const HID = { id: "g2", type: "file", file: "Goblin.md", x: 420, y: 140, width: 70, height: 70, verso: { secret: true, token: { size: 1, name: "Emboscada" } } };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n";

/** The board's own layout (a room is joined only for a file laid out as Verso lays it). */
function laid(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => laid(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + laid(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${laid(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${laid(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}
const layout = (nodes) => laid({ nodes, edges: [] });

/** The page as the lens's page makes it for a screen. */
async function asWindow(page, scene = null) {
  await page.evaluate((s) => {
    const d = document.documentElement.dataset;
    d.playWindow = "1";
    d.playAs = "Bia";
    if (s) d.playScene = s;
  }, scene);
}

async function openBoard(app, nodes, { scene = null, live = true } = {}) {
  await app.open("");
  if (live) {
    await app.page.evaluate(() => (window.__harness.rooms.up = true));
    await app.page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await asWindow(app.page, scene);
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mapa.png", PNG]);
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside(BOARD, layout(nodes));
  await app.folderChanged(["Goblin.md", BOARD, "Mapa.png"], true);
  await expect(app.page.locator("#notes")).toContainText(BOARD);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const stage = (page) => page.getByTestId("board-play-stage");
const scroll = async (page) => (await stage(page).getAttribute("data-scroll")).split(",").map(Number);
const zoom = async (page) => Number(await stage(page).getAttribute("data-zoom"));

test("the window opens the scene by itself, with no way back to a board, saying whose eyes", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE, HID]);
  await expect(page.getByTestId("board-play")).toBeVisible();
  await expect(page.getByTestId("board-play-as")).toHaveText("Vendo como Bia");
  // It fills the page, over whatever the app draws.
  const box = await page.getByTestId("board-play").boundingBox();
  const vp = page.viewportSize();
  expect(Math.round(box.width)).toBe(vp.width);
  expect(Math.round(box.height)).toBe(vp.height);
  await expect(page.getByTestId("board-play-prepare")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-play")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-bring")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-window")).toHaveCount(0);
  await expect(page.getByTestId("board-play-bring")).toHaveCount(0);
  // Esc gives nothing back: there is no board to give.
  await page.getByTestId("board-play-stage").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-play")).toBeVisible();
  // A hidden token is never drawn here, even held: it is not the game master's.
  await expect(page.getByTestId("board-play-token")).toHaveCount(1);
  await expect(page.getByTestId("board-play-said")).toHaveText("1 token na cena");
  expect(await page.getByTestId("board-play").innerHTML()).not.toContain("Emboscada");
  // The map and the grid answer the keys and the drag as the play view does.
  await expect(page.getByTestId("board-play-map-view")).toBeVisible();
  const z0 = await zoom(page);
  await stage(page).focus();
  await page.keyboard.press("+");
  await expect.poll(() => zoom(page)).toBeGreaterThan(z0);
});

test("no chrome of the app lies over Jogar's bar: the scene's menu and whose eyes are the top of the page (scenario 15, 2026-11-18)", async ({ app, page }) => {
  // Two scenes: the bar carries the scene's menu, which the pane's tab covered.
  const OTHER = { ...GROUP, id: "torre", label: "Torre", x: 2000 };
  await openBoard(app, [GROUP, OTHER, MAP, ONE]);
  const bar = page.getByTestId("board-play-bar");
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("board-play-scene")).toBeVisible();
  await expect(page.getByTestId("board-play-as")).toHaveText("Vendo como Bia");
  // Every point along the bar, and the middle of the menu and of the words,
  // is the bar's own: elementFromPoint hits nothing of the app behind it.
  const b = await bar.boundingBox();
  const pts = [0.02, 0.04, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((f) => [b.x + b.width * f, b.y + b.height / 2]);
  for (const id of ["board-play-scene", "board-play-as", "board-play-full"]) {
    const r = await page.getByTestId(id).boundingBox();
    pts.push([r.x + r.width / 2, r.y + r.height / 2], [r.x + 3, r.y + r.height / 2]);
  }
  const hits = await page.evaluate((ps) => ps.map(([x, y]) => {
    const e = document.elementFromPoint(x, y);
    return { x: Math.round(x), y: Math.round(y), mine: e?.closest('[data-testid="board-play-bar"]') !== null, what: e ? `${e.tagName}.${e.className}` : "none" };
  }), pts);
  for (const h of hits) expect(h.mine, JSON.stringify(h)).toBe(true);
  // The pane's tabs are not drawn in this window at all.
  await expect(page.locator(".pane .tab-name").filter({ visible: true })).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/player-window-bar.png`, clip: { x: 0, y: 0, width: page.viewportSize().width, height: 120 } });
});

test("full screen is a button and F, said and toggled", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE]);
  const full = page.getByTestId("board-play-full");
  await expect(full).toHaveAttribute("aria-pressed", "false");
  await expect(full).toHaveAttribute("aria-label", "Tela cheia");
  await full.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(full).toHaveAttribute("aria-label", "Sair da tela cheia");
  await page.getByTestId("board-play-stage").focus();
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(full).toHaveAttribute("aria-pressed", "false");
});

test("it follows the game master's bring: the camera goes there, said politely, and Back returns", async ({ app, page }) => {
  await openBoard(app, [GROUP, MAP, ONE]);
  const z0 = await zoom(page);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [100, 100, 200, 150], n: 1 } }));
  await expect(page.getByTestId("board-bring-said")).toHaveText("O mestre moveu a sua visão.");
  await expect.poll(() => zoom(page), { timeout: 4000 }).toBeGreaterThan(z0 * 2);
  // Still the window: nothing handed over to the board.
  await expect(page.getByTestId("board-play")).toBeVisible();
  await page.getByTestId("board-bring-back").click();
  await expect.poll(() => zoom(page), { timeout: 4000 }).toBeCloseTo(z0, 3);
  // A place off the scene moves nothing (there is no board to hand over to), and no lock: the viewer can still pan.
  const s0 = await scroll(page);
  await page.evaluate(() => window.__harness.rooms.tell("Cena.canvas", "Mestre", { bring: { rect: [9000, 9000, 300, 200], n: 2 } }));
  await page.waitForTimeout(700);
  expect(await scroll(page)).toEqual(s0);
  await expect(page.getByTestId("board-play")).toBeVisible();
});

test("with no scene served it waits and says so; the scene opens when it comes", async ({ app, page }) => {
  await openBoard(app, [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 50, height: 50 }], { live: false });
  await expect(page.getByTestId("board-play-wait")).toBeVisible();
  await expect(page.getByTestId("board-play-wait")).toContainText("Esperando o mestre mostrar uma cena");
  await expect(page.getByTestId("board-play-stage")).toHaveCount(0);
  await app.writeOutside(BOARD, layout([GROUP, MAP, ONE]));
  await app.folderChanged([BOARD], true);
  await expect(page.getByTestId("board-play-stage")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("board-play-wait")).toHaveCount(0);
});

test("a plain board window (not the player window) keeps its own play view and its way back", async ({ app, page }) => {
  await app.open("");
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mapa.png", PNG]);
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside(BOARD, layout([GROUP, MAP, ONE]));
  await app.folderChanged(["Goblin.md", BOARD, "Mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await expect(page.getByTestId("board-play")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-play")).toBeVisible();
  // Outside a table on a server there is no player to choose: no button for it.
  await expect(page.getByTestId("board-scene-bar-window")).toHaveCount(0);
});
