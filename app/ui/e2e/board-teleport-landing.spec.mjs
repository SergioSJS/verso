// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a teleport lands (landing.ts, the play test of 2026-12-22), against
// the harness: two tokens that take one stair stand side by side, and a far
// end with no room for the token leaves it where it is and says why, to the
// game master (judged here) and to a player (the room's word).

import { test, expect } from "./fixtures.mjs";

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

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const NICHE = [[210, 210, 280, 210], [280, 210, 280, 280], [280, 280, 210, 280], [210, 280, 210, 210]];
const scene = (id, label, x, teleports, walls = []) => ({ id, type: "group", label, x, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports, ...(walls.length ? { walls: { version: 1, segments: walls.map((line, i) => ({ id: `w${i}`, line })) } } : {}) } } });
const cripta = () => scene("cripta", "Cripta", 0, [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }]);
const torre = (walls) => scene("torre", "Torre", 1000, [{ id: "tp-bbbbbbbb", at: [245, 245] }], walls);
const tok = (id, note, x, y, size = 1) => ({ id, type: "file", file: `Mundo/${note}.md`, x, y, width: 70 * size, height: 70 * size, verso: { token: { size, name: note } } });
const FULL = "Não há espaço do outro lado: o token fica onde está.";
const BOARD = "Mundo/Cena.canvas";

async function openBoard(app, nodes, notes) {
  for (const n of notes) await app.writeOutside(n, "---\ntipo: personagem\n---\n# Herói\n");
  await app.writeOutside(BOARD, layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, BOARD], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The token `id` selected by a click, then `key` on the Tokens layer. */
async function keyOn(app, id, key) {
  const c = await app.centerOf(id);
  await app.page.mouse.click(c.x, c.y);
  await expect.poll(() => app.page.evaluate((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true, id)).toBe(true);
  await app.page.getByTestId("board-tokens-mode").focus();
  await app.page.keyboard.press(key);
}

const at = (page, id) =>
  page.evaluate((i) => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
    return e ? [e.x, e.y] : null;
  }, id);

async function asMaster(app) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate((b) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, BOARD);
}

const NOTES = ["Mundo/Heroina.md", "Mundo/Vilao.md"];

test.describe("where a teleport lands", () => {
  test("two tokens that take the same stair stand side by side", async ({ app, page }) => {
    await asMaster(app);
    await openBoard(app, [cripta(), torre(), tok("t1", "Heroina", 140, 70), tok("t2", "Vilao", 210, 140)], NOTES);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await keyOn(app, "t1", "ArrowRight");
    await expect.poll(() => at(page, "t1")).toEqual([1210, 210]);
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      const zoom = Math.min(st.width / 800, st.height / 800);
      a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 350, scrollY: st.height / (2 * zoom) - 350 } });
    });
    await keyOn(app, "t2", "ArrowUp");
    await expect.poll(async () => (await at(page, "t2"))?.[0] > 1000).toBe(true);
    const [x, y] = await at(page, "t2");
    expect([x, y]).not.toEqual([1210, 210]);
    expect(Math.abs(x - 1210)).toBeLessThanOrEqual(70);
    expect(Math.abs(y - 210)).toBeLessThanOrEqual(70);
    expect(await at(page, "t1")).toEqual([1210, 210]);
  });

  test("no room there: the game master's token stays, and he is told why on the board", async ({ app, page }) => {
    await asMaster(app);
    await openBoard(app, [cripta(), torre(NICHE), tok("t1", "Heroina", 70, 70, 2)], NOTES);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await keyOn(app, "t1", "ArrowRight");
    const said = page.getByTestId("board-move-said");
    await expect(said).toHaveText(FULL);
    await expect(said).toHaveAttribute("data-shown", "1");
    expect(await at(page, "t1")).toEqual([70, 70]);
    await page.screenshot({ path: `${process.env["SHOTS"] ?? "e2e/results"}/landing-full.png` });
  });

  test("no room there, told a player by the room", async ({ app, page }) => {
    await app.open("?vault=empty&table=player");
    await page.evaluate(() => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
      window.__harness.emit("campaign-changed", { paths: [] });
      window.__harness.rooms.up = true;
      window.__harness.rooms.shadow = true;
    });
    await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
    await openBoard(app, [cripta(), torre(), tok("t1", "Heroina", 140, 70)], NOTES);
    await expect
      .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow }; }))
      .toEqual({ room: true, shadow: true });
    await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "blocked there: no room for the token", id: "t1" }));
    await keyOn(app, "t1", "ArrowRight");
    await expect(page.getByTestId("board-move-said")).toHaveText(FULL);
    await expect.poll(() => at(page, "t1")).toEqual([140, 70]);
  });
});
