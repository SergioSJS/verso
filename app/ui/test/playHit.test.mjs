// Play's pointer (ADR 0121 P0-3) and the game master's tokens under his veil
// (P0-7), the parts with no DOM: a token is never smaller to the pointer than
// 28 px with a mouse and 44 px with a finger at any zoom, the nearest centre
// wins where padded tokens overlap, a press past them all is the map's; the
// plate hides on a token too small on screen; a point is under the painted
// fog when the last stroke holding it covers.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/playHit.ts", "src/board/fog.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/playHit",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const h = await import("./.bundles/playHit/playHit.mjs");
const fog = await import("./.bundles/playHit/fog.mjs");

const tok = (id, x, y, side = 50) => ({ id, x, y, width: side, height: side });

describe("A press in Play", () => {
  test("hits a token inside its circle at full size", () => {
    assert.equal(h.hitToken([tok("a", 0, 0)], 25, 25, 1, false), "a");
    assert.equal(h.hitToken([tok("a", 0, 0)], 49, 49, 1, false), null, "the box's corner is outside the circle");
  });
  test("keeps 28 px (mouse) and 44 px (touch) at a low zoom", () => {
    // 50 units at zoom 0.2 are 10 px on screen; 13 px from the centre.
    const x = 25 + 13 / 0.2;
    assert.equal(h.hitToken([tok("a", 0, 0)], x, 25, 0.2, false), "a", "mouse: 14 px of radius");
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 15 / 0.2, 25, 0.2, false), null);
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 21 / 0.2, 25, 0.2, true), "a", "touch: 22 px of radius");
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 23 / 0.2, 25, 0.2, true), null);
  });
  test("gives an overlap to the nearest centre, and a tie to the one above", () => {
    const ts = [tok("a", 0, 0), tok("b", 40, 0)];
    assert.equal(h.hitToken(ts, 30, 25, 1, false), "a");
    assert.equal(h.hitToken(ts, 62, 25, 1, false), "b");
    assert.equal(h.hitToken([tok("a", 0, 0), tok("b", 0, 0)], 25, 25, 1, false), "b");
  });
  test("is the map's past every token, and never with no zoom", () => {
    assert.equal(h.hitToken([tok("a", 0, 0)], 300, 300, 1, true), null);
    assert.equal(h.hitToken([tok("a", 0, 0)], 25, 25, 0, false), null);
  });
  test("shows a plate only on a token large enough on screen", () => {
    assert.equal(h.plateShown(70, 1), true);
    assert.equal(h.plateShown(70, 0.4), false);
  });
});

describe("Under the game master's painted fog", () => {
  const painted = (base, ops) => ({ kind: "painted", base, ops });
  test("a clear scene with a covering rectangle", () => {
    const p = painted("clear", [["rect", "cover", 0, 0, 100, 100]]);
    assert.equal(fog.coveredAt(p, 50, 50), true);
    assert.equal(fog.coveredAt(p, 150, 50), false);
  });
  test("a covered scene with a revealed room, the last stroke deciding", () => {
    const p = painted("covered", [["rect", "reveal", 0, 0, 100, 100], ["brush", "cover", 10, [50, 50, 60, 50]]]);
    assert.equal(fog.coveredAt(p, 20, 20), false, "revealed");
    assert.equal(fog.coveredAt(p, 55, 55), true, "brushed again");
    assert.equal(fog.coveredAt(p, 300, 300), true, "the base");
  });
  test("a polygon, even-odd, and a negative rectangle", () => {
    const p = painted("clear", [["poly", "cover", [0, 0, 100, 0, 100, 100, 0, 100]], ["rect", "reveal", 80, 80, -20, -20]]);
    assert.equal(fog.coveredAt(p, 10, 10), true);
    assert.equal(fog.coveredAt(p, 70, 70), false);
    assert.equal(fog.coveredAt(p, 110, 10), false);
  });
});
