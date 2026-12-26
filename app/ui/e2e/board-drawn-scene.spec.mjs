// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drawn frame made a scene, with fog and vision (the maintainer's
// decision of 2026-11-19: "pq não posso transformar um quadro da
// ferramenta de quadro em uma cena? deveria ser possível"), against the
// harness:
// - "Fazer uma cena" on a frame with no picture marks the scene drawn, says
//   its drawing is its map, and the scene offers fog;
// - the game master's window cuts the frame's drawing into the tiles the
//   server asks for (a red room drawn: red pixels in them; a hidden blue
//   one: none), at two pixels a board unit, by the stamp the server gave;
// - a table player's board (desktop and 390 × 844; Jogar is gone, ADR 0124
//   R7) draws those tiles where the frame lies — painted pixels on the
//   screen — and never says the scene has no map.
// That a player is never served the drawing's strokes, nor a tile under the
// fog or of an older drawing, is the server's: canaries in
// `crates/verso-server/src/tests_board_drawn_scene.rs` and the server suite's
// `e2e-server/board-drawn-scene.spec.mjs`.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const base = (id, type, x, y, w, h, more = {}) => ({ id, type, x, y, width: w, height: h, angle: 0, strokeColor: "#e03131", backgroundColor: "#e03131", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: "cena", roundness: null, seed: 7, version: 2, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more });
const RED = base("sala", "rectangle", 40, 60, 200, 150);
const HIDDEN = base("cofre", "rectangle", 360, 60, 200, 150, { strokeColor: "#1971c2", backgroundColor: "#1971c2", customData: { verso: { secret: true } } });

/** A board file as Verso writes it: tabs, scalars inline. */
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

/** A table the harness's `who` sits at, the board released. */
async function atTable(app, who, board) {
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate((b) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, board);
}

/** The red and blue pixels (opaque enough) of PNG or WebP tiles, base64. */
const colours = (page, tiles) =>
  page.evaluate(async (list) => {
    let [red, blue] = [0, 0];
    for (const d of list) {
      // Decoded here: the page's policy refuses a fetch of a data: address.
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))]));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        if (px[i] > 180 && px[i + 1] < 90 && px[i + 2] < 90) red++;
        if (px[i + 2] > 150 && px[i] < 80) blue++;
      }
    }
    return { red, blue };
  }, tiles);

test("a frame with a drawing made a scene: fog offered, and his window cuts the drawing — never a hidden shape — into the tiles", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "the game master's computer");
  const board = "Mundo/Cena.canvas";
  await atTable(app, "owner", board);
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    const got = (window.__drawnPuts = []);
    let ready = false;
    // As the server answers a drawn scene with fog: no picture, needed, the
    // drawing's stamp; the tiles kept as they come.
    h.table_fog_tiles = (a) => ({ picture: "", hash: "zqstamp", needed: a.scene === "cena", ready, have: 0, total: 0 });
    h.table_fog_tiles_put = (a) => {
      if (a.upload.hash !== "zqstamp") throw { kind: "refused", message: "the drawing changed since it was cut: cut it again" };
      got.push({ w: a.upload.width, h: a.upload.height, last: a.upload.last, tiles: a.upload.tiles });
      ready ||= a.upload.last;
      return { picture: "", hash: "zqstamp", needed: true, ready, have: 0, total: 0 };
    };
  });
  const frame = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400 };
  await app.writeOutside(board, layout({ nodes: [frame], edges: [], verso: { version: 1, drawing: [RED, HIDDEN] } }));
  await app.folderChanged([board], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // The frame selected: "Fazer uma cena", named.
  await app.select("cena");
  await page.getByTestId("board-tool-scene").click();
  await expect(page.locator("#status")).toContainText(/o desenho dentro dela é o mapa|the drawing inside it is its map/);
  await expect.poll(async () => JSON.parse(await app.file(board)).nodes.find((n) => n.id === "cena")?.verso?.scene?.drawn ?? null, { timeout: 8000 }).toBe(true);
  // The aligner opens on a new scene: closed, the scene offers fog.
  await page.keyboard.press("Escape");
  await app.railMode("fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  // The server says the players need tiles: the drawing is cut, once.
  await expect.poll(() => page.evaluate(() => window.__drawnPuts.some((p) => p.last)), { timeout: 15_000 }).toBe(true);
  const puts = await page.evaluate(() => window.__drawnPuts);
  expect(puts.every((p) => p.w === 1200 && p.h === 800)).toBe(true);
  const top = puts.flatMap((p) => p.tiles).filter((t) => t.level === 0);
  expect(top.length).toBe(5 * 4);
  const { red, blue } = await colours(page, top.map((t) => t.data));
  expect(red, "the red room drawn into the tiles").toBeGreaterThan(40_000);
  expect(blue, "a hidden shape never baked").toBe(0);
});

