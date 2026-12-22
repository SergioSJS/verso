// The edge of sight drawn straight (sightEdge.ts; the maintainer,
// 2026-11-18: "essa visão de escada não dá pra ser linha reta?"), and the
// sight drawn at once with the token (visionDraw.ts; no fade, 2026-11-20):
// - a player's edge runs along chords of her squares in sight: every chord
//   lies in those squares (a closed region), every pixel of a covered
//   square and the pixel round it stays solid, explored never lighter, and
//   nothing outside the squares in sight is drawn lighter than before;
// - a diagonal edge is a line, not a staircase (its residual from a line
//   well under the staircase's);
// - with the window's own sweep (the game master, solo play) the edge lies
//   on the true line within a pixel;
// - a new picture is drawn at once, nothing of the one before mixed in;
// - the cost, before and after, printed.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { deflateSync } from "node:zlib";

await esbuild.build({
  entryPoints: ["src/board/sightEdge.ts", "src/board/softMask.ts", "src/board/visionDraw.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sightEdge",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const edge = await import("./.bundles/sightEdge/sightEdge.mjs");
const soft = await import("./.bundles/sightEdge/softMask.mjs");
const vd = await import("./.bundles/sightEdge/visionDraw.mjs");

const alphaOf = (pic, x, y) => pic.data[((y + 1) * pic.width + x + 1) * 4 + 3];

/** A layer: in sight (0) below a line of slope `m` through (0, c), covered
 *  (1) above it, explored (2) in a band just above when `band`. */
function slope(cols, rows, m, c, band = 0) {
  const L = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      // Wholly in sight: the square's top corners below the line (y down: larger y is below).
      const top = Math.min(r, r);
      const inSight = top >= m * q + c && top >= m * (q + 1) + c;
      const ex = band > 0 && !inSight && r + 1 >= m * (q + 0.5) + c - band;
      L[r * cols + q] = inSight ? 0 : ex ? 2 : 1;
    }
  return L;
}

/** Per column of pixels, where the clear part begins (the first row from
 *  the top whose alpha falls under half), in squares. */
function edgeRows(pic, cols, rows, k, level = 128) {
  const out = [];
  for (let X = 0; X < cols * k; X++) {
    let y = null;
    for (let Y = 1; Y < rows * k; Y++) {
      const a0 = alphaOf(pic, X, Y - 1);
      const a1 = alphaOf(pic, X, Y);
      if (a0 >= level && a1 < level) {
        // Where the level falls between the two pixels' middles.
        y = (Y - 0.5 + (a0 - level) / (a0 - a1)) / k;
        break;
      }
    }
    out.push([(X + 0.5) / k, y]);
  }
  return out;
}

/** How far points lie from their least-squares line, at most. */
function residual(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const [x, y] of pts) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
  }
  const b = sxy / sxx;
  return Math.max(...pts.map(([x, y]) => Math.abs(y - (my + b * (x - mx)))));
}

