// A scene's waiting words kept inside the view (waitFit.ts; the real-server
// round of 2026-11-20, F12).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/waitFit.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/waitFit", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { waitDown, waitFit } = await import("./.bundles/waitFit/waitFit.mjs");

/** The words' right edge on the screen. */
const end = (bx, f) => bx + f.x + f.w;

test("a scene in the middle: its words from its corner, at most 384 wide", () => {
  assert.deepEqual(waitFit(200, 600, 1400), { x: 8, w: 384 });
});

test("a scene whose corner is near the view's right edge: the words move left, inside the view", () => {
  for (const [bx, vw] of [[1300, 1400], [1390, 1400], [300, 390], [380, 390]]) {
    const f = waitFit(bx, 600, vw);
    assert.ok(end(bx, f) <= vw - 8 + 1e-9, `${bx} in ${vw}: ends at ${end(bx, f)}`);
    assert.ok(bx + f.x >= 8, `${bx} in ${vw}: starts at ${bx + f.x}`);
    assert.ok(f.w >= Math.min(240, vw - 16), `${bx} in ${vw}: ${f.w} wide`);
  }
});

test("the rail's room on the right is kept free", () => {
  const f = waitFit(1300, 600, 1400, 60);
  assert.ok(end(1300, f) <= 1340);
});

test("a scene whose corner is left of the view: the words start at the view's edge", () => {
  const f = waitFit(-500, 1200, 1400);
  assert.equal(-500 + f.x, 8);
});

test("a scene wholly out of the view: left as it is", () => {
  assert.deepEqual(waitFit(1500, 600, 1400), { x: 8, w: 384 });
  assert.deepEqual(waitFit(-700, 600, 1400), { x: 8, w: 384 });
});

test("the words come down with the view, and under the board's menu button in the corner (2026-12-23)", () => {
  assert.equal(waitDown(300, 400, false), 8); // the edge in the view: just under it
  assert.equal(waitDown(-500, 400, false), 508); // above it: at the view's top
  assert.equal(waitDown(-500, 8, false), 563); // where the button stands: under it
  assert.equal(waitDown(20, 8, false), 43);
  assert.equal(waitDown(300, 8, false), 8); // the edge is under the button already
  assert.equal(waitDown(-500, 8, true), 508); // a phone's canvas has no button there
  assert.equal(waitDown(-500, 8, false, 17), 565); // a tablet's letters, and its button with them (2026-12-23)
  assert.equal(waitDown(-500, 8, false, 24), 582); // and larger still
});