/** A player's squares of the 600 × 400 scene: its right half covered. */
const halfCovered = (page) =>
  page.evaluate(async () => {
    const [cols, rows] = [12, 8];
    const packed = new Uint8Array(Math.ceil((cols * rows) / 8));
    for (let r = 0; r < rows; r++) for (let c = cols / 2; c < cols; c++) packed[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
    const z = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    let bin = "";
    for (const b of z) bin += String.fromCharCode(b);
    return { v: 1, step: 50, cols, rows, bits: btoa(bin) };
  });

test("a player's board draws a drawn scene's tiles where its frame lies, painted, and never say it has no map @layout", async ({ app, page }, info) => {
  test.skip(!["chromium", "phone-webkit"].includes(info.project.name), "a computer and a phone of 390 × 844");
  const board = "Mundo/Cena.canvas";
  await atTable(app, "player", board);
  await page.evaluate(() => {
    // The server's tiles of the drawing: its left half red (the lit room),
    // its right half not served (under her fog).
    const red = document.createElement("canvas");
    red.width = red.height = 256;
    const g = red.getContext("2d");
    g.fillStyle = "#e03131";
    g.fillRect(0, 0, 256, 256);
    const data = red.toDataURL("image/png").split(",")[1];
    const h = window.__harness.core.handlers;
    h.table_fog_map = () => ({ state: "ready", width: 1200, height: 800, levels: 4, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: "zqdrawn", drawn: true });
    h.table_fog_tiles_get = (a) => a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data: t.x * 256 * 2 ** t.level < 600 ? data : null, later: false }));
  });
  const fog = await halfCovered(page);
  // As the server serves her the board: the scene (its mark and map cut),
  // its squares; no stroke of the drawing.
  const frame = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, fog } } };
  await app.writeOutside(board, layout({ nodes: [frame], edges: [] }));
  await app.folderChanged([board], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  // A table player lands on the board, in Tokens mode: the drawing's
  // tiles beneath the cards, painted.
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  await app.settledView();
  const map = page.locator(".board-fog-map-slot").getByTestId("board-fog-map");
  await expect(map).toHaveAttribute("data-drawn", "1");
  // Its tiles on the table's canvas (2026-11-23), or as pictures in the dark theme.
  await expect(map.locator("img.map-tile").or(page.locator('[data-testid="board-fog-map"][data-canvas="1"]:not([data-tiles="0"])')).first()).toBeVisible();
  // Never a waiting line: the tiles are there.
  await expect(page.getByTestId("board-fog-wait")).toHaveCount(0);
  /** The red pixels on the screen over the left half of a map's tiles. */
  const painted = async (where = map) => {
    const box = await where.boundingBox();
    const shot = await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.max(1, box.width / 2), height: box.height } });
    return page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] > 180 && px[i + 1] < 90 && px[i + 2] < 90) n++;
      return n;
    }, shot.toString("base64"));
  };
  await expect.poll(() => painted(), { timeout: 8000 }).toBeGreaterThan(500);
});

