// Scenes on the board and their grid (ADR 0121 step T1): the grid's
// arithmetic on square and hex grids (a point's cell, a cell's centre and
// corners, snapping, numbers), aligning by two clicks and from a Watabou
// import's cells, the drift check that says a scene needs aligning again
// (the group, the map card, the picture's hash: the second reading's
// N-B5), the scene written into a group and read back, its grid in the
// board's picture, the words in both languages, and the inventory of the
// `verso` keys the board writes against the core's (N-I3).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/scene.ts", "src/board/ruler.ts", "src/board/sceneExport.ts", "src/board/sceneStrings.ts", "src/board/model.ts", "src/watabou/draw.ts", "src/watabou/dungeon.ts", "src/watabou/scenes.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/scene",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sc = await import("./.bundles/scene/board/scene.mjs");
const ru = await import("./.bundles/scene/board/ruler.mjs");
const ex = await import("./.bundles/scene/board/sceneExport.mjs");
const { sceneStrings } = await import("./.bundles/scene/board/sceneStrings.mjs");
const model = await import("./.bundles/scene/board/model.mjs");
const draw = await import("./.bundles/scene/watabou/draw.mjs");
const dungeon = await import("./.bundles/scene/watabou/dungeon.mjs");

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const grid = (type, size = 60, origin = [0, 0]) => ({ ...sc.defaultGrid("en", type, size), origin });

describe("The grid's opacity (zero é zero, 2026-11-19)", () => {
  const node = (opacity) => ({ type: "group", verso: { scene: { version: 1, grid: { ...sc.defaultGrid("en", "square", 50), opacity } } } });
  test("read as written, 0 included: no floor under the slider", () => {
    for (const a of [0, 0.05, 0.35, 1]) assert.equal(sc.sceneOf(node(a)).grid.opacity, a);
    assert.equal(sc.sceneOf(node(-1)).grid.opacity, 0);
    assert.equal(sc.sceneOf(node(3)).grid.opacity, 1);
  });
  test("the board's picture has no line of a grid at 0", () => {
    const frame = { id: "s", type: "frame", x: 0, y: 0, width: 200, height: 200, isDeleted: false, customData: { canvas: { id: "s", type: "group", x: 0, y: 0, width: 200, height: 200, ...node(0) } } };
    assert.equal(ex.gridSkeletons([frame]).get("s"), undefined);
    const half = { ...frame, customData: { canvas: { ...frame.customData.canvas, ...node(0.5) } } };
    assert.ok(ex.gridSkeletons([half]).get("s").length > 0);
  });
});

