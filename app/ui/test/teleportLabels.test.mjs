// The game master's teleport labels laid out (ADR 0121 item 21, the polish
// round of 2026-11-19: in the Cripta two names over each other when its two
// stairs were near): each name right of its point, else left, else a row up
// or down, else under every other name; never two over each other, and a
// name kept off the other discs when there is room.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleportLabels.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportLabels",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const tl = await import("./.bundles/teleportLabels/teleportLabels.mjs");

const lab = (x, y, w = 80, h = 18, off = 16) => ({ x, y, w, h, off });
const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noneOver = (boxes) => {
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (over(boxes[i], boxes[j])) return [i, j];
  return null;
};

describe("The teleport labels' layout", () => {
  test("a lone name sits right of its point, its middle on the point's row", () => {
    const [p] = tl.placeLabels([lab(100, 100)]);
    assert.deepEqual({ x: p.x, y: p.y, w: p.w, h: p.h, shifted: p.shifted }, { x: 116, y: 91, w: 80, h: 18, shifted: false });
  });
  test("two points close together (the Cripta's stairs) never draw their names over each other", () => {
    const placed = tl.placeLabels([lab(100, 100), lab(110, 108)]);
    assert.equal(noneOver(placed), null);
    assert.equal(placed[0].shifted, false, "the upper one keeps its place");
  });
  test("a second name goes left of its point when that is free, on its own row", () => {
    // B, a little left of A and below it: its right is taken by A's name.
    const placed = tl.placeLabels([lab(200, 100), lab(190, 108)]);
    assert.equal(noneOver(placed), null);
    assert.equal(placed[1].x + placed[1].w <= 190 - 16, true, "left of B");
    assert.equal(placed[1].shifted, false);
  });
  test("many points in one spot are stacked, each a row apart, never over each other", () => {
    const many = Array.from({ length: 12 }, (_, i) => lab(200 + (i % 3), 200 + (i % 2)));
    const placed = tl.placeLabels(many);
    assert.equal(placed.length, 12);
    assert.equal(noneOver(placed), null);
  });
  test("a name keeps off another point's disc when there is room", () => {
    // A disc right of A where its name would go.
    const disc = { x: 130, y: 90, w: 22, h: 22 };
    const [p] = tl.placeLabels([lab(100, 100)], [disc]);
    assert.equal(over(p, disc), false);
  });
  test("is the same whatever order the points come in", () => {
    const a = [lab(100, 100), lab(110, 108), lab(105, 90)];
    const b = [a[2], a[0], a[1]];
    const pa = tl.placeLabels(a);
    const pb = tl.placeLabels(b);
    assert.deepEqual(pb, [pa[2], pa[0], pa[1]]);
  });
});