describe("a player's edge of sight along chords", () => {
  test("the outline of the squares: one square, two that touch at a corner", () => {
    const one = new Uint8Array(9);
    one[4] = 1;
    const l = edge.loopsOf(3, 3, one);
    assert.equal(l.length, 1);
    assert.deepEqual(Array.from(l[0]).length, 8);
    const two = new Uint8Array([1, 0, 0, 1]);
    // In a 2 × 2 raster, past which a square is the edge's own: two regions.
    assert.equal(edge.loopsOf(2, 2, two).length, 2);
  });
  test("a chord never crosses a square not in sight", () => {
    const on = new Uint8Array([1, 1, 1, 1, 0, 1, 1, 1, 1]);
    assert.equal(edge.insideOn(3, 3, on, 0, 0, 3, 3), false);
    assert.equal(edge.insideOn(3, 3, on, 0, 0, 3, 0), true);
    // Touching the hole at a corner only: inside the closed region.
    assert.equal(edge.insideOn(3, 3, on, 0, 2, 1, 1), true);
  });
  test("the outline keeps the end of a wall, where its shadow begins, and never leaves the squares there (the review of 2026-12-22)", () => {
    // In sight under a wall along the row 20; past its end, at x = 40, under
    // the shadow's line, which rises half a square a square.
    const [cols, rows] = [90, 60];
    const on = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) if (r >= 20 || (q >= 40 && r + 0.5 > 20 - (q + 0.5 - 40) * 0.5)) on[r * cols + q] = 1;
    for (const loop of edge.loopsOf(cols, rows, on)) {
      const l = edge.chordsOf(cols, rows, on, loop);
      const n = l.length / 2;
      let end = Infinity;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        end = Math.min(end, Math.hypot(l[2 * i] - 40, l[2 * i + 1] - 20));
        // Between the wall's end and the scene's edge.
        const [ax, ay, bx, by] = [l[2 * j], l[2 * j + 1], l[2 * i], l[2 * i + 1]];
        if (Math.min(ax, bx) < 30 || Math.max(ax, bx) > 85 || Math.max(ay, by) > 25) continue;
        assert.ok(edge.insideOn(cols, rows, on, ax, ay, bx, by), `(${ax}, ${ay}) to (${bx}, ${by})`);
      }
      assert.ok(end < 1.1, `the outline's nearest corner lies ${end.toFixed(2)} squares off the wall's end`);
    }
  });
  test("every chord lies in the squares in sight, and a staircase becomes a few long lines", () => {
    for (const m of [0.25, 0.4, 0.75, 1, 1.6]) {
      const cols = 40;
      const rows = 60;
      const L = slope(cols, rows, m, 3);
      const on = Uint8Array.from(L, (v) => (v === 0 ? 1 : 0));
      for (const loop of edge.loopsOf(cols, rows, on)) {
        const ch = edge.chordsOf(cols, rows, on, loop, false);
        const n = ch.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) assert.ok(edge.insideOn(cols, rows, on, ch[2 * j], ch[2 * j + 1], ch[2 * i], ch[2 * i + 1]), `slope ${m}`);
        // Each chord's two corners cut twice: four points a chord.
        assert.ok(n < loop.length / 2 / 3, `slope ${m}: ${n} chords for ${loop.length / 2} corners`);
      }
    }
  });
  test("never lighter where covered (and the pixel round it) or explored; nothing outside the squares in sight changes", () => {
    let s = 7;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const k of [4, 2]) {
      for (let seed = 0; seed < 6; seed++) {
        const cols = 30;
        const rows = 24;
        const L = new Uint8Array(cols * rows).fill(1);
        for (let n = 0; n < 5; n++) {
          const cx = rnd() * cols;
          const cy = rnd() * rows;
          const r = 3 + rnd() * 7;
          for (let y = 0; y < rows; y++)
            for (let x = 0; x < cols; x++) {
              const d = Math.hypot(x - cx, y - cy);
              if (d < r) L[y * cols + x] = 0;
              else if (d < r * 1.5 && L[y * cols + x] === 1) L[y * cols + x] = 2;
            }
        }
        const before = soft.softPixels(cols, rows, L, k);
        const after = soft.softPixels(cols, rows, L, k);
        edge.straightEdge(after, cols, rows, L, k, null);
        for (let Y = 0; Y < rows * k; Y++)
          for (let X = 0; X < cols * k; X++) {
            const q = Math.floor(X / k);
            const r = Math.floor(Y / k);
            const v = L[r * cols + q];
            const a = alphaOf(after, X, Y);
            if (v !== 0) assert.equal(a, alphaOf(before, X, Y), `k ${k} (${X}, ${Y}) not in sight changed`);
            if (v === 1) assert.equal(a, 255);
            let ring = false;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const qq = Math.floor((X + dx) / k);
                const rr = Math.floor((Y + dy) / k);
                if (qq >= 0 && rr >= 0 && qq < cols && rr < rows && L[rr * cols + qq] === 1) ring = true;
              }
            if (ring) assert.equal(a, 255, `k ${k} (${X}, ${Y}) round a covered square`);
          }
      }
    }
  });
  test("a diagonal edge is a line, not a staircase", () => {
    const cols = 48;
    const rows = 48;
    const k = 4;
    for (const m of [0.15, 0.4, 0.75]) {
      const L = slope(cols, rows, m, 4);
      const stair = soft.softPixels(cols, rows, L, k);
      const line = soft.softPixels(cols, rows, L, k);
      edge.straightEdge(line, cols, rows, L, k, null);
      const inner = (pts) => pts.filter(([x, y]) => y !== null && x > 6 && x < cols - 8 && y > 2 && y < rows - 4);
      // Every level of the fade, its faint outer part too (where a
      // staircase shows), as straight as a line.
      const levels = [24, 64, 128, 208];
      const at = (pic) => levels.map((lv) => residual(inner(edgeRows(pic, cols, rows, k, lv))));
      const rs = at(stair);
      const rl = at(line);
      console.log(`slope ${m}: from a line at alpha ${levels.join(", ")}: the staircase ${rs.map((v) => v.toFixed(2)).join(", ")} squares; the chords ${rl.map((v) => v.toFixed(2)).join(", ")}`);
      // The faint outer part of the fade shows the steps; a chord is a line.
      assert.ok(Math.max(...rl) < 0.2, `slope ${m}: ${rl}`);
      assert.ok(Math.max(...rl) <= Math.max(...rs) + 0.01, `slope ${m}: ${rl} against ${rs}`);
      // A long run and a step, the staircase the maintainer saw: a quarter.
      if (m < 0.2) assert.ok(Math.max(...rl) < Math.max(...rs) / 3, `slope ${m}: ${rl} against ${rs}`);
    }
  });
});