describe("The grid's arithmetic", () => {
  test("square: a point's cell, a cell's centre and corners", () => {
    const g = grid("square", 50, [10, 20]);
    assert.deepEqual(sc.cellAt(g, [10, 20]), [0, 0]);
    assert.deepEqual(sc.cellAt(g, [59.9, 69.9]), [0, 0]);
    assert.deepEqual(sc.cellAt(g, [60, 70]), [1, 1]);
    assert.deepEqual(sc.cellAt(g, [9, 19]), [-1, -1]);
    assert.deepEqual(sc.centreOf(g, [2, 3]), [10 + 125, 20 + 175]);
    assert.deepEqual(sc.cornersOf(g, [0, 0]), [[10, 20], [60, 20], [60, 70], [10, 70]]);
  });

  for (const type of ["hex-pointy", "hex-flat"]) {
    test(`${type}: every point of a cell is its own; neighbours' centres one cell apart`, () => {
      const g = grid(type, 60, [30, 30]);
      for (let q = -3; q <= 3; q++) {
        for (let r = -3; r <= 3; r++) {
          const c = sc.centreOf(g, [q, r]);
          assert.deepEqual(sc.cellAt(g, c), [q, r]);
          // Points well inside the cell (80 % of the way to each corner).
          for (const k of sc.cornersOf(g, [q, r])) {
            const p = [c[0] + 0.8 * (k[0] - c[0]), c[1] + 0.8 * (k[1] - c[1])];
            assert.deepEqual(sc.cellAt(g, p), [q, r], `${p} of ${q},${r}`);
          }
        }
      }
      const o = sc.centreOf(g, [0, 0]);
      for (const n of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) {
        const p = sc.centreOf(g, n);
        near(Math.hypot(p[0] - o[0], p[1] - o[1]), 60, 1e-9);
      }
      // The hex's width across its flats is the cell's size.
      const k = sc.cornersOf(g, [0, 0]);
      assert.equal(k.length, 6);
      if (type === "hex-pointy") {
        near(Math.max(...k.map((p) => p[0])) - Math.min(...k.map((p) => p[0])), 60, 1e-9);
        near(k[0][0], o[0]);
      } else {
        near(Math.max(...k.map((p) => p[1])) - Math.min(...k.map((p) => p[1])), 60, 1e-9);
      }
    });
  }

  test("snap: a card's corner to a square's corner, its centre to a hex's centre", () => {
    const sq = grid("square", 50, [0, 0]);
    assert.deepEqual(sc.snapBox(sq, { x: 61, y: 124, width: 50, height: 50 }), { x: 50, y: 100 });
    const hx = grid("hex-pointy", 60, [30, 30]);
    const to = sc.snapBox(hx, { x: 100, y: 70, width: 40, height: 40 });
    const centre = [to.x + 20, to.y + 20];
    assert.deepEqual(centre, sc.snapPoint(hx, centre));
    assert.deepEqual(sc.snapPoint(hx, [31, 31]), [30, 30]);
  });

  test("numbers: A1 on a square grid, 0101 on a hex one, from the first whole cell", () => {
    const sq = grid("square", 50, [0, 0]);
    assert.equal(sc.cellLabel(sq, [0, 0]), "A1");
    assert.equal(sc.cellLabel(sq, [27, 4]), "AB5");
    const off = grid("square", 50, [20, 0]);
    assert.equal(sc.cellLabel(off, [-1, 0]), null, "a cell whose centre is outside the scene has no number");
    assert.equal(sc.cellLabel(off, [0, 0]), "A1");
    const hx = grid("hex-flat", 60, [30, 30]);
    assert.equal(sc.cellLabel(hx, [0, 0]), "0101");
    assert.equal(sc.cellLabel(hx, [1, 0]), "0201");
    assert.equal(sc.cellLabel(hx, [2, -1]), "0301", "flat columns shift every other one");
    assert.equal(sc.cellLabel(hx, [-2, 0]), null);
  });

  test("the cells in view are bounded: past the most, none (drawn at another zoom)", () => {
    const hx = grid("hex-pointy", 10, [5, 5]);
    assert.ok(sc.cellsIn(hx, [0, 0, 100, 100]).length > 100);
    assert.equal(sc.cellsIn(hx, [0, 0, 100000, 100000], 1000), null);
  });
});

describe("Aligning the grid", () => {
  test("by two clicks: opposite corners of a square; centres of two neighbouring hexes", () => {
    assert.deepEqual(sc.alignByClicks("square", [130, 260], [200, 330]), { size: 70, origin: [60, 50] });
    assert.deepEqual(sc.alignByClicks("square", [200, 330], [130, 260]), { size: 70, origin: [60, 50] });
    assert.equal(sc.alignByClicks("square", [0, 0], [70, 20]), null, "far from square");
    assert.equal(sc.alignByClicks("square", [0, 0], [1, 1]), null, "too small");
    const h = sc.alignByClicks("hex-pointy", [100, 100], [160, 100]);
    assert.deepEqual(h, { size: 60, origin: [100, 100] });
    const g = { ...grid("hex-pointy"), ...h };
    assert.deepEqual(sc.cellAt(g, [160, 100]), [1, 0]);
  });

  test("from a Watabou import's cells: the matrix gives the size and where the cells start", () => {
    assert.deepEqual(sc.alignFromCells([40, 0, 0, 40, -120, -80], [0, 0]), { size: 40, origin: [0, 0] });
    assert.deepEqual(sc.alignFromCells([40, 0, 0, 40, 15, 25], [-5, 5]), { size: 40, origin: [20, 20] });
    assert.equal(sc.alignFromCells([38, 10, -10, 38, 0, 0], [0, 0]), null, "a map turned on its page");
  });

  test("a One Page Dungeon's import: its frame a scene, the grid on the picture's cells", () => {
    const d = dungeon.readDungeon(JSON.parse(readFileSync(new URL("./watabou/swamp_citadel_of_uadjed.json", import.meta.url), "utf8")));
    const box = { x: 0, y: 0, width: 400, height: 320 };
    const cells = [40, 0, 0, 40, 40 * 3 + 7, 40 * 2 + 3];
    const fit = { shown: { name: "s.png", kind: "png", width: 10, height: 8 }, box, cells, turned: 0 };
    const doc = draw.dungeonBoard(d, "D/D.md", { path: "D/s.png", fit, hash: "ab".repeat(32) }, "pt-BR");
    const s = sc.sceneOf(doc.nodes[0], "pt-BR");
    assert.equal(s.grid.type, "square");
    assert.equal(s.grid.size, 40);
    assert.deepEqual(s.grid.origin, [7, 3]);
    assert.equal(s.grid.unit, "m");
    assert.equal(s.grid.distance, 1.5);
    assert.equal(s.map, "wb-map");
    assert.deepEqual(s.anchor, { size: [400, 320], box: [0, 0, 400, 320], hash: "ab".repeat(32) });
    // A cell of the generator's map has its centre where the grid says.
    const [cx, cy] = sc.centreOf(s.grid, [0, 0]);
    assert.deepEqual([cx, cy], [27, 23]);
    // Turned: a scene with no grid.
    const turned = draw.dungeonBoard(d, null, { path: "D/s.png", fit: { ...fit, cells: [30, 26, -26, 30, 0, 0], turned: 41 } });
    assert.equal(sc.sceneOf(turned.nodes[0]).grid, null);
  });
});