// The review of 2026-12-22: every line of a drawn scene had dark smudges
// along it in the players' windows. The coarsest level of the map lies
// beneath the zoom's own, stretched; a picture's tiles hide it, a drawing's
// are transparent between the strokes, and its few fat dots showed through.
for (const theme of ["light", "dark"])
  test(`a player's drawn scene has no smudge of the coarse level under its lines, and keeps it where the zoom's tile has not come (${theme}) @layout`, async ({ app, page }, info) => {
    test.skip(!["chromium", "phone-webkit"].includes(info.project.name), "a computer and a phone");
    const board = "Mundo/Cena.canvas";
    if (theme === "dark") await page.emulateMedia({ colorScheme: "dark" });
    await atTable(app, "player", board);
    await page.evaluate(() => {
      const paint = (draw) => {
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        draw(c.getContext("2d"));
        return c.toDataURL("image/png").split(",")[1];
      };
      // The coarse level: red dots, fat once stretched. The others: one green line.
      const coarse = paint((g) => {
        g.fillStyle = "#e00000";
        for (let i = 0; i < 256; i += 16) for (let j = 0; j < 256; j += 16) g.fillRect(i, j, 8, 8);
      });
      const fine = paint((g) => {
        g.fillStyle = "#00c000";
        g.fillRect(0, 120, 256, 16);
      });
      const h = window.__harness.core.handlers;
      window.__fine = false;
      h.table_fog_map = () => ({ state: "ready", width: 4800, height: 3200, levels: 6, tile: 256, x: 0, y: 0, w: 600, h: 400, picture: "zqdrawn", drawn: true });
      h.table_fog_tiles_get = (a) => {
        // The first level asked for is the coarse one beneath.
        const top = Math.max(...a.tiles.map((t) => t.level), window.__top ?? 0);
        window.__top = top;
        return a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data: t.level === top ? coarse : window.__fine ? fine : null, later: t.level !== top && !window.__fine }));
      };
    });
    const frame = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: { ...GRID, shown: false } } } };
    await app.writeOutside(board, layout({ nodes: [frame], edges: [] }));
    await app.folderChanged([board], true);
    await app.quickOpen("Cena");
    await app.boardReady();
    await app.settledView();
    const map = page.locator(".board-fog-map-slot").getByTestId("board-fog-map");
    await expect(map).toHaveAttribute("data-drawn", "1");
    /** What the screen shows over the map: reddish and greenish pixels, the
     *  dark theme's filter keeping each one's hue. */
    const seen = async (name) => {
      const box = await map.boundingBox();
      const size = page.viewportSize();
      const x = Math.max(0, box.x);
      const y = Math.max(0, box.y);
      const shot = await page.screenshot({ clip: { x, y, width: Math.min(size.width, box.x + box.width) - x, height: Math.min(size.height, box.y + box.height) - y }, ...(process.env.SHOTS && name ? { path: `${process.env.SHOTS}/drawn-smudge-${name}-${theme}-${info.project.name}.png` } : {}) });
      return page.evaluate(async (b64) => {
        const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const g = c.getContext("2d");
        g.drawImage(bmp, 0, 0);
        const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
        let red = 0;
        let green = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i] - px[i + 1] > 60 && px[i] - px[i + 2] > 60) red++;
          if (px[i + 1] - px[i] > 60 && px[i + 1] - px[i + 2] > 60) green++;
        }
        return { red, green };
      }, shot.toString("base64"));
    };
    // Its own tiles still to come: the coarse one stands in for them.
    await expect.poll(async () => (await seen()).red, { timeout: 8000 }).toBeGreaterThan(2000);
    await page.evaluate(() => (window.__fine = true));
    await expect.poll(async () => (await seen()).green, { timeout: 15_000 }).toBeGreaterThan(500);
    await expect.poll(async () => (await seen("after")).red, { timeout: 5000 }).toBeLessThan(50);
  });

