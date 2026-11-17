// Manual fog (ADR 0121 item 8, step T11a): the game master's painted fog as
// the window writes it (one stroke more, a rectangle dropping the strokes it
// covers, the bound refused, cover all and reveal all), the squares a player
// is served decoded as the core packs them (`verso_core::board_fog`), and the
// words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/fog.ts", "src/board/fogStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/fog",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const fog = await import("./.bundles/fog/fog.mjs");
const words = await import("./.bundles/fog/fogStrings.mjs");

describe("the painted fog", () => {
  test("is read as written, and what it cannot read is none", () => {
    const p = fog.fogOf({ v: 1, base: "covered", ops: [["rect", "reveal", 1, 2, 3, 4]], keep: 1 });
    assert.equal(p.kind, "painted");
    assert.equal(p.base, "covered");
    assert.deepEqual(p.ops, [["rect", "reveal", 1, 2, 3, 4]]);
    assert.deepEqual(fog.fogData(p), { keep: 1, v: 1, base: "covered", ops: [["rect", "reveal", 1, 2, 3, 4]] });
    for (const odd of [null, "x", { v: 2 }, { v: 1, ops: [["circle", "cover", 1]] }, { v: 1, ops: [["poly", "cover", [1, 2, 3]]] }]) assert.equal(fog.fogOf(odd), null, JSON.stringify(odd));
  });
  test("a rectangle drops the strokes it wholly covers; the bound is refused", () => {
    let p = fog.withStroke(null, ["brush", "reveal", 10, [50, 50, 60, 60]]);
    p = fog.withStroke(p, ["poly", "cover", [300, 300, 400, 300, 350, 380]]);
    assert.equal(p.ops.length, 2);
    p = fog.withStroke(p, ["rect", "cover", 0, 0, 200, 200]);
    assert.deepEqual(p.ops.map((o) => o[0]), ["poly", "rect"]);
    assert.equal(p.base, "clear");
    const big = Array.from({ length: fog.MOST_NUMBERS }, (_, i) => i % 97);
    assert.equal(fog.withStroke(p, ["poly", "cover", big]), "full");
    const all = fog.wholly(p, "covered");
    assert.deepEqual([all.base, all.ops.length], ["covered", 0]);
    assert.deepEqual(fog.counts(fog.withStroke(all, ["rect", "reveal", 0, 0, 5, 5])), { covered: true, covers: 0, reveals: 1 });
  });
  test("a brush's points are thinned to a quarter of its radius", () => {
    const pts = Array.from({ length: 41 }, (_, i) => [i, 0]);
    assert.deepEqual(fog.thin(pts, 40), [0, 0, 10, 0, 20, 0, 30, 0, 40, 0]);
  });
});

describe("the squares a player is served", () => {
  test("are decoded as the core packs them, row after row, the first in the lowest bit", async () => {
    const cols = 10;
    const rows = 3;
    const on = new Set([0, 9, 10, 15, 29]);
    const packed = new Uint8Array(Math.ceil((cols * rows) / 8));
    for (const i of on) packed[i >> 3] |= 1 << (i & 7);
    const served = fog.fogOf({ v: 1, step: 8, cols, rows, bits: deflateSync(packed).toString("base64") });
    assert.equal(served.kind, "served");
    const sq = await fog.squaresOf(served);
    assert.deepEqual([...sq].flatMap((v, i) => (v ? [i] : [])), [...on]);
    assert.equal(await fog.squaresOf({ ...served, bits: "x" }), null);
  });
});

describe("the words", () => {
  test("are the same in both languages", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.match(pt.summary("Cripta", true, 1, 2), /começa coberta; 2 áreas reveladas, 1 área coberta/);
    assert.match(en.summary("Crypt", false, 0, 1), /starts revealed; 1 area revealed, 0 areas covered/);
  });
});