describe("The scene in the file", () => {
  test("a group made a scene and back; its other keys kept, a later step's key kept as read", () => {
    const node = { id: "g", type: "group", x: 0, y: 0, width: 100, height: 100, label: "Cripta", verso: { color: "x" } };
    assert.equal(sc.sceneOf(node), null);
    const scene = { grid: grid("hex-flat", 25, [12.5, 12.5]), map: null, anchor: { size: [100, 100] }, rest: { fog: { later: true } } };
    const made = sc.withScene(node, scene);
    assert.equal(made.verso.color, "x");
    assert.equal(made.verso.scene.version, 1);
    assert.deepEqual(made.verso.scene.fog, { later: true });
    const back = sc.sceneOf(made);
    assert.deepEqual(back.grid, scene.grid);
    assert.deepEqual(back.rest, { fog: { later: true } });
    assert.deepEqual(sc.withScene(made, null), node);
    // Through the board and back: the frame keeps it.
    const els = model.toElements({ nodes: [made], edges: [] }).map((e) => ({ isDeleted: false, ...e }));
    assert.deepEqual(model.fromElements(els, { nodes: [made], edges: [] }).nodes[0].verso, made.verso);
    // A card is no scene, nor is a group whose scene is no object.
    assert.equal(sc.sceneOf({ type: "file", verso: { scene: {} } }), null);
    assert.equal(sc.sceneOf({ type: "group", verso: { scene: "x" } }), null);
    assert.equal(sc.sceneOf({ type: "group", verso: { scene: { grid: { type: "tri", size: 9 } } } }).grid, null);
  });
});

