// Guessing a scene map's grid (the grid aligner, decisions of 2026-11-19
// A2/A8/A9/A10/A11; gridDetect.ts, gridGuess.ts, gridDetectWorker.ts): the
// detector on synthetic maps made by the memo's bench generator (square
// clean, faint 1 px lines found in the full-resolution windows, stretched,
// turned, hex pointy and flat, no grid), the live support (an aligned grid
// high, one half a cell off low, in well under a frame), the file name's
// patterns and the bare `CxR` rule, the size's cells as suggestions only,
// the order of the guess, and the worker's messages with a stand-in canvas.
//
// Tolerances: cell within 0.1 px and origin within 1 px of the truth (the
// bench measured 0.002–0.1 px and 0.05–0.57 px on these maps); a turn
// within 0.05°.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/gridDetect.ts", "src/board/gridGuess.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/gridDetect",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
await esbuild.build({
  entryPoints: ["src/board/gridDetectWorker.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  outfile: "test/.bundles/gridDetect/worker.js",
  logLevel: "error",
});
const gd = await import("./.bundles/gridDetect/gridDetect.mjs");
const gg = await import("./.bundles/gridDetect/gridGuess.mjs");

// ---------- the bench's generator (grid-align-2026-11-19/bench.mjs) ----------
// with a cell height of its own (a stretched grid) and a turn of the whole map

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(W, H, o) {
  const r = rng(o.seed ?? 1);
  const img = new Float32Array(W * H);
  const cs = 300, gw = Math.ceil(W / cs) + 2;
  const g = new Float32Array(gw * (Math.ceil(H / cs) + 2)).map(() => 90 + r() * 110);
  for (let y = 0; y < H; y++) {
    const fy = y / cs, iy = Math.floor(fy), ty = fy - iy;
    for (let x = 0; x < W; x++) {
      const fx = x / cs, ix = Math.floor(fx), tx = fx - ix;
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      img[y * W + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
  }
  const rect = (x0, y0, w, h, v, edge, ev) => {
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++)
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
        const e = x - x0 < edge || x0 + w - 1 - x < edge || y - y0 < edge || y0 + h - 1 - y < edge;
        img[y * W + x] = e ? ev : v;
      }
  };
  const art = o.art ?? 300;
  for (let i = 0; i < art; i++) rect(Math.floor(r() * W), Math.floor(r() * H), 40 + Math.floor(r() * 400), 40 + Math.floor(r() * 300), 60 + r() * 150, 3 + Math.floor(r() * 12), 10 + r() * 40);
  for (let i = 0; i < art; i++) {
    const cx = r() * W, cy = r() * H, rad = 20 + r() * 120, v = 30 + r() * 120;
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(H, cy + rad); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(W, cx + rad); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) img[y * W + x] = v + 20 * Math.sin(x * 0.3) * Math.cos(y * 0.27);
  }
  for (let i = 0; i < art * 2; i++) {
    let x = r() * W, y = r() * H;
    const a = r() * Math.PI * 2, len = 50 + r() * 600, w = 1 + r() * 5, v = r() * 255;
    for (let t = 0; t < len; t++) {
      x += Math.cos(a);
      y += Math.sin(a);
      for (let dy = -w; dy <= w; dy++)
        for (let dx = -w; dx <= w; dx++) {
          const px = Math.round(x + dx), py = Math.round(y + dy);
          if (px >= 0 && py >= 0 && px < W && py < H) img[py * W + px] = v;
        }
    }
  }
  const { type, cell, ox, oy, line, contrast } = o;
  const cellY = o.cellY ?? cell;
  if (type) {
    const half = line / 2 + 0.5, s3 = Math.sqrt(3);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const px = x + 0.5, py = y + 0.5;
        let d;
        if (type === "square") {
          const dx = (((px - ox) % cell) + cell) % cell, dy = (((py - oy) % cellY) + cellY) % cellY;
          d = Math.min(dx, cell - dx, dy, cellY - dy);
        } else {
          let qx = px - ox, qy = py - oy;
          if (type === "hex-flat") [qx, qy] = [qy, qx];
          const b = qy / ((s3 / 2) * cell), a = (qx - (b * cell) / 2) / cell;
          let best = Infinity;
          for (const ia of [Math.floor(a), Math.floor(a) + 1])
            for (const ib of [Math.floor(b), Math.floor(b) + 1]) {
              const ux = qx - (ia * cell + (ib * cell) / 2), uy = qy - ib * (s3 / 2) * cell;
              const m = Math.max(Math.abs(ux), Math.abs(ux / 2 + (uy * s3) / 2), Math.abs(-ux / 2 + (uy * s3) / 2));
              const dd = cell / 2 - m;
              if (dd >= -1e-9 && dd < best) best = dd;
            }
          d = best;
        }
        const cov = Math.max(0, Math.min(1, half - d));
        if (cov > 0) img[y * W + x] = img[y * W + x] * (1 - cov) + (img[y * W + x] > 128 ? img[y * W + x] - contrast : img[y * W + x] + contrast) * cov;
      }
  }
  return { img, r };
}

