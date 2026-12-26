// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Photographs of the fixes of 2026-11-18 after the real-server test (never
// asserted: they are looked at). Runs only with SHOTS set, in chromium:
//
// - a player's token after a teleport: drawn at the landing in the Torre,
//   the view centred on it, the edge of her round sight soft (far and close);
// - the game master "Vendo como" a token: the goblin out of its sight under
//   its shade;
// - his point's name beside a token standing on the point, not under it.
// On the one board, in Tokens mode, since Jogar was removed (ADR 0124 R7).

import { test, expect } from "./fixtures.mjs";

test.skip(!process.env.SHOTS, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});
const DIR = process.env.SHOTS;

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const cripta = (extra = {}) => ({ id: "cripta", type: "group", label: "Cripta dos Sussurros", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const torre = (extra = {}) => ({ id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, ...extra } } });
const LINKED_CRIPTA = [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }];
const LINKED_TORRE = [{ id: "tp-bbbbbbbb", at: [245, 245], to: "tp-aaaaaaaa", shown: true }];

/** Squares packed as the core packs them. */
const pack = (page, cols, rows, on) =>
  page.evaluate(
    async ([src, cols, rows]) => {
      const f = new Function("c", "r", `return (${src})(c, r)`);
      const p = new Uint8Array(Math.ceil((cols * rows) / 8));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (f(c, r)) p[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
      const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
      let bin = "";
      for (const b of z) bin += String.fromCharCode(b);
      return btoa(bin);
    },
    [String(on), cols, rows],
  );

async function openBoard(app, path, nodes, notes) {
  for (const n of notes) await app.writeOutside(n, "# Nota\n");
  await app.writeOutside(path, layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, path], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** A key on the token `id`: selected by a click in Tokens mode, then the key. */
async function keyOn(app, id, key) {
  const c = await app.centerOf(id);
  await app.page.mouse.click(c.x, c.y);
  await expect.poll(() => app.page.evaluate((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true, id)).toBe(true);
  await app.page.getByTestId("board-tokens-mode").focus();
  await app.page.keyboard.press(key);
}

const cripta800 = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 800, st.height / 800);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 350, scrollY: st.height / (2 * zoom) - 350 } });
  });

test("a player's token after a teleport: at the landing, centred, her round sight soft", async ({ app, page }) => {
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
    window.__harness.rooms.teleports = [
      { id: "cripta", rect: [0, 0, 700, 700], points: [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }] },
      { id: "torre", rect: [1000, 0, 1700, 700], points: [{ id: "tp-bbbbbbbb", at: [1245, 245], to: "tp-aaaaaaaa", shown: true }] },
    ];
  });
  const synced = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), synced);
  await app.emit("sync-status", synced);
  // Her sight in the Torre as the server serves it: a disc of 15 fine
  // squares round the landing, cut by a wall's shadow on its left.
  const [cols, rows] = [88, 88];
  const sight = "(c, r) => Math.hypot(c + 0.5 - 30.6, r + 0.5 - 30.6) < 15 && !(c < 26 && Math.abs(r + 0.5 - 30.6) > (30.6 - c) * 0.35)";
  const fog = { v: 1, step: 8, cols, rows, bits: await pack(page, cols, rows, `(c, r) => !((${sight})(c, r))`), sight: await pack(page, cols, rows, sight) };
  const ana = { id: "t1", type: "file", file: "Mundo/Ana.md", x: 140, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: "Ana" } } };
  await openBoard(app, "Mundo/Cena.canvas", [cripta({ teleports: LINKED_CRIPTA.map(({ id, at, shown }) => ({ id, at, shown })) }), torre({ teleports: LINKED_TORRE.map(({ id, at, shown }) => ({ id, at, shown })), vision: {}, fog }), ana], ["Mundo/Ana.md"]);
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  if (await page.getByTestId("board-rail-help-ok").isVisible()) await page.getByTestId("board-rail-help-ok").click();
  await keyOn(app, "t1", "ArrowRight");
  await expect(page.getByTestId("board-teleport-said")).toHaveText("Ana chegou à cena Torre", { timeout: 8000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${DIR}/1-player-after-teleport.png` });
  // Closer: the board's own zoom, about the view's middle (Jogar's + went with it).
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const z = st.zoom.value;
    const mid = { x: st.width / (2 * z) - st.scrollX, y: st.height / (2 * z) - st.scrollY };
    const nz = z * 2.5;
    a.updateScene({ appState: { zoom: { value: nz }, scrollX: st.width / (2 * nz) - mid.x, scrollY: st.height / (2 * nz) - mid.y } });
  });
  await page.waitForTimeout(800);
  await page.locator(".board-canvas").screenshot({ path: `${DIR}/2-player-torre-soft-edge-close.png` });
});

test("the game master seeing as a token: the goblin out of its sight not drawn; a point's name beside a token on it", async ({ app, page }) => {
  await app.open("?vault=empty");
  const hero = { id: "t1", type: "file", file: "Heroina.md", x: 140, y: 210, width: 70, height: 70, verso: { token: { size: 1, name: "Heroina" } } };
  const gob = { id: "t-gob", type: "file", file: "Goblin.md", x: 490, y: 420, width: 70, height: 70, verso: { token: { size: 1, name: "Goblin" } } };
  // Bia stands on the point (its cell's middle, 245, 105).
  const bia = { id: "t-bia", type: "file", file: "Bia.md", x: 210, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: "Bia" } } };
  await openBoard(app, "Cena.canvas", [cripta({ teleports: LINKED_CRIPTA, vision: {} }), torre({ teleports: LINKED_TORRE, vision: {} }), hero, gob, bia], ["Heroina.md", "Goblin.md", "Bia.md"]);
  await cripta800(page);
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/3-gm-sees-all-label-beside-token.png` });
  // Fog mode: a token picked shows what its player sees (2026-11-19).
  await page.getByTestId("board-scene-bar-fog-mode").click();
  const b = await app.centerOf("t1");
  await page.mouse.click(b.x, b.y);
  await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${DIR}/4-gm-vendo-como-heroina.png` });
});