describe("Drift: the scene says it needs aligning again", () => {
  const group = { x: 100, y: 100, width: 800, height: 600 };
  const map = { x: 100, y: 100, width: 800, height: 600 };
  const hash = "cd".repeat(32);
  const scene = sc.aligned({ grid: grid("square", 50), map: null, anchor: null, rest: {} }, group, { id: "m", box: map }, hash);
  test("as aligned, moved as a whole: ok", () => {
    assert.equal(sc.driftOf(scene, group, map, hash), "ok");
    const moved = (b) => ({ ...b, x: b.x + 300, y: b.y - 40 });
    assert.equal(sc.driftOf(scene, moved(group), moved(map), hash), "ok");
    assert.equal(sc.driftOf(scene, group, map, undefined), "ok", "the hash not read yet");
  });
  test("the group resized, the map moved or resized in it, gone, or another picture: needs aligning", () => {
    assert.equal(sc.driftOf(scene, { ...group, width: 900 }, map, hash), "resized");
    assert.equal(sc.driftOf(scene, group, { ...map, x: 120 }, hash), "moved");
    assert.equal(sc.driftOf(scene, group, { ...map, width: 700 }, hash), "moved");
    assert.equal(sc.driftOf(scene, group, null, hash), "gone");
    assert.equal(sc.driftOf(scene, group, map, "ef".repeat(32)), "picture");
    // A player's scene has no anchor: that the grid left its map is told her.
    const hers = { ...scene, anchor: null };
    assert.equal(sc.driftOf(hers, group, null), "ok");
    assert.equal(sc.driftOf({ ...hers, rest: { adrift: true } }, group, null), "moved");
    assert.equal(sc.driftOf({ ...hers, grid: null, rest: { adrift: true } }, group, null), "ok");
    assert.equal(sc.driftOf({ ...scene, rest: { adrift: true } }, group, map, hash), "ok", "an anchor is what tells");
  });
  test("a picture whose hash could not be computed says nothing: the grid is not hidden for it (2026-11-17)", () => {
    assert.equal(sc.driftOf(scene, group, map, null), "ok");
  });
  test("the picture's hash without crypto.subtle (a window over plain HTTP) is the same digest", async () => {
    const bytes = new TextEncoder().encode("Cripta dos Sussurros").buffer;
    const withSubtle = await sc.pictureHash(bytes);
    const was = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    try {
      assert.equal(await sc.pictureHash(bytes), withSubtle);
    } finally {
      Object.defineProperty(globalThis, "crypto", was);
    }
  });
  test("a picture of several parts hashed without crypto.subtle, the window let go between parts: the same digest (2026-11-18)", async () => {
    const bytes = new Uint8Array(300 * 1024 + 7);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 255;
    const withSubtle = await sc.pictureHash(bytes.buffer);
    const was = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    let turns = 0;
    const tick = setInterval(() => turns++, 0);
    try {
      assert.equal(await sc.pictureHash(bytes.buffer), withSubtle);
    } finally {
      clearInterval(tick);
      Object.defineProperty(globalThis, "crypto", was);
    }
    // Other work ran while it hashed: it never held the window whole.
    assert.ok(turns > 0);
  });
  test("follow the map: the grid moved and scaled with it", () => {
    const now = { x: 150, y: 120, width: 400, height: 300 };
    const g = { ...scene, grid: grid("square", 50, [10, 20]) };
    const f = sc.followMap(g, group, { id: "m", box: now }, hash);
    assert.equal(f.grid.size, 25);
    assert.deepEqual(f.grid.origin, [50 + 5, 20 + 10]);
    assert.equal(sc.driftOf(f, group, now, hash), "ok");
  });
});

describe("The grid in the board's picture", () => {
  test("square lines over the scene; hex cells wholly in it", () => {
    const sq = ex.gridPolylines(grid("square", 100, [0, 0]), { x: 10, y: 10, width: 300, height: 200 });
    assert.equal(sq.length, 4 + 3);
    const hx = ex.gridPolylines(grid("hex-pointy", 60, [30, 35]), { x: 0, y: 0, width: 300, height: 300 });
    assert.ok(hx.length > 5);
    for (const line of hx) for (const [x, y] of line) assert.ok(x >= -0.5 && y >= -0.5 && x <= 300.5 && y <= 300.5);
  });
  test("a scene that drifted exports no grid", () => {
    const frame = { id: "s", type: "frame", x: 0, y: 0, width: 300, height: 200, isDeleted: false, customData: { canvas: sc.withScene({ id: "s", type: "group", x: 0, y: 0, width: 300, height: 200 }, { grid: grid("square", 50), map: "m", anchor: { size: [300, 200], box: [0, 0, 300, 200] }, rest: {} }) } };
    const at = (x) => ({ id: "m", type: "embeddable", x, y: 0, width: 300, height: 200, isDeleted: false });
    assert.ok(ex.gridSkeletons([frame, at(0)]).get("m").length > 0);
    assert.equal(ex.gridSkeletons([frame, at(40)]).size, 0);
  });
});

test("the words, in both languages, the same keys", () => {
  const keys = (o) => Object.keys(o).sort();
  const pt = sceneStrings("pt-BR");
  const en = sceneStrings("en");
  assert.deepEqual(keys(pt), keys(en));
  assert.deepEqual(keys(pt.drift), keys(en.drift));
  assert.notEqual(pt.makeScene, en.makeScene);
});

