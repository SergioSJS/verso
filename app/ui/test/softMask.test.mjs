// A viewer's squares drawn with a soft edge (softMask.ts; the maintainer,
// 2026-11-18: "o raio de visão está todo quadriculado"): what was served
// covered is never drawn lighter — every pixel of a covered square, and the
// pixel round it (what smoothing mixes in), stays solid; explored stays at
// least dimmed, one plain tint with no hatch (2026-11-19); the feather
// falls on the clear side only,
// about a square wide, and clear far from any edge stays clear; a round edge
// (a token's sight) is drawn round, not stepped.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/softMask.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/softMask",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const soft = await import("./.bundles/softMask/softMask.mjs");

/** A layer drawn by a seeded pseudo-random walk: blobs of each kind. */
function layerOf(cols, rows, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const L = new Uint8Array(cols * rows).fill(1);
  for (let n = 0; n < 6; n++) {
    const cx = rnd() * cols;
    const cy = rnd() * rows;
    const r = 2 + rnd() * 6;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < r) L[y * cols + x] = 0;
        else if (d < r * 1.7 && L[y * cols + x] === 1) L[y * cols + x] = 2;
      }
  }
  // A few lone squares of each kind: the hardest edges.
  for (let n = 0; n < 8; n++) L[Math.floor(rnd() * cols * rows)] = n % 3;
  return L;
}

const alphaOf = (pic, x, y) => pic.data[((y + 1) * pic.width + x + 1) * 4 + 3];