/** A grey map; `angle` turns the whole painted map about its centre. */
function genMap(W, H, o) {
  const n = o.noise ?? 10;
  const out = new Uint8Array(W * H);
  if (!o.angle) {
    const { img, r } = paint(W, H, o);
    for (let i = 0; i < W * H; i++) out[i] = Math.max(0, Math.min(255, Math.round(img[i] + (r() - 0.5) * 2 * n)));
    return { map: out, truth: o.type ? { type: o.type, cellX: o.cell, cellY: o.cellY ?? o.cell, angle: 0, origin: [o.ox, o.oy] } : null };
  }
  const t = (o.angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const PW = Math.ceil(W * Math.abs(c) + H * Math.abs(s)) + 4, PH = Math.ceil(W * Math.abs(s) + H * Math.abs(c)) + 4;
  const { img, r } = paint(PW, PH, o);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const X = x + 0.5 - W / 2, Y = y + 0.5 - H / 2;
      const u = c * X + s * Y + PW / 2 - 0.5, v = -s * X + c * Y + PH / 2 - 0.5;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, p = iv * PW + iu;
      const val = (img[p] * (1 - fu) + img[p + 1] * fu) * (1 - fv) + (img[p + PW] * (1 - fu) + img[p + PW + 1] * fu) * fv;
      out[y * W + x] = Math.max(0, Math.min(255, Math.round(val + (r() - 0.5) * 2 * n)));
    }
  const X = o.ox - PW / 2, Y = o.oy - PH / 2;
  return { map: out, truth: { type: o.type, cellX: o.cell, cellY: o.cellY ?? o.cell, angle: o.angle, origin: [c * X - s * Y + W / 2, s * X + c * Y + H / 2] } };
}

/** The found grid's errors: cell (px), origin to the nearest lattice point (px), turn (°). */
function errOf(truth, r) {
  const t = (truth.angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const dx = r.origin[0] - truth.origin[0], dy = r.origin[1] - truth.origin[1];
  let a1, a2;
  if (truth.type === "square") {
    a1 = [truth.cellX * c, truth.cellX * s];
    a2 = [-truth.cellY * s, truth.cellY * c];
  } else {
    const w = truth.cellX, s3 = Math.sqrt(3);
    const [p, q] = truth.type === "hex-pointy" ? [[w, 0], [w / 2, (s3 / 2) * w]] : [[0, w], [(s3 / 2) * w, w / 2]];
    a1 = [c * p[0] - s * p[1], s * p[0] + c * p[1]];
    a2 = [c * q[0] - s * q[1], s * q[0] + c * q[1]];
  }
  const dd = a1[0] * a2[1] - a1[1] * a2[0];
  const i = Math.round((dx * a2[1] - a2[0] * dy) / dd), j = Math.round((a1[0] * dy - dx * a1[1]) / dd);
  let origin = Infinity;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) origin = Math.min(origin, Math.hypot(dx - (i + di) * a1[0] - (j + dj) * a2[0], dy - (i + di) * a1[1] - (j + dj) * a2[1]));
  return { cell: Math.max(Math.abs(r.cellX - truth.cellX), Math.abs(r.cellY - truth.cellY)), origin, angle: Math.abs(r.angle - truth.angle) };
}