const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_keys.rs", import.meta.url), "utf8");
const list = (name) => {
  const m = new RegExp(`pub const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(rust);
  assert.ok(m, name);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
};

test("every `verso` key the board writes is classed by the core's inventory (N-I3)", () => {
  const node = new Set([...list("NODE_SERVED"), ...list("NODE_GONE"), ...list("NODE_CUT")]);
  const edge = new Set(list("EDGE_SERVED"));
  // The style rules' keys (derived), and the flags and values the board
  // writes by hand (model.ts, maps.ts, scene.ts).
  for (const k of [...model.STYLE_KEYS.node, "background", "fill", "map", "pin", "key", "secret", "page", "view", "crop", "scene", "token"]) assert.ok(node.has(k), `a node's verso.${k} is not classed`);
  for (const k of [...model.STYLE_KEYS.edge, "relation", "fromPoint", "toPoint"]) assert.ok(edge.has(k), `an edge's verso.${k} is not classed`);
  const drawn = new Set([...list("DRAWN_SERVED"), ...list("DRAWN_GONE")]);
  for (const k of ["secret", "traced"]) assert.ok(drawn.has(k), k);
});

test("every key a grid is written with, stretched and turned too, is served by the core's allowlist (A11)", () => {
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  const m = /pub const PUBLIC_GRID_KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
  assert.ok(m);
  const keys = new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  const made = sc.withScene({ id: "g", type: "group" }, { grid: { ...sc.defaultGrid("en", "hex-pointy", 60), sizeY: 40, angle: 10 }, map: null, anchor: null, rest: {} });
  for (const k of Object.keys(made.verso.scene.grid)) assert.ok(keys.has(k), `grid.${k} is not served`);
  assert.ok(keys.has("sizeY") && keys.has("angle"));
});

test("every key the board writes outside `verso` is JSON Canvas's own, served by the core (T0)", () => {
  const nodeOut = new Set([...list("NODE_CANVAS"), "verso"]);
  const edgeOut = new Set([...list("EDGE_CANVAS"), "verso"]);
  const nodeVerso = new Set([...list("NODE_SERVED"), ...list("NODE_GONE"), ...list("NODE_CUT")]);
  const edgeVerso = new Set(list("EDGE_SERVED"));
  const nodes = [
    model.newNode("file", "A.md", [0, 0], "f"),
    model.newNode("text", "texto", [400, 0], "t"),
    model.newNode("link", "https://example.org", [800, 0], "l", true),
    model.textCardAt("outro", [0, 400], "t2"),
    { id: "g", type: "group", x: -50, y: -50, width: 1400, height: 900, label: "Grupo" },
  ];
  const edges = [{ id: "e", fromNode: "f", toNode: "t", fromSide: "right", toSide: "left", fromEnd: "none", toEnd: "arrow", color: "2", label: "liga" }];
  const doc = { nodes, edges };
  // Moved, recoloured and restyled, so the write sets every key it writes.
  const els = model.toElements(doc).map((e) => ({ isDeleted: false, ...e, x: e.x + 3, strokeColor: "#123456", strokeWidth: 4, opacity: 50 }));
  const written = model.fromElements(els, doc);
  const d = dungeon.readDungeon(JSON.parse(readFileSync(new URL("./watabou/swamp_citadel_of_uadjed.json", import.meta.url), "utf8")));
  const box = { x: 0, y: 0, width: 400, height: 320 };
  const fit = { shown: { name: "s.png", kind: "png", width: 10, height: 8 }, box, cells: [40, 0, 0, 40, 0, 0], turned: 0 };
  const imported = draw.dungeonBoard(d, "D/D.md", { path: "D/s.png", fit, hash: "ab".repeat(32) }, "pt-BR");
  for (const b of [written, imported]) {
    assert.ok(b.nodes.length > 0);
    for (const n of b.nodes) {
      for (const k of Object.keys(n)) assert.ok(nodeOut.has(k), `a node's ${k} is not JSON Canvas's (served by the core)`);
      for (const k of Object.keys(n.verso ?? {})) assert.ok(nodeVerso.has(k), `a node's verso.${k} is not classed`);
    }
    for (const e of b.edges ?? []) {
      for (const k of Object.keys(e)) assert.ok(edgeOut.has(k), `an edge's ${k} is not JSON Canvas's (served by the core)`);
      for (const k of Object.keys(e.verso ?? {})) assert.ok(edgeVerso.has(k), `an edge's verso.${k} is not classed`);
    }
  }
  assert.equal(written.edges.length, 1);
});

