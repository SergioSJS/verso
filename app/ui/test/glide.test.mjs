// A token's move drawn gliding (glide.ts; the maintainer, 2026-11-18: "o
// movimento com WASD está seco"): a step reaches its cell in GLIDE_MS from
// where it was drawn; a step that comes mid-glide goes on from where the
// token is drawn (never back), and never past its cell; this viewer's own
// step only leans toward its cell until the room took it, and comes back
// when refused, never near the wall between; a jump of many cells, or a
// drag, is drawn at once.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/glide.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/glide",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const g = await import("./.bundles/glide/glide.mjs");

let T = 1000;
performance.now = () => T;
const CELL = 70;

/** Where the token is drawn: where it is, plus the glide's offset. */
const drawn = (gl, id, at) => {
  const o = gl.offset(id);
  return { x: at.x + o.x, y: at.y + o.y };
};

describe("a token's move drawn gliding", () => {
  test("a step glides from the cell it left to its cell in GLIDE_MS, easing in and out", () => {
    const gl = new g.Glides();
    gl.place("t", 0, 0, CELL);
    gl.place("t", CELL, 0, CELL);
    assert.deepEqual(drawn(gl, "t", { x: CELL, y: 0 }), { x: 0, y: 0 });
    const xs = [];
    for (let t = 0; t <= g.GLIDE_MS; t += 10) {
      T = 1000 + t;
      xs.push(drawn(gl, "t", { x: CELL, y: 0 }).x);
    }
    assert.equal(xs.at(-1), CELL);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] >= xs[i - 1], "never back");
    assert.ok(xs[1] < CELL * 0.1, "starts slowly");
    gl.close();
  });

  test("a key held down: each step goes on from where the token is drawn, never back, never past its cell", () => {
    T = 1000;
    const gl = new g.Glides();
    gl.place("t", 0, 0, CELL);
    let at = 0;
    let last = 0;
    for (let n = 1; n <= 8; n++) {
      // A step every 45 ms, each while the one before still glides.
      const before = drawn(gl, "t", { x: at, y: 0 }).x;
      at = n * CELL;
      gl.place("t", at, 0, CELL);
      assert.ok(Math.abs(drawn(gl, "t", { x: at, y: 0 }).x - before) < 1e-9, "no jump when a step starts");
      for (let k = 0; k < 9; k++) {
        T += 5;
        const x = drawn(gl, "t", { x: at, y: 0 }).x;
        assert.ok(x >= last - 1e-9, `never back (${x} < ${last})`);
        assert.ok(x <= at + 1e-9, `never past its cell (${x} > ${at})`);
        last = x;
      }
    }
    T += 1000;
    assert.equal(drawn(gl, "t", { x: at, y: 0 }).x, at);
    gl.close();
  });

  test("this viewer's step leans toward its cell until the room took it, then goes on", () => {
    T = 1000;
    const gl = new g.Glides();
    gl.place("t", 0, 0, CELL);
    gl.expect("t");
    gl.place("t", CELL, 0, CELL);
    let most = 0;
    for (let t = 0; t < 400; t += 10) {
      T = 1000 + t;
      most = Math.max(most, drawn(gl, "t", { x: CELL, y: 0 }).x);
    }
    assert.ok(most > 0 && most <= 6 + 1e-9, `a lean of a few units (${most})`);
    g.answered("t", true);
    T += g.GLIDE_MS;
    assert.equal(drawn(gl, "t", { x: CELL, y: 0 }).x, CELL);
    gl.close();
  });

  test("refused, the lean comes back to where it was, never near the wall half a cell on", () => {
    T = 1000;
    const gl = new g.Glides();
    gl.place("t", 0, 0, CELL);
    gl.expect("t");
    gl.place("t", 0, CELL, CELL);
    T += 30;
    gl.refused();
    let most = 0;
    for (let t = 0; t <= g.GLIDE_MS; t += 5) {
      T += 5;
      most = Math.max(most, drawn(gl, "t", { x: 0, y: CELL }).y);
    }
    assert.ok(most <= 6 + 1e-9, `never past a lean (${most})`);
    assert.equal(drawn(gl, "t", { x: 0, y: CELL }).y, 0);
    // The room's state brings the token back: drawn where it is.
    gl.place("t", 0, 0, CELL);
    assert.deepEqual(drawn(gl, "t", { x: 0, y: 0 }), { x: 0, y: 0 });
    T += 1000;
    assert.deepEqual(gl.offset("t"), { x: 0, y: 0 });
    gl.close();
  });

  test("another viewer's step glides at once, with no lean; a far jump and a drag are drawn at once", () => {
    T = 1000;
    const gl = new g.Glides();
    gl.place("t", 0, 0, CELL);
    gl.place("t", CELL, 0, CELL);
    T += g.GLIDE_MS / 2;
    const half = drawn(gl, "t", { x: CELL, y: 0 }).x;
    assert.ok(half > CELL * 0.3 && half < CELL * 0.7, String(half));
    gl.place("t", 10 * CELL, 0, CELL);
    assert.deepEqual(gl.offset("t"), { x: 0, y: 0 });
    gl.place("t", 11 * CELL, 0, CELL, true);
    assert.deepEqual(gl.offset("t"), { x: 0, y: 0 });
    gl.setDragging(true);
    gl.place("t", 12 * CELL, 0, CELL);
    assert.deepEqual(gl.offset("t"), { x: 0, y: 0 });
    gl.close();
  });

  test("a segment's start speed is cut to what never overshoots", () => {
    const s = g.segFrom(0, { x: 0, y: 0 }, { x: 10, y: 5 }, { x: 10, y: 0 }, 100);
    assert.equal(s.v0.y, 0, "nothing sideways");
    assert.ok(s.v0.x <= (3 * 10) / 100 + 1e-12);
    for (let t = 0; t <= 100; t += 2) assert.ok(g.segAt(s, t).p.x <= 10 + 1e-9);
  });
});