const readerOf = (map, W) => (x, y, w, h) => {
  const d = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) d.set(map.subarray((y + r) * W + x, (y + r) * W + x + w), r * w);
  return { w, h, data: d, channels: 1 };
};

async function run(W, H, o, opts = {}) {
  const { map, truth } = genMap(W, H, o);
  const small = gd.reduceGrey(map, W, H);
  // Accuracy, not the budget (its own test below): a machine busy with
  // other work (the e2e suite in Docker) ran the 3 s out mid-refine.
  const { result, edges } = await gd.detectGrid({ small, fullW: W, fullH: H, read: readerOf(map, W) }, { budgetMs: 120000, ...opts });
  return { result, edges, truth };
}

function expectGrid({ result, truth }, { cell = 0.1, origin = 1, angle = 0.05, path } = {}) {
  assert.equal(result.type, truth.type, JSON.stringify(result));
  const e = errOf(truth, result);
  assert.ok(e.cell < cell, `cell off by ${e.cell}: ${result.cellX} × ${result.cellY}`);
  assert.ok(e.origin < origin, `origin off by ${e.origin}: ${result.origin}`);
  assert.ok(e.angle < angle, `turn off by ${e.angle}°: ${result.angle}`);
  if (path) assert.equal(result.path, path);
  assert.ok(result.support >= 0 && result.support <= 1);
}

// ---------- the detector ----------

describe("The grid found in the picture", () => {
  test("square 140, clean: found in the reduced picture, refined at full resolution", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 1 });
    expectGrid(r, { path: "whole" });
    assert.equal(r.result.angle, 0);
    assert.ok(!r.result.coarse);
    assert.ok(r.result.support > 0.4, `support ${r.result.support}`);
  });
  test("square 70.4, 1 px lines at contrast 14: only full-resolution windows see it", async () => {
    const r = await run(6000, 4000, { type: "square", cell: 70.4, ox: 12.3, oy: 5.7, line: 1, contrast: 14, seed: 9 });
    expectGrid(r, { path: "windows" });
  });
  test("a stretched square grid, 100 × 104: two cells (A11)", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 100, cellY: 104, ox: 20, oy: 40, line: 2, contrast: 50, seed: 11 });
    expectGrid(r);
    assert.ok(Math.abs(r.result.cellY - r.result.cellX - 4) < 0.1);
  });
  test("a map turned by 2°: the turn found and refined", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 12, angle: 2 });
    expectGrid(r);
  });
  test("stretched a third and turned 3° (80 × 60, the real-server round's map, F6): found, with its turn", async () => {
    const t0 = performance.now();
    const r = await run(2400, 1600, { type: "square", cell: 80, cellY: 60, ox: 21, oy: 33, line: 2, contrast: 60, seed: 21, angle: 3 });
    console.log(`80 × 60 at 3°: ${(performance.now() - t0).toFixed(0)} ms, ${r.result.ms?.turnAgain ?? 0} passes again`);
    expectGrid(r, { cell: 0.3, origin: 2, angle: 0.1 });
  });
  test("stretched a third, not turned (80 × 60)", async () => {
    const r = await run(2400, 1600, { type: "square", cell: 80, cellY: 60, ox: 5, oy: 9, line: 2, contrast: 60, seed: 22 });
    expectGrid(r, { cell: 0.3, origin: 1 });
  });
  test("a turn of −0.7°: seen at 0°, measured by the drift of the lines", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 13, angle: -0.7 });
    expectGrid(r);
  });
  test("with the turn search off, a turned map has angle 0", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 12, angle: 2 }, { rotation: false });
    assert.ok(r.result.type === "none" || r.result.angle === 0);
  });
  test("hex pointy 150", async () => {
    expectGrid(await run(3000, 2000, { type: "hex-pointy", cell: 150, ox: 40, oy: 60, line: 2, contrast: 50, seed: 7 }));
  });
  test("hex flat 120", async () => {
    expectGrid(await run(3000, 2000, { type: "hex-flat", cell: 120, ox: 25, oy: 33, line: 2, contrast: 45, seed: 8 }));
  });
  test("no grid: none, after the windows", async () => {
    const r = await run(3000, 2000, { type: null, art: 900, seed: 5 });
    assert.equal(r.result.type, "none");
    assert.ok(r.result.ms.windowCount > 0);
  });
  test("no grid, seeded with the size's cells: still none", async () => {
    const r = await run(3000, 2000, { type: null, art: 900, seed: 5 }, { hints: [100, 200, 50].map((c) => ({ cellX: c, from: "size" })) });
    assert.equal(r.result.type, "none");
  });
  test("a spent budget: what was found so far, unrefined, or none", async () => {
    let clock = 0;
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 1 }, { budgetMs: 10, now: () => (clock += 4) });
    assert.ok(r.result.type === "none" ? r.result.timedOut : r.result.coarse, JSON.stringify(r.result));
  });
  test("cancelled: none, said so", async () => {
    const r = await run(3000, 2000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 1 }, { signal: { aborted: true } });
    assert.equal(r.result.type, "none");
    assert.equal(r.result.cancelled, true);
  });
  test("a picture no larger than 2048 px is its own full resolution (no reader)", async () => {
    const W = 1800, H = 1200;
    const { map, truth } = genMap(W, H, { type: "square", cell: 64, ox: 10, oy: 20, line: 2, contrast: 50, seed: 15 });
    const { result } = await gd.detectGrid({ small: { w: W, h: H, data: map, channels: 1 }, fullW: W, fullH: H, read: null });
    expectGrid({ result, truth });
  });
});