describe("the edge along the window's own sweep (game master, solo)", () => {
  test("the edge lies on the true line, within a pixel", () => {
    const cols = 40;
    const rows = 40;
    const k = 4;
    const m = 0.5;
    const c = 6;
    const L = slope(cols, rows, m, c);
    // The true sight: everything below y = m x + c (a polygon, far corners).
    const poly = Float64Array.from([-5, m * -5 + c, 50, m * 50 + c, 50, 50, -5, 50]);
    const pic = soft.softPixels(cols, rows, L, k);
    edge.straightEdge(pic, cols, rows, L, k, [{ poly, o: [20, 39], range: null, angle: 360, facing: 0 }]);
    for (const [x, y] of edgeRows(pic, cols, rows, k)) {
      if (x < 2 || x > cols - 2) continue;
      assert.ok(Math.abs(y - (m * x + c)) <= 1.5 / k, `at ${x}: ${y} against ${m * x + c}`);
    }
  });
});

describe("the sight lands with the token, at once", () => {
  // The maintainer, 2026-11-20 (ADR 0124 fork 2): no fade and no glide; a
  // token's sight comes with the token's drop or key step, in one frame.
  test("a new picture of the same scene is drawn alone, with nothing of the one before", () => {
    const calls = [];
    const canvas = { width: 100, height: 100 };
    const ctx = { canvas, drawImage: (img) => calls.push(img), set imageSmoothingEnabled(_) {}, set imageSmoothingQuality(_) {} };
    const a = { id: "before" };
    const b = { id: "after" };
    vd.drawMask(ctx, a, 0, 0, 100, 100);
    vd.drawMask(ctx, b, 0, 0, 100, 100);
    assert.deepEqual(calls, [a, b]);
    assert.equal(vd.fading, undefined, "no fade is kept");
  });
});

describe("what it costs", () => {
  test("a picture's build, before and after (printed)", () => {
    const cases = [
      { name: "a room, 50 × 50 squares, a sight of 11", cols: 50, rows: 50, r: 11 },
      { name: "a hall, 200 × 200 squares, a sight of 60", cols: 200, rows: 200, r: 60 },
      { name: "a dungeon, 512 × 512 squares, a sight of 105", cols: 512, rows: 512, r: 105 },
    ];
    for (const cs of cases) {
      const { cols, rows, r } = cs;
      const L = new Uint8Array(cols * rows);
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const d = Math.hypot(x - cols / 2, y - rows / 2);
          // A wall's shadow cuts the disc on its right: a diagonal edge.
          const shadow = x > cols / 2 + 3 && y < rows / 2 + (x - cols / 2) * 0.6 - 4;
          L[y * cols + x] = d < r && !shadow ? 0 : d < r * 1.3 ? 2 : 1;
        }
      const k = vd.pixelsOf(cols, rows);
      // The processor time the work took (this process's user and system
      // time, process.cpuUsage), not the time on the clock: the full battery
      // runs the test files side by side with cargo and Docker, and the clock
      // then counts the time the work waited for a core too — 249 ms for a
      // mean, 380 ms even for the fastest of five, where the build takes
      // 23 ms alone — so the bound failed on load, not on cost. Time spent
      // waiting behind other processes is not processor time; the fastest
      // of five still leaves out a collection of garbage falling in one run.
      const cpuMs = () => {
        const u = process.cpuUsage();
        return (u.user + u.system) / 1000;
      };
      const time = (f) => {
        f();
        let best = Infinity;
        for (let i = 0; i < 5; i++) {
          const t = cpuMs();
          f();
          best = Math.min(best, cpuMs() - t);
        }
        return best;
      };
      const before = time(() => soft.softPixels(cols, rows, L, k));
      const after = time(() => edge.straightEdge(soft.softPixels(cols, rows, L, k), cols, rows, L, k, null));
      console.log(`${cs.name}: the picture ${before.toFixed(2)} ms of processor before, ${after.toFixed(2)} ms with the straight edge`);
      assert.ok(after < 120, cs.name);
    }
  });
});