describe("the ruler (ADR 0121 item 3, step T3)", () => {
  const square = (diagonals) => ({ ...sc.defaultGrid("en", "square", 50), diagonals });
  const at = (g, c) => sc.centreOf(g, c);

  test("a straight line counts its cells, a diagonal as the grid says", () => {
    const line = [at(square("5-10-5"), [0, 0]), at(square("5-10-5"), [4, 0])];
    assert.equal(ru.measure(square("5-10-5"), line).distance, 20);
    for (const [d, cells] of [["5-10-5", 3], ["equal", 2], ["euclid", Math.hypot(2, 2)]]) {
      const g = square(d);
      assert.ok(Math.abs(ru.measure(g, [at(g, [0, 0]), at(g, [2, 2])]).cells - cells) < 1e-9, d);
    }
    // 5-10-5: the longer side plus half the shorter, rounded down.
    const g = square("5-10-5");
    assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [5, 3])]).cells, 6);
    assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [4, 4])]).cells, 6);
  });

  test("around corners the legs add up, in the scene's units", () => {
    const g = { ...square("equal"), unit: "ft", distance: 5 };
    const pts = [at(g, [0, 0]), at(g, [3, 0]), at(g, [3, 4])];
    const m = ru.measure(g, pts);
    assert.deepEqual(m.legs, [3, 4]);
    assert.equal(m.cells, 7);
    assert.equal(m.distance, 35);
    assert.equal(ru.distanceText(g, m.distance, "en"), "35 ft");
    assert.equal(ru.distanceText({ ...g, unit: "m", distance: 1.5 }, 4.5, "pt-BR"), "4,5 m");
  });

  test("a free point counts as the cell it lies in", () => {
    const g = square("equal");
    assert.equal(ru.measure(g, [[10, 10], [140, 40]]).cells, 2);
    assert.deepEqual(ru.snapToCell(g, [60, 10]), [75, 25]);
  });

  test("on hex grids the distance is in hexes, whichever the diagonals", () => {
    for (const type of ["hex-pointy", "hex-flat"]) {
      const g = { ...sc.defaultGrid("en", type, 60), diagonals: "euclid" };
      assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [3, 0])]).cells, 3, type);
      assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [0, 2])]).cells, 2, type);
      assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [2, -2])]).cells, 2, type);
      assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, [2, 1])]).cells, 3, type);
      // Six neighbours, each one hex away.
      for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) assert.equal(ru.measure(g, [at(g, [0, 0]), at(g, n)]).cells, 1, `${type} ${n}`);
    }
  });

  test("the arrow keys step by cells, five with Shift, six ways on a hex grid", () => {
    const g = square("equal");
    const from = at(g, [2, 2]);
    assert.deepEqual(ru.stepKey(g, "ArrowRight", false, false, from), at(g, [3, 2]));
    assert.deepEqual(ru.stepKey(g, "ArrowUp", false, true, from), at(g, [2, -3]));
    assert.equal(ru.stepKey(g, "a", false, false, from), null);
    for (const type of ["hex-pointy", "hex-flat"]) {
      const h = sc.defaultGrid("en", type, 60);
      const c = at(h, [0, 0]);
      const ends = new Set();
      for (const [key, alt] of [["ArrowLeft", false], ["ArrowRight", false], ["ArrowUp", false], ["ArrowDown", false], ["ArrowUp", true], ["ArrowDown", true], ["ArrowLeft", true], ["ArrowRight", true]]) {
        const to = ru.stepKey(h, key, alt, false, c);
        if (to) {
          assert.equal(ru.measure(h, [c, to]).cells, 1, `${type} ${key} ${alt}`);
          ends.add(to.map((n) => n.toFixed(3)).join());
        }
      }
      assert.equal(ends.size, 6, type);
    }
  });

  test("a ruler told by a presence is read only when it is one", () => {
    assert.deepEqual(ru.rulerOf({ scene: "cena", points: [[1, 2], [3, 4]], extra: 1 }), { scene: "cena", points: [[1, 2], [3, 4]] });
    for (const bad of [null, "cena", {}, { scene: "", points: [[1, 2]] }, { scene: "c", points: [] }, { scene: "c", points: [[1]] }, { scene: "c", points: [["1", 2]] }, { scene: "c", points: [[Infinity, 2]] }, { scene: 3, points: [[1, 2]] }, { scene: "c", points: Array.from({ length: ru.RULER_POINTS_MOST + 1 }, () => [0, 0]) }]) {
      assert.equal(ru.rulerOf(bad), null, JSON.stringify(bad));
    }
  });

  test("a drag measures; a click while dragging adds a waypoint; releasing ends (the triage of 2026-11-19)", () => {
    // No waypoint before the line has gone anywhere, nor twice on one spot.
    assert.equal(ru.withWaypoint([[25, 25]]), null);
    assert.deepEqual(ru.withWaypoint([[25, 25], [125, 25]]), [[25, 25], [125, 25], [125, 25]]);
    assert.equal(ru.withWaypoint([[25, 25], [125, 25], [125, 25]]), null);
    assert.equal(ru.withWaypoint(Array.from({ length: ru.RULER_POINTS_MOST }, (_, i) => [i, 0])), null);
    // Released: a waypoint made just before is not a leg of nothing; a
    // press with no drag puts nothing down.
    assert.deepEqual(ru.released([[25, 25], [125, 25], [125, 25]]), [[25, 25], [125, 25]]);
    assert.deepEqual(ru.released([[25, 25], [125, 25], [125, 75]]), [[25, 25], [125, 25], [125, 75]]);
    assert.equal(ru.released([[25, 25]]), null);
    assert.equal(ru.released([[25, 25], [25, 25]]), null);
  });

  test("its words are in both languages", () => {
    for (const lang of ["pt-BR", "en"]) {
      const s = sceneStrings(lang);
      for (const k of ["ruler", "rulerTitle", "rulerGroup", "rulerStart", "rulerOutside", "rulerBack", "rulerClear", "rulerDone"]) assert.ok(s[k].length > 2, `${lang} ${k}`);
      assert.match(s.rulerReading("15 ft", "3", "5 ft", 2), /15 ft/);
      assert.match(s.rulerOf("Ana", "15 ft"), /Ana/);
      // The hint says how it works now: no "a tap adds a point".
      assert.doesNotMatch(s.rulerHint, /toque acrescenta|tap adds/);
      assert.match(s.rulerHint, lang === "en" ? /while dragging/ : /durante o arraste/);
      // On a touch screen it is another finger that marks a corner, not a click.
      assert.match(s.rulerHintTouch, lang === "en" ? /another finger/ : /outro dedo/);
      assert.doesNotMatch(s.rulerHintTouch, /cliqu|click/);
    }
  });
});

