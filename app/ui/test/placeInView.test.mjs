// Where a floating box goes (screen/viewport.ts, placeInView): always inside
// what the screen shows, an anchor outside it included — a row of the tree
// focused and not scrolled into view, its menu asked from the keys, had its
// menu at 1326 px of an 844 px screen (2026-11-24).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = { addEventListener() {}, innerWidth: 390, innerHeight: 844, visualViewport: { offsetLeft: 0, offsetTop: 0, width: 390, height: 844 } };
globalThis.document = { body: null };
const { placeInView } = await import("../src/screen/viewport.ts");

test("below its line when it fits, above it when it does not", () => {
  assert.deepEqual(placeInView(33, 100, 200, 300), { left: 33, top: 100 });
  assert.deepEqual(placeInView(33, 800, 200, 300, 780), { left: 33, top: 474 });
});

test("neither below nor above: as far up as the screen allows", () => {
  assert.equal(placeInView(33, 400, 200, 600).top, 844 - 600 - 8);
  assert.equal(placeInView(33, 400, 200, 2000).top, 8);
});

test("an anchor outside the screen still gets a box inside it", () => {
  for (const y of [-900, -10, 843, 900, 1932, 5000]) {
    for (const h of [40, 300, 600, 828]) {
      const { top } = placeInView(33, y, 200, h);
      assert.ok(top >= 8 && top + h <= 844 - 8, `y ${y}, h ${h}: top ${top}`);
    }
  }
});