describe("The live support", () => {
  test("an aligned grid is high, one half a cell off is low, in well under a frame at 2048 px", async () => {
    const r = await run(6000, 4000, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 1 }, { windows: false });
    const g = { ...r.truth };
    const on = gd.support(r.edges, g);
    const off = gd.support(r.edges, { ...g, origin: [g.origin[0] + 70, g.origin[1] + 70] });
    assert.ok(on.lines > 50 && on.hit / on.lines > 0.8 && on.share > 0.7, JSON.stringify(on));
    assert.ok(off.share < 0.3 && off.share < on.share / 3, JSON.stringify(off));
    assert.equal(r.edges.w, 2000);
    const times = [];
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      gd.support(r.edges, { ...g, origin: [g.origin[0] + i, g.origin[1]] });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    assert.ok(times[3] < 16, `support took ${times[3].toFixed(1)} ms`);
  });
  test("hex: the edges' own stretches, a centre-shifted grid low", async () => {
    const r = await run(3000, 2000, { type: "hex-pointy", cell: 150, ox: 40, oy: 60, line: 2, contrast: 50, seed: 7 }, { windows: false });
    const on = gd.support(r.edges, r.truth);
    const off = gd.support(r.edges, { ...r.truth, origin: [r.truth.origin[0] + 75 / 2, r.truth.origin[1] + 20] });
    assert.ok(on.share > 0.6, JSON.stringify(on));
    assert.ok(off.share < on.share / 2, JSON.stringify(off));
  });
});

// ---------- the guess's order ----------

