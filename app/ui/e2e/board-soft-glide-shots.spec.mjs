// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Photographs of the maintainer's two asks of 2026-11-18, taken from the
// harness (never asserted: they are looked at). Runs only with SHOTS set,
// in chromium; SHOT_PHASE names the run ("antes" for the code before).
//
// - "o raio de visão está todo quadriculado": a player's scene with vision
//   at the fine squares the server serves (8 units), on the board, far and
//   close — the edge of her sight and of what she explored;
// - "o movimento com WASD está seco": frames 25 ms apart (the page's clock
//   held and moved on by hand) of a key step in Tokens mode, of a step the
//   room refuses, and of a key held down; with each frame, where the token
//   is drawn (its `transform` and `translate`).
// On the one board since Jogar was removed (ADR 0124 R7).

import { writeFileSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

test.skip(!process.env.SHOTS, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});
const DIR = process.env.SHOTS;
const PHASE = process.env.SHOT_PHASE === "antes" ? "antes" : "depois";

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

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };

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

test("the edge of a player's sight and of what she explored, on the board", async ({ app, page }) => {
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  // 400 × 400 units in squares of 8 (the server's fine squares): her sight
  // round the token cut by a wall on the right and a corner, what she
  // explored a wider ring with a corridor, the rest covered.
  const [cols, rows] = [50, 50];
  const sight = "(c, r) => Math.hypot(c - 17, r - 17) < 11 && !(c > 24 && r < 14) && !(c + r > 40 && c > r + 4)";
  const explored = "(c, r) => (Math.hypot(c - 17, r - 17) < 19 || (r > 30 && r < 36 && c < 46)) && !(c > 24 && r < 14 && c < 30)";
  const covered = await pack(page, cols, rows, `(c, r) => !((${sight})(c, r) || (${explored})(c, r))`);
  const seen = await pack(page, cols, rows, sight);
  const fog = { v: 1, step: 8, cols, rows, bits: covered, sight: seen };
  const scene = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 400, height: 400, verso: { scene: { version: 1, grid: GRID, vision: {}, fog } } };
  const hero = { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 110, y: 110, width: 50, height: 50, verso: { token: { size: 1, name: "Heroína" } } };
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [scene, hero], edges: [] }));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  if (await page.getByTestId("board-rail-help-ok").isVisible()) await page.getByTestId("board-rail-help-ok").click();
  await page.waitForTimeout(800);
  await page.locator(".board-canvas").first().screenshot({ path: `${DIR}/soft-${PHASE}-1-board.png` });
  // Her board, close on the sight's edge.
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 3 }, scrollX: -60, scrollY: -40 } }));
  await page.waitForTimeout(800);
  await page.locator(".board-canvas").first().screenshot({ path: `${DIR}/soft-${PHASE}-3-board-close.png` });
});

const STEP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: { ...GRID, size: 70 } } } };

async function openSteps(app, page) {
  await app.writeOutside("Heroina.md", "# Heroína\n");
  await app.writeOutside("Cena.canvas", layout({ nodes: [STEP, { id: "t1", type: "file", file: "Heroina.md", x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } }], edges: [] }));
  await app.folderChanged(["Heroina.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  // The token selected by a click in Tokens mode; the keys go to its layer.
  const c = await app.centerOf("t1");
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().selectedElementIds.t1 === true)).toBe(true);
  await page.getByTestId("board-tokens-mode").focus();
}

/** Frames 25 ms apart of what a key does, the clock held between them. */
async function frames(page, name, keys, n) {
  const t = page.locator('[data-testid="board-token"][data-token="t1"]');
  const box = await page.locator(".board-canvas").first().boundingBox();
  const clip = { x: box.x, y: box.y, width: Math.min(560, box.width), height: Math.min(420, box.height) };
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const log = [];
  for (let i = 0; i < n; i++) {
    if (keys[i]) await page.keyboard.press(keys[i]);
    log.push({ ms: i * 25, key: keys[i] ?? null, at: await t.evaluate((e) => (e.closest('[style*="transform"]') ?? e).style.transform), translate: await t.evaluate((e) => (e.closest('[style*="translate"]') ?? e).style.translate || "none") });
    await page.screenshot({ path: `${DIR}/glide-${PHASE}-${name}-${String(i).padStart(2, "0")}.png`, clip });
    await page.clock.runFor(25);
  }
  await page.clock.resume();
  writeFileSync(`${DIR}/glide-${PHASE}-${name}.json`, JSON.stringify(log, null, 1));
}

test("a key step in Tokens mode, frame by frame; a key held down", async ({ app, page }) => {
  await app.open("");
  await openSteps(app, page);
  // The page's clock taken over once the board is open (the quick
  // switcher's own timers ran late under it).
  await page.clock.install();
  await frames(page, "step", ["ArrowRight"], 10);
  // Held: a step every 50 ms (a key's repeat), five of them.
  await frames(page, "held", ["d", null, "d", null, "d", null, "d", null, "d", null, null, null, null, null], 14);
});

test("a step the room refuses, frame by frame", async ({ app, page }) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
  });
  const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await openSteps(app, page);
  await expect.poll(() => page.evaluate(() => !!window.__VERSO_TEST__.boardRoom?.resolved().has("t1"))).toBe(true);
  await page.clock.install();
  await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "blocked: the token cannot go there", id: "t1" }));
  await page.getByTestId("board-tokens-mode").focus();
  await frames(page, "refused", ["ArrowDown"], 10);
});
