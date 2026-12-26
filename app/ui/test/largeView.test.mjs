// The large view of a diagram or a picture (src/largeViewCore.ts): how it
// opens, and where it stays while it is zoomed and moved.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/largeViewCore.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/largeView.test-bundle.mjs", logLevel: "error" });
const { fitted, zoomedAt, MAX_LARGE, MIN_LARGE } = await import("./.bundles/largeView.test-bundle.mjs");

const room = { w: 1200, h: 800 };

describe("The large view", () => {
  test("a small diagram grows, whole and in the middle, up to twice its size", () => {
    const p = fitted({ w: 300, h: 200 }, room, true);
    assert.equal(p.zoom, 2);
    assert.deepEqual([p.x, p.y], [300, 200]);
  });
  test("a small picture keeps its pixels", () => {
    assert.equal(fitted({ w: 300, h: 200 }, room, false).zoom, 1);
  });
  test("a wide diagram that still reads whole is whole", () => {
    const p = fitted({ w: 1600, h: 600 }, room, true);
    assert.ok(Math.abs(p.zoom - 0.72) < 0.001);
    assert.ok(p.x >= 23.9 && p.y > 0);
  });
  test("one too wide to read whole opens at its own size, from its start", () => {
    const p = fitted({ w: 6000, h: 500 }, room, true);
    assert.equal(p.zoom, 1);
    assert.equal(p.x, 24);
  });
  test("a huge picture is whole", () => {
    assert.ok(fitted({ w: 6000, h: 500 }, room, false).zoom < 0.2);
  });
  test("the point under the pointer stays under it", () => {
    const size = { w: 6000, h: 5000 };
    const a = { zoom: 1, x: -1000, y: -900 };
    const b = zoomedAt(a, 2, 500, 300, size, room);
    assert.equal((500 - b.x) / b.zoom, (500 - a.x) / a.zoom);
    assert.equal((300 - b.y) / b.zoom, (300 - a.y) / a.zoom);
  });
  test("it is never moved out of sight, nor zoomed past its ends", () => {
    const size = { w: 3000, h: 2000 };
    assert.equal(zoomedAt({ zoom: 1, x: 9999, y: 9999 }, 1, 0, 0, size, room).x, 24);
    assert.equal(zoomedAt({ zoom: 1, x: -9999, y: 0 }, 1, 0, 0, size, room).x, 1200 - 3000 - 24);
    assert.equal(zoomedAt({ zoom: 1, x: 0, y: 0 }, 999, 0, 0, size, room).zoom, MAX_LARGE);
    assert.equal(zoomedAt({ zoom: 1, x: 0, y: 0 }, 0, 0, 0, size, room).zoom, MIN_LARGE);
    assert.equal(zoomedAt({ zoom: 1, x: 0, y: 0 }, NaN, 0, 0, size, room).zoom, 1);
  });
});
