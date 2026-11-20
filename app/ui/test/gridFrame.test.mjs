// A scene's grid stretched and turned (ADR 0121 item 2; the maintainer's
// A11 of 2026-11-19): `sizeY` (the cell along the grid's y axis) and
// `angle` (degrees, clockwise on the screen, about the origin), for square
// and hex alike. The grid is an affine frame: a point p of the scene is
// q = S⁻¹·R(−angle)·(p − origin) in the grid's own space, where the grid
// is today's regular one. Written only when they say something, so every
// older file reads and writes back byte for byte; served to players by the
// core's allowlist; the window and the core land a token on the same box.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/scene.ts", "src/board/ruler.ts", "src/board/token.ts", "src/board/tokenFit.ts", "src/board/tokenMove.ts", "src/board/teleports.ts", "src/board/walls.ts", "src/board/sceneExport.ts", "src/board/sightShape.ts", "src/board/visionWho.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/gridFrame",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sc = await import("./.bundles/gridFrame/scene.mjs");
const ru = await import("./.bundles/gridFrame/ruler.mjs");
const tk = await import("./.bundles/gridFrame/token.mjs");
const tm = await import("./.bundles/gridFrame/tokenMove.mjs");
const fit = await import("./.bundles/gridFrame/tokenFit.mjs");
const tp = await import("./.bundles/gridFrame/teleports.mjs");
const wl = await import("./.bundles/gridFrame/walls.mjs");
const ex = await import("./.bundles/gridFrame/sceneExport.mjs");
const ss = await import("./.bundles/gridFrame/sightShape.mjs");
const vw = await import("./.bundles/gridFrame/visionWho.mjs");

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const nearPt = (a, b, eps = 1e-6) => {
  near(a[0], b[0], eps);
  near(a[1], b[1], eps);
};
const grid = (type, size, more = {}) => ({ ...sc.defaultGrid("en", type, size), ...more });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const GRIDS = [
  grid("square", 50, { sizeY: 30, origin: [10, 20] }),
  grid("square", 40, { angle: 15, origin: [100, 100] }),
  grid("square", 64, { sizeY: 48, angle: -35, origin: [7, -3] }),
  grid("hex-pointy", 60, { sizeY: 45, angle: 20, origin: [30, 35] }),
  grid("hex-flat", 70, { sizeY: 90, angle: -60, origin: [0, 12] }),
];

describe("the grid's frame", () => {
  test("a grid with neither key is plain; a stretched or turned one is not", () => {
    const d = sc.defaultGrid("en");
    assert.equal(d.sizeY, d.size);
    assert.equal(d.angle, 0);
    assert.equal(sc.isPlain(d), true);
    for (const g of GRIDS) assert.equal(sc.isPlain(g), false);
  });

  test("into the grid's space and back is the same point", () => {
    for (const g of GRIDS) {
      for (const p of [[0, 0], [123.4, -56.7], [-900, 400], g.origin]) {
        nearPt(sc.fromGridSpace(g, sc.toGridSpace(g, p)), p, 1e-9);
        nearPt(sc.toGridSpace(g, sc.fromGridSpace(g, p)), p, 1e-9);
      }
      assert.deepEqual(sc.toGridSpace(g, g.origin).map((n) => n + 0), [0, 0]);
    }
  });

  test("the grid's x axis turns with the angle, clockwise on the screen; its y axis is stretched by sizeY", () => {
    const g = grid("square", 50, { sizeY: 20, angle: 90, origin: [0, 0] });
    // One cell along x is one cell down the screen; one along y is 20 units left.
    nearPt(sc.fromGridSpace(g, [50, 0]), [0, 50]);
    nearPt(sc.fromGridSpace(g, [0, 50]), [-20, 0]);
  });
});

