// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where the tools' column stands to be one tab with the chosen mode's button
// (railTab.ts; the maintainer, 2026-11-22): level with the rail while it
// reaches past the button, moved down when the button lies lower, level
// with the rail's foot under its last button; on a phone the row on the
// bar, centred unless the button lies beyond it.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/railTab.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/railTab.test-bundle.mjs", logLevel: "error" });
const { tabPlace, JOIN } = await import("./.bundles/railTab.test-bundle.mjs");

const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
// A computer: the rail at the right, its buttons 32 px from 5 px in, 34 px apart.
const rail = box(958, 70, 42, 9 * 34 + 8);
const button = (i) => box(963, 75 + i * 34, 32, 32);
const board = box(0, 0, 1000, 800);

test("the column stays level with the rail while it reaches past the chosen button", () => {
  // The first button, a column of two tools and its head (96 px).
  // The first button: the tab at the rail's head.
  assert.deepEqual(tabPlace(false, rail, button(0), box(921, 70, 37, 96), board), { tab: "top", shift: 0, foot: false, end: "head" });
  assert.deepEqual(tabPlace(false, rail, button(1), box(921, 70, 37, 96), board), { tab: "top", shift: 0, foot: false, end: null });
});

test("the column moves down to reach past a lower button, by the joins' curve", () => {
  const p = tabPlace(false, rail, button(7), box(921, 70, 37, 96), board);
  assert.equal(p.tab, "mid");
  assert.equal(p.foot, false);
  assert.equal(p.end, null);
  // Its new bottom lies past the button's by the curve and a little more.
  assert.ok(70 + p.shift + 96 >= button(7).bottom + JOIN, JSON.stringify(p));
  assert.ok(70 + p.shift + 96 <= button(7).bottom + JOIN + 5, JSON.stringify(p));
});

test("under the last button the column stands level with the rail's foot, the tab at its end", () => {
  // Som, the last (the maintainer, 2026-11-22: the tab ended in a step below the rail).
  const p = tabPlace(false, rail, button(8), box(921, 70, 37, 96), board);
  assert.deepEqual(p, { tab: "mid", shift: rail.bottom - rail.top - 96, foot: true, end: "foot" });
  assert.equal(button(8).bottom + JOIN, rail.bottom);
  // On a rail that goes on below it (a foot's button), the column only reaches past it.
  const longer = { ...rail, bottom: rail.bottom + 40 };
  const q = tabPlace(false, longer, button(8), box(921, 70, 37, 96), board);
  assert.equal(q.foot, false);
  assert.equal(q.end, null);
  assert.ok(70 + q.shift + 96 >= button(8).bottom + JOIN, JSON.stringify(q));
  // A column as tall as the rail: level with both ends.
  assert.deepEqual(tabPlace(false, rail, button(8), box(921, 70, 37, rail.bottom - rail.top), board), { tab: "top", shift: 0, foot: true, end: "foot" });
  // Taller than the rail: level with its top, no end below.
  assert.deepEqual(tabPlace(false, rail, button(8), box(921, 70, 37, 400), board), { tab: "top", shift: 0, foot: false, end: null });
});

test("on a phone the row stands on the bar, centred while that reaches past the button", () => {
  const phone = box(0, 0, 390, 844);
  const bar = box(0, 799, 390, 45);
  const at = (i) => box(16 + i * 44, 800, 44, 44);
  // A row of seven tools (290 px) centred covers the middle buttons.
  assert.deepEqual(tabPlace(true, bar, at(3), box(50, 750, 290, 49), phone), { tab: "flat", left: 50, bottom: 45 });
  // The first button, beyond a short row's centre: the row moves left to it.
  const p = tabPlace(true, bar, at(0), box(140, 750, 110, 49), phone);
  assert.ok(p.left <= 16 - JOIN, JSON.stringify(p));
  assert.ok(p.left >= 0);
  // The last: moved right, still inside the screen.
  const q = tabPlace(true, bar, at(7), box(140, 750, 110, 49), phone);
  assert.ok(q.left + 110 >= at(7).right + JOIN, JSON.stringify(q));
  assert.ok(q.left + 110 <= 390);
});
