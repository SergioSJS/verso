// Manual fog (ADR 0121 item 8, steps T11a and T11a′): the game master's
// painted fog as items of the board, as the window writes them (one stroke
// more, a rectangle dropping the items it covers, cover all and reveal all
// dropping every one before them, the bound refused, an item it cannot read
// covering its scene), the squares a player is served decoded as the core
// packs them (`verso_core::board_fog`), and the words in both languages.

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

/** An element holding a fog item, as the window writes it. */
const el = (id, of, n, op, deleted = false) => ({ id, type: "rectangle", isDeleted: deleted, locked: true, opacity: 0, customData: fog.itemData(of, n, op) });

describe("the painted fog's items", () => {
  test("are read as written, and what the window cannot read covers its scene", () => {
    const i = fog.itemOf(el("a", "s", 3, ["rect", "reveal", 1, 2, 3, 4]));
    assert.deepEqual(i, { id: "a", of: "s", n: 3, op: ["rect", "reveal", 1, 2, 3, 4], deleted: false });
    assert.deepEqual(fog.itemOf(el("b", "s", 1, ["all", "zap"])).op, ["all", "cover"]);
    assert.equal(fog.isFogItem({ customData: { verso: { fog: null } } }), true);
    assert.equal(fog.isFogItem({ customData: { verso: { secret: true } } }), false);
    for (const odd of [["circle", "cover", 1], ["poly", "cover", [1, 2, 3]], ["all"], "x"]) {
      const e = el("c", "s", 1, odd);
      assert.equal(fog.itemOf(e), null, JSON.stringify(odd));
      assert.equal(fog.unreadOf(e), "s");
    }
    assert.equal(fog.unreadOf({ id: "d", customData: { verso: { fog: { n: 1, op: ["all", "cover"] } } } }), "*");
    assert.equal(fog.unreadOf(el("e", "s", 1, ["all", "cover"])), null);
    assert.deepEqual(fog.paintedOf([], false, true), { kind: "painted", base: "covered", ops: [] });
  });
  test("paint in their order, from the last cover all or reveal all", () => {
    const items = [el("z", "s", 2, ["rect", "reveal", 0, 0, 5, 5]), el("y", "s", 1, ["all", "cover"]), el("x", "t", 9, ["all", "reveal"]), el("w", "s", 3, ["brush", "cover", 4, [1, 1]], true)].map(fog.itemOf);
    const mine = fog.sceneItems(items, "s");
    assert.deepEqual(mine.map((i) => i.id), ["y", "z"]);
    assert.deepEqual(fog.paintedOf(mine, false), { kind: "painted", base: "covered", ops: [["rect", "reveal", 0, 0, 5, 5]] });
    assert.equal(fog.paintedOf([], false), null);
    // A painted fog T11a kept in the scene's node starts it covered.
    assert.equal(fog.paintedOf([], true).base, "covered");
    assert.deepEqual(fog.counts(fog.paintedOf(mine, false)), { covered: true, covers: 0, reveals: 1 });
  });
  test("one stroke more is one item; a rectangle drops what it covers; all drops all; the bound is refused", () => {
    let items = [el("a", "s", 1, ["brush", "reveal", 10, [50, 50, 60, 60]]), el("b", "s", 2, ["poly", "cover", [300, 300, 400, 300, 350, 380]]), el("c", "s", 7, ["rect", "cover", 0, 0, 1, 1], true), el("d", "t", 40, ["all", "cover"])].map(fog.itemOf);
    const r = fog.stroke(items, "s", ["rect", "cover", 0, 0, 200.04, 200]);
    assert.deepEqual(r, { n: 8, op: ["rect", "cover", 0, 0, 200, 200], drop: ["a"] });
    const all = fog.stroke(items, "s", ["all", "reveal"]);
    assert.deepEqual(all, { n: 8, op: ["all", "reveal"], drop: ["a", "b"] });
    assert.deepEqual(fog.stroke([], "s", ["brush", "cover", 3, [1, 1]]).n, 1);
    const big = Array.from({ length: fog.MOST_NUMBERS }, (_, i) => i % 97);
    assert.equal(fog.stroke(items, "s", ["poly", "cover", big]), "full");
    items = [el("q", "s", 1, ["poly", "cover", big.slice(0, fog.MOST_NUMBERS - 2)])].map(fog.itemOf);
    assert.equal(fog.stroke(items, "s", ["rect", "cover", 9000, 9000, 1, 1]), "full");
    // "All" drops every stroke before it, so it is never refused.
    assert.notEqual(fog.stroke(items, "s", ["all", "cover"]), "full");
  });
  test("a brush's points are thinned to a quarter of its radius", () => {
    const pts = Array.from({ length: 41 }, (_, i) => [i, 0]);
    assert.deepEqual(fog.thin(pts, 40), [0, 0, 10, 0, 20, 0, 30, 0, 40, 0]);
  });
  test("a brush being dragged is thinned point by point, as the whole stroke would be on release", () => {
    // A wandering stroke of 500 moves (the maintainer's "está meio travado":
    // the preview thinned the whole stroke again on every move).
    const pts = Array.from({ length: 500 }, (_, i) => [Math.round(200 + 150 * Math.cos(i / 17) + (i % 7)), Math.round(200 + 90 * Math.sin(i / 11) - (i % 5))]);
    for (const r of [8, 40, 120]) {
      const kept = [pts[0][0], pts[0][1]];
      let last = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        last = fog.thinOn(kept, last, p, r);
        // The preview: what was kept, the pointer's own point at its end.
        const whole = fog.thin(pts.slice(0, i + 1), r);
        assert.deepEqual(last === p ? kept : [...kept, p[0], p[1]], whole, `radius ${r}, move ${i}`);
      }
    }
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
  test("a polygon's line names no key where the pointer is a finger", () => {
    for (const lang of ["pt-BR", "en"]) {
      const w = words.fogStrings(lang);
      for (const n of [0, 1, 3]) assert.doesNotMatch(w.hint("poly", true, true, n, ""), /Esc|Enter/, `${lang}, ${n} points`);
      assert.match(w.hint("poly", true, false, 3, ""), /Enter.*Esc/);
    }
  });

  test("are the same in both languages", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.match(pt.summary("Cripta", true, 1, 2), /começa coberta; 2 áreas reveladas, 1 área coberta/);
    assert.match(en.summary("Crypt", false, 0, 1), /starts revealed; 1 area revealed, 0 areas covered/);
    // The bar's plain count and its line.
    assert.equal(pt.count(false, 3, 0), "3 áreas cobertas");
    assert.equal(pt.count(false, 1, 2), "1 área coberta, 2 reveladas");
    assert.equal(en.count(true, 0, 1), "All covered, 1 area revealed");
    assert.match(pt.hint("rect", true, false, 0, ""), /cobrir um retângulo/);
    assert.match(en.hint("poly", false, true, 3, ""), /or close the polygon/);
  });
});

describe("a rectangle begun off the map (real-app 2026-11-21 M7)", () => {
  const scenes = [
    { id: "a", box: { x: 0, y: 0, width: 400, height: 300 } },
    { id: "b", box: { x: 1000, y: 0, width: 400, height: 300 } },
  ];
  test("is laid on the scene it covers most, cut to it", () => {
    const got = fog.rectOnScene(scenes, [-100, -50], [200, 100]);
    assert.equal(got.s.id, "a");
    assert.deepEqual(got.r, [0, 0, 200, 100]);
    const right = fog.rectOnScene(scenes, [300, 10], [1200, 200]);
    assert.equal(right.s.id, "b", "the larger share");
    assert.deepEqual(right.r, [0, 10, 200, 190]);
  });
  test("covering no scene, none", () => {
    assert.equal(fog.rectOnScene(scenes, [500, 0], [900, 300]), null);
  });
});