describe("cells of a stretched and turned grid", () => {
  test("stretched square: cells 50 wide and 30 high", () => {
    const g = GRIDS[0];
    assert.deepEqual(sc.cellAt(g, [10, 20]), [0, 0]);
    assert.deepEqual(sc.cellAt(g, [59.9, 49.9]), [0, 0]);
    assert.deepEqual(sc.cellAt(g, [60, 50]), [1, 1]);
    assert.deepEqual(sc.cellAt(g, [9, 19]), [-1, -1]);
    assert.deepEqual(sc.centreOf(g, [2, 3]), [10 + 125, 20 + 105]);
    assert.deepEqual(sc.cornersOf(g, [0, 0]), [[10, 20], [60, 20], [60, 50], [10, 50]]);
  });

  test("turned square: its corners a square of its size turned by the angle", () => {
    const g = GRIDS[1];
    const k = sc.cornersOf(g, [0, 0]);
    nearPt(k[0], [100, 100]);
    const a = (15 * Math.PI) / 180;
    nearPt(k[1], [100 + 40 * Math.cos(a), 100 + 40 * Math.sin(a)]);
    for (let i = 0; i < 4; i++) near(dist(k[i], k[(i + 1) % 4]), 40);
  });

  for (const g of GRIDS) {
    test(`${g.type} ${g.size}×${g.sizeY} at ${g.angle}°: every point well inside a cell is its own; neighbours' centres a cell apart in the grid's space`, () => {
      for (let q = -3; q <= 3; q++) {
        for (let r = -3; r <= 3; r++) {
          const c = sc.centreOf(g, [q, r]);
          assert.deepEqual(sc.cellAt(g, c), [q, r]);
          assert.deepEqual(sc.snapPoint(g, c), c);
          for (const k of sc.cornersOf(g, [q, r])) {
            const p = [c[0] + 0.8 * (k[0] - c[0]), c[1] + 0.8 * (k[1] - c[1])];
            assert.deepEqual(sc.cellAt(g, p), [q, r], `${p} of ${q},${r}`);
          }
        }
      }
      const o = sc.toGridSpace(g, sc.centreOf(g, [0, 0]));
      const ns = g.type === "square" ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
      for (const n of ns) near(dist(sc.toGridSpace(g, sc.centreOf(g, n)), o), g.size, 1e-9);
      assert.equal(sc.cornersOf(g, [0, 0]).length, g.type === "square" ? 4 : 6);
    });
  }

  test("a stretched hex keeps its width across the flats and is sizeY/size as high", () => {
    const g = grid("hex-pointy", 60, { sizeY: 30 });
    const k = sc.cornersOf(g, [0, 0]);
    near(Math.max(...k.map((p) => p[0])) - Math.min(...k.map((p) => p[0])), 60, 1e-9);
    near(Math.max(...k.map((p) => p[1])) - Math.min(...k.map((p) => p[1])), (60 / Math.sqrt(3)) * 2 * 0.5, 1e-9);
  });

  test("snap: a card's corner to a cell's corner on a stretched square, its centre to a cell's centre when turned", () => {
    const st = grid("square", 50, { sizeY: 30 });
    assert.deepEqual(sc.snapBox(st, { x: 61, y: 44, width: 50, height: 30 }), { x: 50, y: 30 });
    const tu = GRIDS[1];
    const to = sc.snapBox(tu, { x: 130, y: 150, width: 40, height: 40 });
    const centre = [to.x + 20, to.y + 20];
    nearPt(centre, sc.snapPoint(tu, [150, 170]));
    const hx = GRIDS[3];
    const h = sc.snapBox(hx, { x: 100, y: 70, width: 40, height: 40 });
    nearPt([h.x + 20, h.y + 20], sc.snapPoint(hx, [120, 90]));
  });

  test("the cells in view cover a view of a turned grid", () => {
    for (const g of GRIDS) {
      const view = [-40, 10, 260, 190];
      const cells = new Set(sc.cellsIn(g, view).map((c) => c.join(",")));
      for (let x = view[0]; x <= view[2]; x += 7) for (let y = view[1]; y <= view[3]; y += 7) assert.ok(cells.has(sc.cellAt(g, [x, y]).join(",")), `${x},${y} of ${g.type} ${g.angle}`);
    }
    assert.equal(sc.cellsIn(grid("square", 10, { angle: 30 }), [0, 0, 100000, 100000], 1000), null);
  });

  test("numbers: a stretched grid counts from its first whole cell; a turned one from the first whose centre lies in the scene", () => {
    const st = grid("square", 50, { sizeY: 30, origin: [20, 0] });
    assert.equal(sc.cellLabel(st, [-1, 0]), null);
    assert.equal(sc.cellLabel(st, [0, 0]), "A1");
    const tu = grid("square", 50, { angle: 30, origin: [100, 0] });
    const area = [400, 300];
    const first = sc.firstCell(tu, area);
    let some = 0;
    for (const c of sc.cellsIn(tu, [0, 0, ...area])) {
      const [x, y] = sc.centreOf(tu, c);
      if (x > 0 && y > 0 && x < area[0] && y < area[1]) {
        assert.notEqual(sc.cellLabel(tu, c, first), null, `${c} is in the scene`);
        some++;
      }
    }
    assert.ok(some > 20);
  });

  test("the lines of a turned square grid, cut to a rectangle", () => {
    const g = grid("square", 50, { angle: 30, origin: [0, 0] });
    const rel = [0, 0, 300, 200];
    const lines = sc.gridLines(g, rel);
    assert.ok(lines.length > 8);
    for (const [a, b] of lines) {
      for (const p of [a, b]) assert.ok(p[0] >= -1e-6 && p[1] >= -1e-6 && p[0] <= 300 + 1e-6 && p[1] <= 200 + 1e-6, `${p}`);
      // Each lies on a line of the grid: one of its grid coordinates a whole number of cells.
      const qa = sc.toGridSpace(g, a);
      const qb = sc.toGridSpace(g, b);
      const onX = Math.abs(qa[0] / 50 - Math.round(qa[0] / 50)) < 1e-6 && Math.abs(qa[0] - qb[0]) < 1e-6;
      const onY = Math.abs(qa[1] / 50 - Math.round(qa[1] / 50)) < 1e-6 && Math.abs(qa[1] - qb[1]) < 1e-6;
      assert.ok(onX || onY, `${a} ${b}`);
    }
    assert.equal(sc.gridLines(grid("square", 5, { angle: 10 }), [0, 0, 100000, 100000], 1000), null);
    // The picture's lines: the same, at the frame's corner.
    const poly = ex.gridPolylines(g, { x: 10, y: 20, width: 300, height: 200 });
    assert.equal(poly.length, lines.length);
  });
});

