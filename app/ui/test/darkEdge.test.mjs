// Every edge of a player's darkness drawn straight (the maintainer,
// 2026-11-22: "faz a luz bonita em linha reta e a porra da escuridão
// quadriculada"): what is covered (`sightEdge.ts` `straightRegion`, used
// by `visionDraw.ts` `layerImage`) and her light's pictures
// (`lightEdge.ts`), both from the squares she is served:
// - a diagonal edge is a line, not a staircase;
// - never lighter than what is served: a pixel of a square off is never
//   drawn lighter (the cover), never lit (the light);
// - away from the edge nothing changes;
// - the cost, printed.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/sightEdge.ts", "src/board/softMask.ts", "src/board/lightEdge.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/darkEdge",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const edge = await import("./.bundles/darkEdge/sightEdge.mjs");
const soft = await import("./.bundles/darkEdge/softMask.mjs");
const light = await import("./.bundles/darkEdge/lightEdge.mjs");

/** Squares on below a line of slope `m` through (0, c) (a wall's shadow). */
function below(cols, rows, m, c) {
  const on = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) on[r * cols + q] = r + 0.5 > m * (q + 0.5) + c ? 1 : 0;
  return on;
}

/** Per column of pixels, where the alpha crosses halfway from `hi` to `lo` going down;
 *  how far those points stray from their best line. */
function strayOf(get, W, H, lo, hi) {
  const mid = (lo + hi) / 2;
  const pts = [];
  // The middle of the picture: its ends turn to the scene's frame.
  for (let x = Math.round(W * 0.15); x < W * 0.85; x++) {
    for (let y = 1; y < H; y++) {
      const a = get(x, y - 1);
      const b = get(x, y);
      if ((a - mid) * (b - mid) <= 0 && a !== b) {
        pts.push([x, y - 1 + (a - mid) / (a - b)]);
        break;
      }
    }
  }
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const a = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return { n, far: Math.max(...pts.map(([x, y]) => Math.abs(y - (my + a * (x - mx))))) };
}

describe("the edge of what is covered", () => {
  const [cols, rows, k] = [60, 40, 4];
  // In view (on): below the line; covered above it.
  const on = below(cols, rows, 0.37, 8);
  const layer = new Uint8Array(cols * rows);
  for (let i = 0; i < layer.length; i++) layer[i] = on[i] ? 2 : 1;
  const plain = soft.softPixels(cols, rows, layer, k);
  const pic = soft.softPixels(cols, rows, layer, k);
  const t0 = performance.now();
  edge.straightRegion(pic, cols, rows, on, k, 255);
  const ms = performance.now() - t0;
  const W = cols * k;
  const H = rows * k;
  const at = (p, x, y) => p.data[((y + 1) * p.width + x + 1) * 4 + 3];

  test("a diagonal edge is a line, not a staircase", () => {
    const before = strayOf((x, y) => at(plain, x, y), W, H, 128, 255);
    const after = strayOf((x, y) => at(pic, x, y), W, H, 128, 255);
    console.log(`covered edge: staircase ${before.far.toFixed(2)} px off a line, straight ${after.far.toFixed(2)} px; ${ms.toFixed(2)} ms for ${cols} × ${rows}`);
    assert.ok(after.n > W / 2);
    assert.ok(after.far < 0.75, `straight within ¾ px (${after.far})`);
    assert.ok(before.far > 2 * after.far, `the staircase strays more (${before.far})`);
  });

  test("never lighter, and a covered square's pixels untouched", () => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        assert.ok(at(pic, x, y) >= at(plain, x, y), `pixel ${x},${y} drawn lighter`);
        if (!on[Math.floor(y / k) * cols + Math.floor(x / k)]) assert.equal(at(pic, x, y), at(plain, x, y));
      }
  });

  test("far from the edge, nothing changes", () => {
    let changed = 0;
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < cols; q++) {
        const d = Math.abs(r + 0.5 - (0.37 * (q + 0.5) + 8));
        if (d < 4) continue;
        for (let y = r * k; y < (r + 1) * k; y++) for (let x = q * k; x < (q + 1) * k; x++) if (at(pic, x, y) !== at(plain, x, y)) changed++;
      }
    assert.equal(changed, 0);
  });
});

describe("a player's light, from her lit squares", () => {
  const [cols, rows, k] = [60, 40, 4];
  const on = below(cols, rows, 0.37, 8);
  const t0 = performance.now();
  const cover = light.chordCover(on, cols, rows, k);
  const ms = performance.now() - t0;
  const PW = cols * k + 2;
  const at = (x, y) => cover[(y + 1) * PW + x + 1];

  test("its edge along a wall's shadow is a line", () => {
    const s = strayOf((x, y) => 255 - at(x, y), cols * k, rows * k, 0, 255);
    console.log(`light edge: ${s.far.toFixed(2)} px off a line; ${ms.toFixed(2)} ms`);
    assert.ok(s.far < 0.75, `straight within ¾ px (${s.far})`);
  });

  test("nothing is lit outside her lit squares, all of a lit square away from the edge is", () => {
    for (let y = 0; y < rows * k; y++)
      for (let x = 0; x < cols * k; x++) {
        const q = Math.floor(x / k);
        const r = Math.floor(y / k);
        if (!on[r * cols + q]) assert.equal(at(x, y), 0, `pixel ${x},${y} of a square not lit`);
        else if (Math.abs(r + 0.5 - (0.37 * (q + 0.5) + 8)) > 3) assert.equal(at(x, y), 255);
      }
  });

  test("a large scene's picture stays small", () => {
    assert.equal(light.edgePixels(100, 60), 4);
    assert.ok(light.edgePixels(500, 375) * light.edgePixels(500, 375) * 500 * 375 <= 1_500_000);
    assert.ok(light.edgePixels(4000, 4000) >= 1);
  });
});
