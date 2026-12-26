// The grid's ink (ADR 0121 item 2): one thin line, no halo; `auto` white
// over a dark map and near-black over a light one; the scene's opacity is
// the line's, linear, nothing at 0 (the maintainer, 2026-11-19: "zero é
// zero"; item 16's 3:1 floor is `autoInk`, offered, never imposed); the
// width in the device's pixels; a straight line put on a pixel's middle.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/gridInk.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/gridInk",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const ink = await import("./.bundles/gridInk/gridInk.mjs");

const grid = (over = {}) => ({ type: "square", size: 64, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1, ...over });
const blended = (lum, { rgb, alpha }) => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
  const back = gam(lum) * 255;
  const v = back + alpha * (rgb - back);
  return lin(v / 255);
};

describe("The automatic ink", () => {
  test("white over a dark map, near-black over a light one", () => {
    assert.equal(ink.autoInk(0.03).rgb, 255);
    assert.equal(ink.autoInk(0.85).rgb, 20);
  });
  test("at 3:1 against the map's mean, never far above it (a light touch)", () => {
    for (const lum of [0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.6, 0.9, 1]) {
      const a = ink.autoInk(lum);
      const c = ink.contrast(blended(lum, a), lum);
      assert.ok(c >= 2.99, `${lum}: ${c}`);
      assert.ok(c < 3.2, `${lum}: ${c} (only as strong as the floor asks)`);
    }
  });
  // "Zero é zero" (the maintainer, 2026-11-19): the slider is the line's
  // opacity, linear, with no floor under it; `auto` chooses the colour
  // only. At 0 no line is drawn at all (`drawn`).
  test("one colour, no halo; the scene's opacity is the line's, linear, with no floor", () => {
    assert.match(ink.gridInk(grid(), 0.03), /^rgba\(255,255,255,0\.\d+\)$/);
    for (const a of [0, 0.05, 0.1, 0.35, 0.5, 0.9, 1]) {
      assert.equal(ink.gridInk(grid({ opacity: a }), 0.03), `rgba(255,255,255,${a})`, `auto over a dark map at ${a}`);
      assert.equal(ink.gridInk(grid({ opacity: a }), 0.85), `rgba(20,20,20,${a})`, `auto over a light map at ${a}`);
      assert.equal(ink.gridInk(grid({ color: "light", opacity: a }), 0.5), `rgba(255,255,255,${a})`);
    }
    assert.equal(ink.gridInk(grid({ color: "#102030", opacity: 0.5 }), 0.03), "rgba(16,32,48,0.5)");
  });
  test("at opacity 0 no line is drawn", () => {
    assert.equal(ink.drawn(grid({ opacity: 0 })), false);
    assert.equal(ink.drawn(grid({ opacity: 0.05 })), true);
    assert.equal(ink.drawn(grid({ opacity: 0.35, shown: false })), false);
  });
  test("the mean luminance of pixels skips the transparent ones", () => {
    assert.equal(ink.meanLuminance([255, 255, 255, 255, 0, 0, 0, 0]), 1);
    assert.equal(ink.meanLuminance([0, 0, 0, 0]), null);
  });
});

describe("Crisp and thin", () => {
  test("the thinnest is one device pixel on screens of one and two pixels a point", () => {
    assert.equal(ink.lineWidth(1, 1), 1);
    assert.equal(ink.lineWidth(1, 2), 1);
    assert.equal(ink.lineWidth(2, 2), 2);
    assert.equal(ink.lineWidth(1, 3), 2);
    assert.equal(ink.lineWidth(0.5, 1), 1);
  });
  test("a line put on a pixel's middle (odd widths) or edge (even ones)", () => {
    assert.equal(ink.crisp(10.3, 1), 10.5);
    assert.equal(ink.crisp(10.7, 1), 10.5);
    assert.equal(ink.crisp(10.7, 2), 11);
  });
});
