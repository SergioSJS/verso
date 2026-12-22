// The view moved the least that keeps a box in it (viewPan.ts): the token
// stepped by an arrow or walked, the fog's cell by the keys.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/viewPan.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/viewPan.mjs", logLevel: "error" });
const { panFor } = await import("./.bundles/viewPan.mjs");

const view = (over = {}) => ({ scrollX: 0, scrollY: 0, width: 400, height: 700, zoom: 1, ...over });
const box = (x, y, side = 50) => ({ x, y, width: side, height: side });

describe("the view kept on what moves", () => {
  test("what is in view with its room moves nothing", () => {
    assert.equal(panFor(view(), box(150, 300), 60), null);
    assert.equal(panFor(view(), box(60, 60), 60), null);
  });
  test("past an edge the view moves just as far as it takes", () => {
    // 400 wide: the box ends at 380, its room at 440.
    assert.deepEqual(panFor(view(), box(330, 300), 60), { scrollX: -40, scrollY: 0 });
    assert.deepEqual(panFor(view(), box(10, 300), 60), { scrollX: 50, scrollY: 0 });
    assert.deepEqual(panFor(view(), box(150, 640), 60), { scrollX: 0, scrollY: -50 });
  });
  test("the room is of the screen, the zoom counted", () => {
    // At half the size 400 px show 800 units, and 60 px are 120 of them.
    assert.equal(panFor(view({ zoom: 0.5 }), box(600, 300), 60), null);
    assert.deepEqual(panFor(view({ zoom: 0.5 }), box(700, 300), 60), { scrollX: -70, scrollY: 0 });
  });
  test("what covers the view's edges is not the view", () => {
    assert.deepEqual(panFor(view(), box(150, 500), 60, { right: 0, bottom: 100 }), { scrollX: 0, scrollY: -10 });
    assert.deepEqual(panFor(view(), box(250, 300), 60, { right: 52, bottom: 0 }), { scrollX: -12, scrollY: 0 });
  });
  test("a box with no space for its room stands in the middle, never thrown from side to side", () => {
    const small = view({ width: 100 });
    const to = panFor(small, box(0, 300), 60);
    assert.deepEqual(to, { scrollX: 25, scrollY: 0 });
    assert.equal(panFor({ ...small, ...to }, box(0, 300), 60), null);
    assert.deepEqual(panFor(small, box(0, 300, 200), 60), { scrollX: -50, scrollY: 0 });
  });
});
