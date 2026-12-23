// The fog's *Células* painted by a drag (the review of 2026-12-22): the
// cells between two places of a quick hand, and one outline for them all.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/fogCells.ts", "src/board/scene.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/fogCells",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { CellTrail, outlineOf } = await import("./.bundles/fogCells/fogCells.mjs");
const scene = await import("./.bundles/fogCells/scene.mjs");

const grid = (over = {}) => ({ type: "square", size: 50, sizeY: 50, angle: 0, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 1, width: 1, ...over });
const pairs = (flat) => flat.reduce((out, v, i) => (i % 2 ? (out[out.length - 1].push(v), out) : [...out, [v]]), []);
const area = (flat) => Math.abs(pairs(flat).reduce((s, a, i, p) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2);
const inside = (polys, x, y) => polys.some((f) => pairs(f).reduce((in_, [ax, ay], i, p) => {
  const [bx, by] = p[(i + 1) % p.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !in_ : in_;
}, false));

describe("the cells a drag passes over", () => {
  test("one press is one cell; a quick hand skips none; a cell passed twice counts once", () => {
    const t = new CellTrail(grid(), [25, 25]);
    assert.deepEqual(t.cells, [[0, 0]]);
    assert.equal(t.to([30, 30]), false, "still in it");
    assert.equal(t.to([525, 25]), true, "ten cells in one move");
    assert.deepEqual(t.cells.map((c) => c[0]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(t.to([25, 25]), false, "and back over them");
  });
});

describe("one outline for them", () => {
  test("a corridor of twenty cells is one rectangle of four points", () => {
    const got = outlineOf(grid(), Array.from({ length: 20 }, (_, i) => [i, 3]));
    assert.equal(got.length, 1);
    assert.equal(got[0].length, 8, JSON.stringify(got));
    assert.equal(area(got[0]), 20 * 50 * 50);
  });
  test("an L, a stretched and a turned grid, and hexagons keep every cell and add none", () => {
    for (const g of [grid(), grid({ sizeY: 65 }), grid({ angle: 20 }), grid({ type: "hex-pointy" }), grid({ type: "hex-flat", angle: 15, sizeY: 60 })]) {
      const cells = [[2, 2], [3, 2], [4, 2], [4, 3], [4, 4]];
      const got = outlineOf(g, cells);
      assert.equal(got.length, 1, `${g.type} ${g.angle}`);
      const one = area(outlineOf(g, [[0, 0]])[0]);
      assert.ok(Math.abs(area(got[0]) - 5 * one) < 1, `${g.type}: ${area(got[0])} of ${5 * one}`);
      for (let q = 0; q < 7; q++)
        for (let r = 0; r < 7; r++) {
          const [x, y] = scene.centreOf(g, [q, r]);
          assert.equal(inside(got, x, y), cells.some((c) => c[0] === q && c[1] === r), `${g.type} ${g.angle}: cell ${q},${r}`);
        }
    }
  });
  test("cells in a ring leave the one in the middle as it was", () => {
    const ring = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
    const got = outlineOf(grid(), ring);
    assert.equal(inside(got, 75, 75), false, "the middle");
    for (const [q, r] of ring) assert.equal(inside(got, q * 50 + 25, r * 50 + 25), true, `${q},${r}`);
  });
  test("cells that meet at a corner are both there", () => {
    const got = outlineOf(grid(), [[0, 0], [1, 1]]);
    assert.equal(inside(got, 25, 25) && inside(got, 75, 75), true);
    assert.equal(inside(got, 75, 25) || inside(got, 25, 75), false);
  });
});
