// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What of a scene goes into an exported picture (exportFace.ts): a token's
// picture covers its circle, and a player is told when the map cannot be in it.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/exportFace.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/exportFace.mjs", logLevel: "error" });
const f = await import("./.bundles/exportFace.mjs");

test("a picture covers the circle from its middle, whichever way it is long", () => {
  assert.deepEqual(f.cover(300, 200), [50, 0, 200]);
  assert.deepEqual(f.cover(200, 300), [0, 50, 200]);
});

const el = (id, node) => ({ id, type: node.type === "group" ? "frame" : "embeddable", x: 0, y: 0, width: 10, height: 10, customData: { canvas: node } });
const scene = (extra) => el("s", { type: "group", verso: { scene: { map: "m", ...extra } } });
const map = el("m", { type: "file", file: "Mapa.png" });

test("a player's window holds the map only with no vision on, and a file served", () => {
  const all = () => true;
  assert.equal(f.mapInPieces([scene({}), map], all), false);
  assert.equal(f.mapInPieces([scene({ vision: {} }), map], all), true);
  assert.equal(f.mapInPieces([scene({}), map], () => false), true);
  assert.equal(f.mapInPieces([scene({})], all), true);
  assert.equal(f.mapInPieces([el("c", { type: "text", text: "x" })], all), false);
});