describe("The file's name", () => {
  const cell = (name, w = 0, h = 0) => gg.readName(name, w, h).cell;
  test("NNpx, NNppi, NNdpi, any case", () => {
    assert.deepEqual(cell("Cripta 70px.png"), { cellX: 70, cellY: 70, text: "70px", how: "px" });
    assert.equal(cell("map_140PX.jpg").cellX, 140);
    assert.equal(cell("Ocean 150DPI.jpg").cellX, 150);
    assert.equal(cell("cave-100 ppi.webp").cellX, 100);
    assert.equal(cell("arena 1400px.png"), null, "four digits are not a cell");
    assert.equal(cell("v2.5px.png"), null);
    assert.equal(cell("100pxl.png"), null);
  });
  test("columns × rows, in brackets, parentheses, underscores, spaces, ×: only when W/C and H/R agree within 1 %", () => {
    assert.deepEqual(cell("River [10x15].png", 700, 1050), { cellX: 70, cellY: 70, text: "[10x15]", how: "cells" });
    assert.equal(cell("River (10x15).png", 700, 1050).text, "(10x15)");
    assert.equal(cell("River_10x15_night.png", 700, 1050).text, "10x15");
    assert.equal(cell("River 10 x 15 night.png", 700, 1050).cellX, 70);
    assert.equal(cell("River [10×15].png", 700, 1050).text, "[10×15]");
    assert.equal(cell("River [10X15]", 700, 1050).cellX, 70);
    assert.equal(cell("River [10x15].png", 700, 1000), null, "70 against 66.7");
    assert.ok(cell("River [10x15].png", 700, 1055), "within 1 %");
    assert.equal(cell("River [10x15].png"), null, "no size known");
  });
  test("a bare 22x30 counts only when the cells agree (else inches, or anything)", () => {
    assert.equal(cell("Taverna 22x30.png", 1540, 2100).cellX, 70);
    assert.equal(cell("Taverna 22x30.png", 2200, 2200), null);
    assert.equal(cell("Taverna22x30.png", 1540, 2100), null, "glued to a word: not read");
  });
  test("gridless, sem grade, no grid; gridded", () => {
    for (const n of ["Ruins gridless.png", "Mapa sem grade.jpg", "Mapa_Sem-Grade.png", "forest no_grid.webp", "forest-nogrid.png", "Cave No Grid.jpg"]) assert.ok(gg.readName(n, 0, 0).gridless, n);
    assert.equal(gg.readName("casino grid.png", 0, 0).gridless, null);
    assert.equal(gg.readName("Cave gridded.png", 0, 0).gridded, true);
    assert.equal(gg.readName("folder/sub\\Cave.png", 0, 0).gridded, false);
  });
});

describe("The picture's size: suggestions only (A9)", () => {
  test("6000 × 4000 fits several usual cells, ranked by the prior", () => {
    assert.deepEqual(gg.sizeSuggestions(6000, 4000), [100, 200, 50]);
    assert.deepEqual(gg.sizeSuggestions(1540, 2100), [70, 140]);
    assert.deepEqual(gg.sizeSuggestions(2048, 1536), [256]);
    assert.deepEqual(gg.sizeSuggestions(1541, 2100), [70, 140], "1 px off");
    assert.deepEqual(gg.sizeSuggestions(1543, 2100), []);
    assert.deepEqual(gg.sizeSuggestions(100, 100), [50], "at least two cells each way");
  });
  test("never the guess: no grid found, no name → no grid, the size's cells beside it", async () => {
    const g = await gg.guessGrid({ fileName: "map.png", width: 6000, height: 4000, detect: async () => ({ type: "none", ms: {} }) });
    assert.equal(g.grid, null);
    assert.deepEqual(g.reason, { kind: "none" });
    assert.deepEqual(g.suggestions, [100, 200, 50]);
  });
});