describe("a picture resized under its grid", () => {
  test("exact when the grid is not turned, kx and ky apart", () => {
    const g = grid("square", 50, { origin: [10, 20] });
    const from = { x: 0, y: 0, width: 800, height: 600 };
    const to = { x: 100, y: 50, width: 400, height: 450 };
    const s = sc.scaleGrid(g, from, to);
    assert.equal(s.size, 25);
    assert.equal(s.sizeY, 37.5);
    assert.equal(s.angle, 0);
    assert.deepEqual(s.origin, [105, 65]);
  });

  for (const g of [grid("square", 50, { origin: [10, 20] }), grid("hex-flat", 60, { sizeY: 50, origin: [3, 4] }), grid("square", 40, { angle: 25, origin: [5, 9] })]) {
    test(`the grid's lines stay on the same pixels of the picture (${g.type} at ${g.angle}°)`, () => {
      const from = { x: 0, y: 0, width: 800, height: 600 };
      const uniform = g.angle === 0 ? { x: 100, y: 50, width: 400, height: 450 } : { x: 100, y: 50, width: 400, height: 300 };
      const s = sc.scaleGrid(g, from, uniform);
      for (const [fx, fy] of [[0, 0], [0.3, 0.7], [1, 1], [0.91, 0.12]]) {
        const before = sc.toGridSpace(g, [from.x + fx * from.width, from.y + fy * from.height]);
        const after = sc.toGridSpace(s, [uniform.x + fx * uniform.width, uniform.y + fy * uniform.height]);
        nearPt(before, [after[0] * (g.size / s.size), after[1] * (g.size / s.size)], 1e-3);
      }
    });
  }

  test("a turned grid under kx ≠ ky: the closest grid, its x axis as the picture's and its cell's area kept", () => {
    const g = grid("square", 40, { angle: 25, origin: [0, 0] });
    const s = sc.scaleGrid(g, { x: 0, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: 200, height: 100 });
    const a = (25 * Math.PI) / 180;
    near(s.angle, (Math.atan2(Math.sin(a), 2 * Math.cos(a)) * 180) / Math.PI, 1e-3);
    near(s.size * s.sizeY, 40 * 40 * 2, 0.5);
    assert.ok(s.angle >= -90 && s.angle <= 90);
  });

  test("follow the map resized unevenly: a stretched grid", () => {
    const group = { x: 100, y: 100, width: 800, height: 600 };
    const map = { x: 100, y: 100, width: 800, height: 600 };
    const scene = sc.aligned({ grid: grid("square", 50, { origin: [10, 20] }), map: null, anchor: null, rest: {} }, group, { id: "m", box: map }, null);
    const now = { x: 150, y: 120, width: 400, height: 450 };
    const f = sc.followMap(scene, group, { id: "m", box: now }, null);
    assert.equal(f.grid.size, 25);
    assert.equal(f.grid.sizeY, 37.5);
    assert.deepEqual(f.grid.origin, [55, 35]);
  });
});

