// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How light a player's map is, from the pieces she is served (tileTone.ts):
// the covered parts say nothing, a few pieces are read once each, and the
// grid is drawn again only when the tone moved. The canvas is a stand-in
// that answers the picture's own pixels.

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/tileTone.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/tileTone.mjs", logLevel: "error" });
const t = await import("./.bundles/tileTone.mjs");

const flat = (r, g, b, a = 255) => Uint8ClampedArray.from({ length: 64 * 4 }, (_, i) => [r, g, b, a][i % 4]);
let reads = 0;
globalThis.document = {
  createElement: () => {
    let px = null;
    return { width: 0, height: 0, getContext: () => ({ drawImage: (img) => void ((px = img), reads++), getImageData: () => ({ data: px }) }) };
  },
};
beforeEach(() => (t.dropTones(), (reads = 0)));

test("a light map is light and a dark one dark, by what is not covered", () => {
  const half = flat(240, 235, 220);
  for (let i = 0; i < 128; i += 4) half.set([28, 30, 40, 255], i);
  assert.equal(t.hearTile("a", "u1", half), true);
  assert.ok(t.toneOf("a") > 0.7, `${t.toneOf("a")}`);
  t.hearTile("b", "u1", flat(20, 40, 80));
  assert.ok(t.toneOf("b") < 0.05);
  // All covered: nothing known yet.
  assert.equal(t.hearTile("c", "u1", flat(28, 30, 40)), false);
  assert.equal(t.hearTile("c", "u2", flat(0, 0, 0, 0)), false);
  assert.equal(t.toneOf("c"), null);
});

test("each piece is read once, twelve at most, and the same tone asks for no new drawing", () => {
  assert.equal(t.hearTile("a", "u0", flat(20, 40, 80)), true);
  assert.equal(t.hearTile("a", "u0", flat(20, 40, 80)), false);
  assert.equal(reads, 1);
  for (let i = 1; i < 40; i++) assert.equal(t.hearTile("a", `u${i}`, flat(20, 40, 80)), false);
  assert.equal(reads, 12);
  assert.notEqual(t.toneKey("b", "s", "h1"), t.toneKey("b", "s", "h2"));
});

// Played on an iPad (2026-12-23): a player in a scene with no picture saw no
// grid. "No map" was read as a dark one: white lines on the light page.
test("a scene with no map has the page's ground, whoever looks; one in pieces its own", () => {
  const key = (p) => `k${p}`;
  const none = { state: "none", picture: "" };
  assert.equal(t.groundLight(undefined, none, key, 0.9), 0.9);
  assert.equal(t.groundLight(undefined, undefined, key, 0.9), 0.9);
  assert.equal(t.groundLight(undefined, { state: "ready", drawn: true, picture: "d" }, key, 0.9), 0.9);
  // Pieces not read yet: dark, as most maps are; then what they are.
  const ready = { state: "ready", picture: "p" };
  assert.ok(t.groundLight(undefined, ready, key, 0.9) < 0.1);
  t.hearTile("kp", "u1", flat(240, 235, 220));
  assert.ok(t.groundLight(undefined, ready, key, 0.02) > 0.7);
  // Its own picture read here comes first.
  assert.equal(t.groundLight(0.4, ready, key, 0.9), 0.4);
  assert.ok(t.groundLight(null, none, key, 0.9) < 0.1);
});