describe("The order of the guess", () => {
  const found = (cell, extra = {}) => ({ type: "square", cellX: cell, cellY: cell, angle: 0, origin: [3, 4], support: 0.94, lineSupport: 0.9, path: "whole", ms: {}, ...extra });
  test("1. UVTT: its grid, nothing analysed", async () => {
    let asked = false;
    const g = await gg.guessGrid({ fileName: "x 140px.png", width: 700, height: 700, uvtt: { cell: 256 }, detect: async () => ((asked = true), found(70)) });
    assert.equal(asked, false);
    assert.deepEqual(g.reason, { kind: "uvtt" });
    assert.equal(g.grid.cellX, 256);
  });
  test("2. a gridless name: nothing analysed, no grid", async () => {
    let asked = false;
    const g = await gg.guessGrid({ fileName: "Caverna sem grade.png", width: 1400, height: 1400, detect: async () => ((asked = true), found(70)) });
    assert.equal(asked, false);
    assert.equal(g.grid, null);
    assert.deepEqual(g.reason, { kind: "gridless", text: "sem grade" });
    assert.deepEqual(g.suggestions, [70, 100, 140, 200, 50]);
  });
  test("3. the analysis is seeded by the name and the size, and says when it confirms the name", async () => {
    let hints;
    const g = await gg.guessGrid({ fileName: "Cripta 70px.png", width: 1400, height: 1400, detect: async (h) => ((hints = h), found(70.02)) });
    assert.deepEqual(hints, [{ cellX: 70, cellY: 70, from: "name" }, { cellX: 100, from: "size" }, { cellX: 140, from: "size" }]);
    assert.deepEqual(g.reason, { kind: "image", support: 0.94, confirms: "name", text: "70px" });
    assert.deepEqual(g.grid, { type: "square", cellX: 70.02, cellY: 70.02, angle: 0, origin: [3, 4] });
  });
  test("the image's grid wins over a name it does not agree with, said so", async () => {
    const g = await gg.guessGrid({ fileName: "Cripta 70px.png", width: 1400, height: 1400, detect: async () => found(100) });
    assert.deepEqual(g.reason, { kind: "image", support: 0.94, differs: "name", text: "70px" });
  });
  test("a size's cell the image confirmed on its lines", async () => {
    const g = await gg.guessGrid({ fileName: "map.png", width: 1400, height: 1400, detect: async () => found(100, { path: "hint" }) });
    assert.deepEqual(g.reason, { kind: "image", support: 0.94, confirms: "size" });
  });
  test("nothing found: the name's cell, not checked on the picture", async () => {
    const g = await gg.guessGrid({ fileName: "River [10x15].png", width: 700, height: 1050, detect: async () => ({ type: "none", ms: {} }) });
    assert.deepEqual(g.reason, { kind: "name", text: "[10x15]", checked: false });
    assert.equal(g.grid.cellX, 70);
  });
  test("no worker, a picture not decoded, a timed-out search, a cancel", async () => {
    assert.deepEqual((await gg.guessGrid({ fileName: "a.png", width: 10, height: 10 })).reason, { kind: "noWorker" });
    assert.deepEqual((await gg.guessGrid({ fileName: "a.png", width: 10, height: 10, detect: async () => { throw new Error("x"); } })).reason, { kind: "unreadable" });
    assert.deepEqual((await gg.guessGrid({ fileName: "a.png", width: 10, height: 10, detect: async () => ({ type: "none", ms: {}, timedOut: true }) })).reason, { kind: "none", timedOut: true });
    assert.deepEqual((await gg.guessGrid({ fileName: "a 70px.png", width: 10, height: 10, detect: async () => ({ type: "none", ms: {}, cancelled: true }) })).reason, { kind: "cancelled" });
  });
});

// ---------- the worker, with a stand-in canvas ----------