// A scene painted before its record carried the mark (the gate of
// 2026-11-19, B2): the window's next write of the board, one it makes
// anyway, marks every scene with a fog item of its own (`fogged`), so a
// copy of its node made outside the window is covered whole. A scene with
// no item is written as it was; reading the board never writes.
describe("a painted scene's mark, written with the next write", () => {
  const item = (id, of) => ({ id, type: "rectangle", x: 0, y: 0, width: 8, height: 8, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, locked: true, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, customData: { verso: { fog: { of, n: 1, op: ["all", "cover"] } } } });
  const doc = () => ({
    nodes: [
      { id: "s", type: "group", x: 0, y: 0, width: 800, height: 600, label: "Cripta", verso: { scene: { version: 1, map: "m" } } },
      { id: "p", type: "group", x: 1000, y: 0, width: 800, height: 600, label: "Prado", verso: { scene: { version: 1 } } },
      { id: "m", type: "file", file: "mapa.png", x: 0, y: 0, width: 800, height: 600 },
    ],
    edges: [],
    verso: { version: 1, drawing: [item("f1", "s")] },
  });
  const scene = (out, id) => out.nodes.find((n) => n.id === id).verso.scene;
  test("a scene with an item is marked; one without is not", () => {
    const d = doc();
    const out = model.fromElements(model.toElements(d).map((e) => ({ isDeleted: false, ...e })), d);
    assert.equal(scene(out, "s").fogged, true);
    assert.equal(scene(out, "p").fogged, undefined);
    assert.equal(scene(out, "s").map, "m");
    assert.equal(d.nodes[0].verso.scene.fogged, undefined, "the doc read is never changed");
  });
  test("its item deleted, no mark is added", () => {
    const d = doc();
    const els = model.toElements(d).map((e) => ({ ...e, isDeleted: e.id === "f1" }));
    assert.equal(scene(model.fromElements(els, d), "s").fogged, undefined);
  });
  test("a scene already marked is written as it was", () => {
    const d = doc();
    d.nodes[0].verso.scene.fogged = true;
    const out = model.fromElements(model.toElements(d).map((e) => ({ isDeleted: false, ...e })), d);
    assert.deepEqual(scene(out, "s"), { version: 1, map: "m", fogged: true });
  });
});