// A torch's reach meeting a straight wall (the real-Mac review of
// 2026-11-23: Bia's torch, 32 squares of reach, its circle met the room's
// floor wall 12 squares below her, and the chord between them drew the dark
// as a ramp over the lit floor): the wall's run stays straight to the
// circle, the circle round beyond it.
describe("a wall met by a light's reach", () => {
  const cols = 90;
  const rows = 70;
  const g = { x: 45, y: 30, dim: 32 };
  const wall = 42;
  const on = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      // The disc-touch rule (`centre_reach`), above the wall.
      const nx = Math.max(0, Math.abs(q + 0.5 - g.x) - 0.5);
      const ny = Math.max(0, Math.abs(r + 0.5 - g.y) - 0.5);
      if (r < wall && nx * nx + ny * ny < g.dim * g.dim) on[r * cols + q] = 1;
    }
  /** The lowest the outline reaches over the vertical line `x`. */
  const floorAt = (l, x) => {
    let low = -Infinity;
    const n = l.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay, bx, by] = [l[2 * j], l[2 * j + 1], l[2 * i], l[2 * i + 1]];
      if ((ax - x) * (bx - x) > 0 || ax === bx) continue;
      low = Math.max(low, ay + ((x - ax) / (bx - ax)) * (by - ay));
    }
    return low;
  };
  const meets = Math.sqrt(g.dim * g.dim - (wall - g.y) ** 2);
  const worst = (reach) => {
    const [loop] = edge.loopsOf(cols, rows, on);
    const l = edge.chordsOf(cols, rows, on, loop, true, reach);
    let w = 0;
    for (let x = g.x - meets + 1; x <= g.x + meets - 1; x += 0.25) w = Math.max(w, wall - floorAt(l, x));
    return w;
  };
  test("the wall is drawn straight up to the light's circle", () => {
    assert.ok(worst([g]) < 0.05, `the wall's line lifted ${worst([g]).toFixed(2)} squares off the wall`);
  });
  test("no chord is made along the circle: past it the squares off are taken as on, and only by it", () => {
    const open = edge.reachOpen(cols, rows, on, [g]);
    let added = 0;
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < cols; q++) {
        const i = r * cols + q;
        if (on[i]) assert.equal(open[i], 1, "a square on stays on");
        if (on[i] || !open[i]) continue;
        added++;
        const d = Math.hypot(q + 0.5 - g.x, r + 0.5 - g.y) - g.dim;
        assert.ok(d >= 0 && d <= 2.5, `(${q}, ${r}) taken as on ${d.toFixed(2)} squares past the circle`);
      }
    assert.ok(added > 50, `${added} taken as on`);
    // Every chord clears the circle's squares above the wall: the arc is the ring's alone
    // (inside the raster: its circle runs past the top, where nothing is drawn).
    const loops = edge.loopsOf(cols, rows, open).map((l) => edge.chordsOf(cols, rows, open, l, true, [g]));
    for (const l of loops) for (let i = 0; i < l.length; i += 2) if (l[i + 1] >= 0 && l[i + 1] < wall - 1.5) assert.ok(Math.hypot(l[i] - g.x, l[i + 1] - g.y) >= g.dim - 0.25, `a chord's corner ${(g.dim - Math.hypot(l[i] - g.x, l[i + 1] - g.y)).toFixed(2)} inside the circle`);
    assert.equal(edge.reachOpen(cols, rows, on, []), on, "no reach: the very squares");
  });
  test("without the reach the corner was cut (the ramp this test keeps away)", () => {
    assert.ok(worst([]) > 0.5, `no ramp without the reach: ${worst([]).toFixed(2)}`);
  });
  // The game master's masks take the reach from the glow his view answers
  // (2026-11-24: the core's, as a player is served hers), never from a rule
  // of the window's own: read back, the wall is as straight.
  test("the glow a view answers reads back to the same reach and lit squares, and the wall stays straight", async () => {
    const packed = Buffer.alloc(Math.ceil((cols * rows) / 8));
    for (let i = 0; i < on.length; i++) if (on[i]) packed[i >> 3] |= 1 << (i & 7);
    const glow = { lit: deflateSync(packed).toString("base64"), rings: [[g.x, g.y, 10, g.dim, 360, 0]] };
    const round = await vd.answeredRound({ cols, rows, glow });
    assert.ok(round, "read");
    assert.deepEqual(round.lit, on);
    assert.equal(round.rings.length, 1);
    assert.deepEqual([round.rings[0].x, round.rings[0].y, round.rings[0].dim], [g.x, g.y, g.dim]);
    assert.ok(worst(round.rings) < 0.05, `the wall's line lifted ${worst(round.rings).toFixed(2)} squares off the wall`);
  });
  test("a view with no glow (no light, or a server older than the field): no reach, the masks square-edged", async () => {
    assert.equal(await vd.answeredRound({ cols, rows }), null);
    assert.equal(await vd.answeredRound({ cols, rows, glow: null }), null);
    assert.equal(await vd.answeredRound({ cols, rows, glow: { lit: "not bits", rings: [[g.x, g.y, 10, g.dim, 360, 0]] } }), null);
  });
});