describe("a viewer's squares drawn soft", () => {
  for (const k of [4, 2]) {
    test(`never lighter where covered or explored, the feather on the clear side (${k} pixels a square)`, () => {
      for (const seed of [1, 7, 42, 99]) {
        const [cols, rows] = [37, 23];
        const L = layerOf(cols, rows, seed);
        const pic = soft.softPixels(cols, rows, L, k);
        assert.equal(pic.width, cols * k + 2);
        assert.equal(pic.height, rows * k + 2);
        const W = cols * k;
        const H = rows * k;
        const kind = (x, y) => L[Math.floor(y / k) * cols + Math.floor(x / k)];
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const a = alphaOf(pic, x, y);
            // The pixel and the ring round it: what a smooth scale mixes.
            let most = 0;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx;
                const yy = y + dy;
                if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
                const v = kind(xx, yy);
                most = Math.max(most, v === 1 ? 255 : v === 2 ? soft.DIM : 0);
              }
            assert.ok(a >= most, `seed ${seed} pixel ${x},${y}: ${a} < ${most}`);
            // Clear two squares away from anything served covered or explored: clear.
            let far = true;
            const q = Math.floor(x / k);
            const r = Math.floor(y / k);
            for (let dr = -2; dr <= 2 && far; dr++)
              for (let dq = -2; dq <= 2; dq++) {
                const qq = Math.min(cols - 1, Math.max(0, q + dq));
                const rr = Math.min(rows - 1, Math.max(0, r + dr));
                if (L[rr * cols + qq] !== 0) {
                  far = false;
                  break;
                }
              }
            if (far) assert.equal(a, 0, `far clear at ${x},${y}`);
          }
      }
    });
  }

  test("explored is one plain tint, no diagonal hatch, and covered stays solid (2026-11-19)", () => {
    for (const k of [4, 2]) {
      // Explored on the left, covered on the right: far from the edge each
      // is one value, pixel for pixel.
      const [cols, rows] = [12, 6];
      const L = new Uint8Array(cols * rows);
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) L[r * cols + q] = q < 6 ? 2 : 1;
      const pic = soft.softPixels(cols, rows, L, k);
      const seen = { explored: new Set(), covered: new Set() };
      for (let y = 0; y < rows * k; y++)
        for (let x = 0; x < cols * k; x++) {
          const q = Math.floor(x / k);
          if (q < 3) seen.explored.add(alphaOf(pic, x, y));
          if (q >= 6) seen.covered.add(alphaOf(pic, x, y));
        }
      assert.deepEqual([...seen.explored], [soft.DIM], `explored, ${k} pixels a square`);
      assert.deepEqual([...seen.covered], [255], `covered, ${k} pixels a square`);
      // Half dark at most: the map reads under it.
      assert.ok(soft.DIM >= 96 && soft.DIM <= 160, `DIM ${soft.DIM}`);
    }
    assert.equal("HATCH" in soft, false, "no hatch value left");
  });

  test("the game master's looks (2026-11-19): fog mode's players' fog and a token's reach are translucent, a player's own solid", () => {
    const [cols, rows] = [15, 5];
    const L = new Uint8Array(cols * rows);
    // Clear, explored, covered: five columns each.
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) L[r * cols + q] = q < 5 ? 0 : q < 10 ? 2 : 1;
    const middle = (pic, q) => alphaOf(pic, q * 4 + 2, 10);
    const look = (l) => {
      const pic = soft.softPixels(cols, rows, L, 4, l);
      return [middle(pic, 1), middle(pic, 7), middle(pic, 13)];
    };
    // A player's (the default): covered solid, explored dimmed, in sight clear.
    assert.deepEqual(look(undefined), [0, soft.DIM, 255]);
    assert.deepEqual(look(soft.SOLID), [0, soft.DIM, 255]);
    // Fog mode, no token: the three told apart, the map read through all.
    const [c0, e0, v0] = look(soft.SHADE);
    assert.equal(c0, 0);
    assert.ok(e0 > 40 && e0 < v0 && v0 < 200, `shade ${e0} ${v0}`);
    // Fog mode off, a token: one shade outside its sight.
    const [c1, e1, v1] = look(soft.REACH);
    assert.equal(c1, 0);
    assert.equal(e1, v1);
    assert.ok(v1 > 60 && v1 < 140, `reach ${v1}`);
  });

  test("a straight edge fades over about a square, beginning a pixel past it", () => {
    // Covered left of column 5, clear right of it.
    const [cols, rows] = [10, 5];
    const L = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let q = 0; q < 5; q++) L[r * cols + q] = 1;
    const pic = soft.softPixels(cols, rows, L, 4);
    const row = Array.from({ length: 10 * 4 }, (_, x) => alphaOf(pic, x, 8));
    assert.deepEqual(row.slice(0, 22), new Array(22).fill(255));
    // The bell's blur read through the soft step: 239, 154, 71, 21, 2, then
    // clear — about a square and a quarter (five pixels) of fade.
    assert.deepEqual(row.slice(22, 27), [239, 154, 71, 21, 2]);
    assert.deepEqual(row.slice(27), new Array(13).fill(0));
    for (let x = 20; x < 27; x++) assert.ok(row[x] >= row[x + 1], "it only fades");
  });

  // Where a picture drawn smoothly (as drawMask scales it) is half covered,
  // read between its pixels.
  const half = (pic) => {
    const px = (x, y) => alphaOf(pic, x, y);
    return (x, y) => {
      x -= 0.5;
      y -= 0.5;
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [x - x0, y - y0];
      return (px(x0, y0) * (1 - fx) + px(x0 + 1, y0) * fx) * (1 - fy) + (px(x0, y0 + 1) * (1 - fx) + px(x0 + 1, y0 + 1) * fx) * fy;
    };
  };

  for (const [k, most] of [[4, 0.08], [2, 0.12]]) {
    test(`a round edge of squares is drawn round, its steps under ${most} of a square (${k} pixels a square; the Torre, 2026-11-18)`, () => {
      // A token's sight: a disc of 14 squares clear, covered round it.
      const [n, R] = [40, 14];
      const c = n / 2;
      const L = new Uint8Array(n * n);
      for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) if (Math.hypot(q + 0.5 - c, r + 0.5 - c) > R) L[r * n + q] = 1;
      const a = half(soft.softPixels(n, n, L, k));
      // The edge's distance from the middle every half degree, against its
      // mean over ten degrees round it: the steps that are left.
      const ds = [];
      for (let t = 0; t < 360; t += 0.5) {
        const [ux, uy] = [Math.cos((t * Math.PI) / 180), Math.sin((t * Math.PI) / 180)];
        let d = 0;
        while (a(c * k + ux * d, c * k + uy * d) < 128) d += 0.05;
        ds.push(d);
      }
      let worst = 0;
      for (let i = 0; i < ds.length; i++) {
        let s = 0;
        for (let j = -10; j <= 10; j++) s += ds[(i + j + ds.length) % ds.length];
        worst = Math.max(worst, Math.abs(ds[i] - s / 21));
      }
      assert.ok(worst / k < most, `steps of ${(worst / k).toFixed(3)} of a square`);
    });
  }

  test("the edge is copied one pixel out, so smoothing never mixes the outside in", () => {
    const L = new Uint8Array([1, 0, 2, 1]);
    const pic = soft.softPixels(2, 2, L, 4);
    const at = (x, y) => pic.data[(y * pic.width + x) * 4 + 3];
    for (let y = 1; y < pic.height - 1; y++) {
      assert.equal(at(0, y), at(1, y));
      assert.equal(at(pic.width - 1, y), at(pic.width - 2, y));
    }
    for (let x = 0; x < pic.width; x++) {
      assert.equal(at(x, 0), at(x, 1));
      assert.equal(at(x, pic.height - 1), at(x, pic.height - 2));
    }
  });

  test("a square all of one kind round it is one value: all covered solid, all clear empty", () => {
    assert.deepEqual(Array.from(soft.patchOf((1 << 25) - 1, 4)), new Array(16).fill(255));
    assert.deepEqual(Array.from(soft.patchOf(0, 4)), new Array(16).fill(0));
  });
});