// The distance per cell typed with a comma, or emptied to type again (Atlas
// bug hunt 2026-12-03): a `type=number` field read "1,5" as empty in WebKit,
// that empty as 0, and React wrote "0" back at once.
await esbuild.build({ entryPoints: ["src/board/sceneDistance.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/sceneDistance", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const sd = await import("./.bundles/sceneDistance/sceneDistance.mjs");
describe("the scene's distance per cell, as typed", () => {
  test("a comma or a point; a value under 1", () => {
    assert.equal(sd.distanceOf("1,5"), 1.5);
    assert.equal(sd.distanceOf("1.5"), 1.5);
    assert.equal(sd.distanceOf(" 0,5 "), 0.5);
    assert.equal(sd.distanceOf("1,"), 1, "half typed reads its whole part");
    assert.equal(sd.distanceOf(",5"), 0.5);
  });
  test("empty, a sign alone or words: nothing yet, never 0", () => {
    for (const s of ["", "  ", ",", ".", "-", "-1", "abc", "1,5,2", "1e3"]) assert.equal(sd.distanceOf(s), null, JSON.stringify(s));
  });
  test("what does not serve is said, and what the field went back to (it reverted without a word, the VTT review of 2026-12-22)", () => {
    for (const s of ["", "abc", "0", "-2"]) assert.equal(sd.within(s, 0, Infinity), null, s);
    assert.equal(sd.within("1,5", 0, Infinity), 1.5);
    // A cell's bounds: the "1" of "150" is not a cell yet, never the smallest one.
    for (const s of ["1", "999999"]) assert.equal(sd.within(s, 4, 4000), null, s);
    assert.equal(sd.within("150", 4, 4000), 150);
    assert.equal(sd.badNumber("pt-BR", "abc", 0, Infinity), "Escreva um número acima de zero.");
    assert.equal(sd.badNumber("pt-BR", "abc", 0, Infinity, "1,5"), "“abc” não serve: ficou 1,5. Escreva um número acima de zero.");
    assert.equal(sd.badNumber("pt-BR", " ", 0, Infinity, "1,5"), "Vazio não serve: ficou 1,5. Escreva um número acima de zero.");
    assert.equal(sd.badNumber("en", "999999", 4, 4000, "70"), "“999999” does not do: kept 70. Write a number from 4 to 4000.");
  });
  test("a number is written with the language's own mark, and read back as it was", () => {
    assert.equal(sc.numberText(3.5, "pt-BR"), "3,5");
    assert.equal(sc.numberText(3.5, "en"), "3.5");
    assert.equal(sc.numberText(1200, "pt-BR"), "1200", "a field is never grouped");
    assert.equal(sd.distanceOf(sc.numberText(1.375, "pt-BR")), 1.375);
  });
  test("the field keeps what is typed and is text with a decimal keyboard", () => {
    const src = readFileSync(new URL("../src/board/sceneDialog.tsx", import.meta.url), "utf8");
    assert.match(src, /<DecimalField id=\{id\("distance"\)\}/);
    const field = readFileSync(new URL("../src/board/decimalField.tsx", import.meta.url), "utf8");
    // Text by default: `type="text"` written out is dressed by Excalidraw's own rule.
    assert.match(field, /inputMode="decimal"/);
    assert.doesNotMatch(field, /\btype="/);
    assert.match(field, /value=\{text \?\? /);
    assert.match(field, /if \(n !== null\) onValue\(n\);/);
  });
});