describe("The worker", () => {
  test("decodes, reduces, guesses, keeps the edges for the support, forgets the oldest", async () => {
    const W = 3000, H = 2000;
    const { map, truth } = genMap(W, H, { type: "square", cell: 140, ox: 37, oy: 91, line: 2, contrast: 60, seed: 1 });
    // a bitmap is { width, height, grey }; a blob carries one
    const bitmap = (width, height, grey) => ({ width, height, grey, close() {} });
    const resize = (b, w, h) => {
      const out = new Uint8Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const x0 = Math.floor((x * b.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * b.width) / w));
          const y0 = Math.floor((y * b.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * b.height) / h));
          let s = 0;
          for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) s += b.grey[yy * b.width + xx];
          out[y * w + x] = Math.round(s / ((x1 - x0) * (y1 - y0)));
        }
      return bitmap(w, h, out);
    };
    class OffscreenCanvas {
      constructor(w, h) { this.width = w; this.height = h; this.px = new Uint8ClampedArray(w * h * 4); }
      getContext() {
        const c = this;
        return {
          clearRect() { c.px.fill(0); },
          drawImage(b, sx, sy, sw, sh) {
            if (sw === undefined) [sx, sy, sw, sh] = [0, 0, b.width, b.height];
            for (let y = 0; y < sh; y++)
              for (let x = 0; x < sw; x++) {
                const v = b.grey[(sy + y) * b.width + sx + x], i = (y * c.width + x) * 4;
                c.px[i] = c.px[i + 1] = c.px[i + 2] = v;
                c.px[i + 3] = 255;
              }
          },
          getImageData(x, y, w, h) { return { data: c.px.slice(0, w * h * 4) }; },
        };
      }
    }
    const said = [];
    let wake = () => {};
    const self = { postMessage: (m) => { said.push(m); wake(); }, onmessage: null };
    const context = {
      // no MessageChannel: its port would keep the test's process alive (the worker falls back to a timer)
      self, OffscreenCanvas, setTimeout, performance, console,
      createImageBitmap: async (src, o) => {
        if (src.broken) throw new Error("not a picture");
        const b = src.bitmap ?? src;
        return o?.resizeWidth ? resize(b, o.resizeWidth, o.resizeHeight) : b;
      },
    };
    // (code in a vm context runs several times slower: its globals are looked up through the context)
    vm.runInNewContext(readFileSync("test/.bundles/gridDetect/worker.js", "utf8"), context);
    const ask = (m, count = 1) =>
      new Promise((resolve) => {
        const before = said.length;
        wake = () => said.length >= before + count && resolve(said.slice(before));
        self.onmessage({ data: m });
      });
    const [d] = await ask({ op: "detect", id: 1, blob: { bitmap: bitmap(W, H, map) }, fileName: "Cripta 140px.png", budgetMs: 120000 });
    assert.equal(d.id, 1);
    assert.equal(d.width, W);
    assert.equal(d.guess.reason.kind, "image");
    assert.equal(d.guess.reason.confirms, "name");
    const e = errOf(truth, d.guess.grid);
    assert.ok(e.cell < 0.1 && e.origin < 1, JSON.stringify(e));
    assert.ok(d.guess.found.ms.read > 0, "full resolution read through the canvas: " + JSON.stringify(d.guess.found.ms));
    assert.equal(typeof d.handle, "number");
    const [s] = await ask({ op: "support", id: 2, handle: d.handle, grid: truth });
    assert.ok(s.support.share > 0.5, JSON.stringify(s));
    const [bad] = await ask({ op: "detect", id: 3, blob: { broken: true }, fileName: "x.png" });
    assert.equal(bad.guess.reason.kind, "unreadable");
    const [gl] = await ask({ op: "detect", id: 4, blob: { bitmap: bitmap(W, H, map) }, fileName: "x gridless.png" });
    assert.equal(gl.guess.reason.kind, "gridless");
    assert.equal(gl.handle, null);
    // two more pictures: the first's edges are let go
    const small = resize(bitmap(W, H, map), 300, 200);
    await ask({ op: "detect", id: 5, blob: { bitmap: small }, fileName: "a.png" });
    const two = await ask({ op: "detect", id: 6, blob: { bitmap: small }, fileName: "b.png" }, 2);
    assert.ok(two.some((m) => m.evicted === d.handle), JSON.stringify(two));
    const [gone] = await ask({ op: "support", id: 7, handle: d.handle, grid: truth });
    assert.equal(gone.support, null);
  });
});