describe("in the file", () => {
  const groupWith = (g) => ({ id: "g", type: "group", x: 0, y: 0, width: 100, height: 100, verso: { scene: { version: 1, grid: g } } });
  const OLD = { type: "square", size: 50, origin: [10, 20], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };

  test("a grid of before reads plain and writes back byte for byte: no new key", () => {
    const node = groupWith(OLD);
    const s = sc.sceneOf(node);
    assert.equal(s.grid.sizeY, 50);
    assert.equal(s.grid.angle, 0);
    assert.equal(JSON.stringify(sc.withScene(node, s)), JSON.stringify(node));
  });

  test("a stretched and turned grid writes its keys and reads them back", () => {
    const g = grid("hex-flat", 60, { sizeY: 45.5, angle: -12.5 });
    const made = sc.withScene({ id: "g", type: "group" }, { grid: g, map: null, anchor: null, rest: {} });
    assert.equal(made.verso.scene.grid.sizeY, 45.5);
    assert.equal(made.verso.scene.grid.angle, -12.5);
    assert.deepEqual(sc.sceneOf(made).grid, g);
    const onlyY = sc.withScene({ id: "g", type: "group" }, { grid: grid("square", 60, { sizeY: 40 }), map: null, anchor: null, rest: {} });
    assert.equal(onlyY.verso.scene.grid.sizeY, 40);
    assert.equal("angle" in onlyY.verso.scene.grid, false);
  });

  test("out of range: the angle held to ±90, sizeY to the cell's bounds, a value that is no number or as good as the size ignored", () => {
    const read = (more) => sc.sceneOf(groupWith({ ...OLD, ...more })).grid;
    assert.equal(read({ angle: 120 }).angle, 90);
    assert.equal(read({ angle: -200 }).angle, -90);
    assert.equal(read({ angle: "x" }).angle, 0);
    assert.equal(read({ sizeY: 1 }).sizeY, sc.MIN_CELL);
    assert.equal(read({ sizeY: 99999 }).sizeY, sc.MAX_CELL);
    assert.equal(read({ sizeY: "x" }).sizeY, 50);
    assert.equal(read({ sizeY: 50.0004 }).sizeY, 50);
    const back = sc.withScene(groupWith(OLD), { grid: read({ sizeY: 50.0004, angle: 0 }), map: null, anchor: null, rest: {} });
    assert.equal("sizeY" in back.verso.scene.grid || "angle" in back.verso.scene.grid, false);
  });
});

