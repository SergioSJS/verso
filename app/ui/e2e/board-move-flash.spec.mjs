// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's board while her token moves (the maintainer's phone test of
// 2026-11-22, a release APK: Ana in a dark scene with token vision, fog
// over what she never saw, a torch): "the parts in shadow her token has
// not seen yet flash white". Each move brings the server's new squares;
// the board dropped the scene's fog until the new squares were decoded (a
// frame or more of the board's paper where nothing is served), and each
// map tile whose squares changed until the server sent it again. Sampled
// on every frame the browser paints, from before the new squares come
// until after they are drawn:
//
// - a square covered before and after stays covered solid in every frame
//   (never the paper under it, never the map);
// - the map's tiles under her clear squares stay drawn in every frame.
//
// A computer and a phone, in Chromium and WebKit.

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

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };

/** Her squares (20 × 20 of 50 units): covered from column `from` on, in
 *  sight a disc round (cx, cy) of `r` squares, the rest explored. */
const served = (page, from, cx, cy, r) =>
  page.evaluate(
    async ([from, cx, cy, r]) => {
      const [cols, rows] = [20, 20];
      const pack = async (on) => {
        const p = new Uint8Array(Math.ceil((cols * rows) / 8));
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (on(x, y)) p[(y * cols + x) >> 3] |= 1 << ((y * cols + x) & 7);
        const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
        let bin = "";
        for (const b of z) bin += String.fromCharCode(b);
        return btoa(bin);
      };
      return { v: 1, step: 50, cols, rows, bits: await pack((x) => x >= from), sight: await pack((x, y) => x < from && Math.hypot(x - cx, y - cy) <= r) };
    },
    [from, cx, cy, r],
  );

/** Every painted frame for `ms`: the fog canvas's alpha at a board point
 *  covered all along, and whether a map tile is drawn under a clear one. */
const sample = (page, covered, clear, ms) =>
  page.evaluate(
    ([covered, clear, ms]) =>
      new Promise((done) => {
        const rows = [];
        const t0 = performance.now();
        const at = ([bx, by]) => {
          const s = window.__VERSO_TEST__.board.getAppState();
          const r = document.querySelector(".excalidraw").getBoundingClientRect();
          return [r.left + (bx + s.scrollX) * s.zoom.value, r.top + (by + s.scrollY) * s.zoom.value];
        };
        const frame = () => {
          const c = document.querySelector('[data-testid="board-scene-grid"]');
          const cr = c.getBoundingClientRect();
          const [x, y] = at(covered);
          const d = c.getContext("2d").getImageData(Math.round((x - cr.left) * (c.width / cr.width)), Math.round((y - cr.top) * (c.height / cr.height)), 1, 1).data;
          const [tx, ty] = at(clear);
          // The tiles are drawn on the table's canvas (2026-11-23): painted there.
          const mc = document.querySelector('[data-testid="board-scene-map"]');
          const mr = mc.getBoundingClientRect();
          const tile = mc.width > 0 && mc.getContext("2d").getImageData(Math.round((tx - mr.left) * (mc.width / mr.width)), Math.round((ty - mr.top) * (mc.height / mr.height)), 1, 1).data[3] > 0;
          rows.push({ ms: Math.round(performance.now() - t0), a: d[3], tile, fog: c.dataset.fogMs ?? null });
          if (performance.now() - t0 < ms) requestAnimationFrame(frame);
          else done(rows);
        };
        requestAnimationFrame(frame);
      }),
    [covered, clear, ms],
  );

test("a player's fog and map tiles stay drawn in every frame while the server's new squares come (the phone test of 2026-11-22) @layout", async ({ app, page }, info) => {
  test.skip(/tablet/.test(info.project.name), "a computer's and a phone's");
  await page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty&table=player");
  await page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
    // The server holds the map's tiles: every tile asked is a red square,
    // answered a moment later (a server across a network).
    const red = document.createElement("canvas");
    red.width = red.height = 256;
    const g = red.getContext("2d");
    g.fillStyle = "#ff0000";
    g.fillRect(0, 0, 256, 256);
    const data = red.toDataURL("image/png").split(",")[1];
    const h = window.__harness.core.handlers;
    h.table_fog_map = () => ({ state: "ready", width: 1000, height: 1000, levels: 3, tile: 256, x: 0, y: 0, w: 1000, h: 1000, picture: "zqmapa" });
    h.table_fog_tiles_get = (a) => new Promise((ok) => setTimeout(() => ok(a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data, later: false }))), 120));
  });
  const fog = await served(page, 10, 3, 10, 4);
  const scene = { id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: 1000, height: 1000, verso: { scene: { version: 1, grid: GRID, vision: {}, fog } } };
  const ana = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 150, y: 500, width: 50, height: 50, verso: { token: { size: 1, name: "Ana" } } };
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await app.writeOutside(PATH, layout({ nodes: [scene, ana], edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  await expect.poll(() => page.evaluate(() => !!window.__VERSO_TEST__.boardRoom?.shadow)).toBe(true);
  // The scene whole in view.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const z = Math.min(s.width, s.height - 160) / 1060;
    a.updateScene({ appState: { zoom: { value: z }, scrollX: 30 / z, scrollY: 80 / z } });
  });
  await app.settledView();
  // Her tiles and her squares drawn: the right half covered solid.
  await expect(page.getByTestId("board-fog-map")).toHaveAttribute("data-tiles", /^[1-9]/);
  const covered = [875, 525];
  const clear = [125, 125];
  await expect.poll(async () => (await sample(page, covered, clear, 0))[0], { timeout: 8000 }).toMatchObject({ a: 255, tile: true });
  await page.waitForTimeout(400);

  // Three answers of the server in a row, as three steps east bring them:
  // her sight moves on, the covered part shrinks.
  for (const [from, cx] of [
    [12, 5],
    [14, 7],
    [16, 9],
  ]) {
    const rows = sample(page, covered, clear, 700);
    const next = await served(page, from, cx, 10, 4);
    await page.evaluate(
      ([path, fog]) => {
        const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "cena");
        const canvas = structuredClone(e.customData.canvas);
        canvas.verso.scene.fog = fog;
        window.__harness.rooms.serve(path, { ...e, customData: { ...e.customData, canvas }, version: e.version + 1, versionNonce: e.versionNonce + 1 });
      },
      [PATH, next],
    );
    const got = await rows;
    const bare = got.filter((r) => r.a < 250);
    const gone = got.filter((r) => !r.tile);
    expect(got.length, "frames sampled").toBeGreaterThan(3);
    expect(bare, `covered at column ${from}: frames where her covered square showed what is under it (${JSON.stringify(bare.slice(0, 6))})`).toEqual([]);
    expect(gone, `covered at column ${from}: frames with no map tile under her clear square (${JSON.stringify(gone.slice(0, 6))})`).toEqual([]);
  }
  // Her decoded squares are not kept one a move (a phone's web view stops
  // drawing canvases once too many are held): the scene's, and no more.
  expect(Number(await page.getByTestId("board-scene-grid").getAttribute("data-fog-kept")), "pictures of her squares held").toBeLessThanOrEqual(2);
  // The new squares did land: the column just uncovered (750 to 800) is
  // no longer covered (its edge is drawn a pixel or two inside it).
  await expect.poll(async () => (await sample(page, [760, 125], clear, 0))[0].a, { timeout: 8000 }).toBeLessThan(200);
});