// The cost of the cut (the standing rule: measured): a 2,000 × 1,500
// dungeon drawn as 1,200 walls and 100 rooms, cut at two pixels a unit
// (4,000 × 3,000). Its times are printed (`MEASURE`), the window's own
// (`__VERSO_TEST__.fogCuts`).
test("measured: a large drawn dungeon's cut", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser");
  test.setTimeout(120_000);
  const board = "Mundo/Masmorra.canvas";
  await atTable(app, "owner", board);
  await page.evaluate(() => {
    const h = window.__harness.core.handlers;
    window.__drawnDone = false;
    h.table_fog_tiles = () => ({ picture: "", hash: "zqbig", needed: true, ready: window.__drawnDone, have: 0, total: 0 });
    h.table_fog_tiles_put = (a) => {
      window.__drawnDone ||= a.upload.last;
      return { picture: "", hash: "zqbig", needed: true, ready: window.__drawnDone, have: 0, total: 0 };
    };
  });
  const drawing = [];
  for (let i = 0; i < 1200; i++) drawing.push(base(`w${i}`, "line", (i % 40) * 50, Math.floor(i / 40) * 50, 50, 0, { backgroundColor: "transparent", strokeColor: "#1e1e1e", points: [[0, 0], [50, 0]], seed: i }));
  for (let i = 0; i < 100; i++) drawing.push(base(`r${i}`, "rectangle", (i % 10) * 200 + 20, Math.floor(i / 10) * 150 + 20, 150, 100, { backgroundColor: "transparent", seed: 5000 + i }));
  const frame = { id: "cena", type: "group", label: "Masmorra", x: 0, y: 0, width: 2000, height: 1500, verso: { scene: { version: 1, drawn: true, grid: GRID } } };
  await app.writeOutside(board, layout({ nodes: [frame], edges: [], verso: { version: 1, drawing } }));
  await app.folderChanged([board], true);
  await app.quickOpen("Masmorra");
  await app.boardReady();
  await expect.poll(() => page.evaluate(() => window.__drawnDone), { timeout: 90_000 }).toBe(true);
  const cuts = await page.evaluate(() => window.__VERSO_TEST__.fogCuts);
  console.log(`MEASURE drawn cut 4000×3000: ${JSON.stringify(cuts)}`);
  expect(cuts.length).toBeGreaterThan(0);
});

// The game master's token view of a drawn scene, in fog mode (ADR 0121 item
// 9, DECIDED 2026-11-21: "ver como jogador" shows the drawn scene's drawing
// exactly as a player would see it): the bake her tiles are cut from lies
// over the scene, so the red room shows and the hidden blue shape — which
// he still has on his board — does not; fog mode off, his own drawing again.
test("his token view of a drawn scene shows the drawing as its player is served it, never a hidden shape", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "the game master's computer");
  const board = "Mundo/Cena.canvas";
  await atTable(app, "owner", board);
  const frame = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, drawn: true, vision: {} } } };
  const hero = { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 100, y: 100, width: 50, height: 50, verso: { token: { size: 1, name: "Heroína" } } };
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside(board, layout({ nodes: [frame, hero], edges: [], verso: { version: 1, drawing: [RED, HIDDEN] } }));
  await app.folderChanged([board, "Mundo/Heroina.md"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const fogMode = page.getByTestId("board-scene-bar-fog-mode");
  await fogMode.click();
  await expect(fogMode).toHaveAttribute("aria-pressed", "true");
  await app.select("t1");
  await expect(page.locator(".board-vision-ghosts")).toHaveAttribute("data-viewing", "t1");
  const preview = page.getByTestId("board-drawn-preview");
  await expect(preview).toHaveAttribute("data-ready", "1", { timeout: 10_000 });
  const seen = await preview.evaluate((d) => {
    const c = d.querySelector("canvas");
    const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let [red, blue] = [0, 0];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      if (px[i] > 180 && px[i + 1] < 90 && px[i + 2] < 90) red++;
      if (px[i + 2] > 150 && px[i] < 80) blue++;
    }
    return { red, blue };
  });
  expect(seen.red, "the red room, as she is shown it").toBeGreaterThan(40_000);
  expect(seen.blue, "never the hidden shape").toBe(0);
  // Fog mode off: his own board again, the preview gone.
  await fogMode.click();
  await expect(preview).toHaveCount(0);
});