describe("measured on a stretched grid", () => {
  test("the ruler counts cells in the grid's space", () => {
    const g = grid("square", 50, { sizeY: 25, diagonals: "equal" });
    assert.deepEqual(ru.measure(g, [[25, 12.5], [25, 112.5]]).legs, [4]);
    const turned = grid("square", 50, { angle: 90, diagonals: "equal" });
    // Down the screen is along the turned grid's x axis: 3 cells.
    assert.deepEqual(ru.measure(turned, [[-25, 25], [-25, 175]]).legs, [3]);
    // An arrow steps a cell of the grid: from a centre to the next cell's centre.
    const st = grid("square", 50, { sizeY: 30 });
    nearPt(ru.stepKey(st, "ArrowDown", false, false, [25, 15]), [25, 45]);
    nearPt(ru.stepKey(turned, "ArrowRight", false, false, sc.centreOf(turned, [0, 0])), sc.centreOf(turned, [1, 0]));
  });

  test("walls snap to half cells of the grid", () => {
    const g = grid("square", 50, { sizeY: 30 });
    assert.deepEqual(wl.snapWall(g, [26, 16]), [25, 15]);
    const tu = grid("square", 40, { angle: 30 });
    const p = wl.snapWall(tu, sc.fromGridSpace(tu, [41, 19]));
    nearPt(sc.toGridSpace(tu, p), [40, 20], 0.01);
  });

  test("vision: board units per unit of the measure are the cell's geometric mean", () => {
    near(ss.scaleOf({ grid: { size: 80, sizeY: 20, distance: 5 } }), 40 / 5);
    near(ss.scaleOf({ grid: { size: 70, distance: 5 } }), 14);
    near(vw.onRange({ size: 80, sizeY: 20, distance: Number.NaN }), 12 * 40);
  });
});

describe("a token on a stretched grid", () => {
  test("its box is cells·size wide and cells·sizeY high", () => {
    const g = grid("square", 50, { sizeY: 30 });
    assert.deepEqual(tk.tokenDims(2, g), { width: 100, height: 60 });
    assert.equal(tk.tokenSide(2, g), 100);
    assert.deepEqual(tk.tokenDims(1, null), { width: 70, height: 70 });
    const s = { box: { x: 1000, y: 0, width: 1000, height: 1000 }, grid: g };
    assert.deepEqual(fit.boxAt(s, { x: 1260, y: 320 }, 1), { x: 1250, y: 300, width: 50, height: 30 });
    assert.deepEqual(fit.fitToken([s], { x: 1240, y: 300, width: 70, height: 70 }, 1, "centre"), { x: 1250, y: 330, width: 50, height: 30 });
  });

  test("a key steps a column or a row of the grid as it lies", () => {
    const st = grid("square", 50, { sizeY: 30 });
    assert.deepEqual(tm.stepOf(st, "ArrowDown", false), [0, 30]);
    assert.deepEqual(tm.stepOf(st, "ArrowRight", false), [50, 0]);
    const tu = grid("square", 40, { angle: 30 });
    const a = (30 * Math.PI) / 180;
    nearPt(tm.stepOf(tu, "ArrowRight", false), [40 * Math.cos(a), 40 * Math.sin(a)]);
    const hx = grid("hex-flat", 60, { sizeY: 30 });
    const up = tm.stepOf(hx, "ArrowUp", false);
    nearPt(up, [0, -30]);
  });

  test("the window's box and the core's mirror agree on a stretched and on a turned grid", () => {
    const scenes = [
      { box: { x: 1000, y: 200, width: 900, height: 900 }, raw: { grid: { type: "square", size: 50, sizeY: 30, origin: [7, 3] } } },
      { box: { x: -300, y: 50, width: 900, height: 900 }, raw: { grid: { type: "square", size: 64, angle: 20, origin: [100, 80] } } },
      { box: { x: 0, y: 0, width: 900, height: 900 }, raw: { grid: { type: "square", size: 40, sizeY: 60, angle: -45, origin: [0, 0] } } },
    ];
    for (const s of scenes) {
      const g = sc.sceneOf({ type: "group", verso: { scene: s.raw } }).grid;
      const cell = tp.cellOf(s.raw, s.box.x, s.box.y);
      for (const cells of [1, 2, 3]) {
        for (const [fx, fy] of [[0.13, 0.77], [0.5, 0.5], [0.71, 0.29], [0.333, 0.901]]) {
          const centre = { x: s.box.x + fx * s.box.width, y: s.box.y + fy * s.box.height };
          const w = fit.boxAt({ box: s.box, grid: g }, centre, cells);
          const c = tp.boxIn(cell, [centre.x, centre.y], cells);
          [w.x, w.y, w.x + w.width, w.y + w.height].forEach((n, i) => near(n, c[i], 1e-6));
        }
      }
    }
  });
});
