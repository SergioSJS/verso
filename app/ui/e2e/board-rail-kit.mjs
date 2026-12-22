// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the mode rail's later specs share (ADR 0124, R3, R4, R8 and solo
// play's pause): a board with one scene (a map, a token, a note's card
// beside), opened at a table or alone in a folder
// of this computer; and the boxes a layout test compares.

import { expect } from "./fixtures.mjs";
import { drawDungeon, WALLS } from "./board-vtt-dungeon.mjs";

export const OUT = process.env.SHOTS;
/** A folder synced with its server, the owner's (the board's room comes up). */
const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "owner", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
export const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };

/** One scene (Cripta), its map, a token and a note's card beside it; a
 *  second scene (Torre) far to the right when `two`. */
export function boardOf({ two = false, token = true } = {}) {
  const nodes = [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS } } },
    { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 1400, height: 980 },
    ...(token ? [{ id: "t1", type: "file", file: "Mundo/Heroina.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } }] : []),
    { id: "pista", type: "file", file: "Mundo/Pista.md", x: 1500, y: 100, width: 260, height: 160 },
  ];
  if (two) {
    nodes.push({ id: "torre", type: "group", label: "Torre", x: 3000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } });
    nodes.push({ id: "t2", type: "file", file: "Mundo/Heroina.md", x: 3140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } });
  }
  return { nodes, edges: [] };
}

/** A board in Obsidian's own layout (another is asked about when saved). */
export function layout(value, depth = 0) {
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

/** The board opened (the rail is always on since R7; `rail: false` only
 *  skips waiting for it): at a table as `seat` (owner or player), or `solo`
 *  in a folder of this computer with no table. */
export async function furnish(app, { seat = "owner", solo = false, board = boardOf(), rail = true, live = false, reader = false, page = "", mine = true, lens = "" } = {}) {
  // `page: "web"`: as a server's page has the window (the browser's Back).
  await app.open((solo ? "?vault=empty" : `?vault=empty&table=${seat}`) + (page ? `&page=${page}` : "") + (lens ? `&lens=${lens}` : ""));
  // `live`: the folder syncs with its server and the board's room is up
  // (the game master's Trazer todos aqui needs a room).
  if (live) {
    await app.page.evaluate((reader) => {
      window.__harness.rooms.up = true;
      // `reader`: a player who only sees the board, in its room.
      if (reader) window.__harness.rooms.reader = true;
    }, reader);
    await app.page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
  }
  await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Mundo/Pista.md", "# Pista\n\nUma pegada no barro.\n");
  await drawDungeon(app.page, "Mundo/mapa.png");
  await app.writeOutside("Mundo/Cena.canvas", layout(board));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Pista.md", "Mundo/Cena.canvas", "Mundo/mapa.png"], true);
  if (!solo) {
    await app.page.evaluate(([mine, lens]) => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      // The player (Ana) edits the heroine's sheet: its tokens are hers to move.
      // `mine: false`: she only reads it.
      c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: mine ? { kind: "player", account: "acc-ana" } : { kind: "none" } });
      // `lens`: *See as player* reads as her and edits nothing.
      if (lens) c.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map() });
      else if (mine) c.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map([["acc-ana", "edit"]]) });
      window.__harness.emit("campaign-changed", { paths: [] });
    }, [mine, lens]);
  }
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  if (rail) await expect(app.page.getByTestId("board-rail")).toBeVisible();
}

export const pressed = (page) => page.getByTestId("board-rail").locator('.board-rail-btn[aria-pressed="true"]').getAttribute("data-mode");
export const shoot = async (page, info, name) => {
  if (OUT && ["chromium", "phone-webkit"].includes(info.project.name)) await page.screenshot({ path: `${OUT}/${name}-${info.project.name}.png` });
};
/** Two boxes overlap (by more than a pixel). */
export const overlap = (a, b) => Boolean(a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1);
/** `a` lies inside `b` (within a pixel). */
export const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;

/** Each visible box of the rail's parts, by name: what must never lie over
 *  another (the rail, its sub-rail, the foot's line, the top bar, notes). */
export async function railBoxes(page) {
  const out = {};
  for (const [name, sel] of [
    ["rail", '[data-testid="board-rail"]'],
    ["sub", '[data-testid="board-rail-sub"]'],
    ["foot", ".board-edit-foot"],
    ["bar", '[data-testid="board-scene-bar"], [data-testid="board-scene-bar-player"]'],
    ["pause", '[data-testid="board-pause-note"]'],
  ]) {
    const l = page.locator(sel).first();
    out[name] = (await l.count()) > 0 && (await l.isVisible()) ? await l.boundingBox() : null;
  }
  return out;
}
