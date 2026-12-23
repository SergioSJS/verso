// Solo play's pure parts (ADR 0121 item 10, "solo and local play",
// 2026-11-18): the party (marked, else no public name), the elements sent
// to the host (the scene's frame, tokens and fog; nothing else), and what
// the quick "Visão dos tokens" switch writes (12 cells in the grid's
// units, the party marked, a token's own vision kept).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/solo.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/solo",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const s = await import("./.bundles/solo/solo.mjs");

const card = (id, x, token, extra = {}) => ({ id, type: "embeddable", x, y: 10, width: 50, height: 50, customData: { canvas: { id, type: "file", file: `M/${id}.md`, verso: { token } } }, ...extra });
const frame = { id: "cena", type: "frame", x: 0, y: 0, width: 400, height: 200, customData: { canvas: { id: "cena", type: "group", verso: { scene: { version: 1 } } } } };
const fogItem = (of) => ({ id: `f-${of}`, type: "rectangle", x: 0, y: 0, width: 10, height: 10, customData: { verso: { fog: { of, n: 1, op: ["rect", "cover", 0, 0, 10, 10] } } } });
const BOX = { x: 0, y: 0, width: 400, height: 200 };
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5 };

describe("the party", () => {
  test("is the marked tokens, else those with no public name", () => {
    const els = [card("ana", 10, { size: 1 }), card("gob", 100, { size: 1, name: "Goblin" })];
    assert.deepEqual(s.partyOf(s.sceneTokens(els, BOX)), ["ana"]);
    const marked = [card("ana", 10, { size: 1 }), card("gob", 100, { size: 1, name: "Goblin", party: true })];
    assert.deepEqual(s.partyOf(s.sceneTokens(marked, BOX)), ["gob"]);
  });
  test("a mark is written and taken away, the token's other keys kept", () => {
    const t = { size: 1, rest: { vision: { range: 9 } } };
    assert.deepEqual(s.withParty(t, true).rest, { vision: { range: 9 }, party: true });
    assert.deepEqual(s.withParty(s.withParty(t, true), false).rest, { vision: { range: 9 } });
  });
});

describe("the elements sent to the host", () => {
  test("only the scene's frame, its tokens and its fog strokes; never another scene's, a deleted one or a card", () => {
    const els = [frame, card("ana", 10, { size: 1 }), card("far", 900, { size: 1 }), card("gone", 20, { size: 1 }, { isDeleted: true }), fogItem("cena"), fogItem("other"), { id: "mapa", type: "embeddable", x: 0, y: 0, width: 400, height: 200, customData: { canvas: { id: "mapa", type: "file", file: "m.png", verso: { map: true } } } }];
    assert.deepEqual(JSON.parse(s.soloElements(els, "cena", BOX)).map((e) => e.id), ["cena", "ana", "f-cena"]);
  });
});

describe("the quick switch", () => {
  test("gives the party a darkvision of 12 cells in the grid's units and marks it; a token's own vision and the others untouched", () => {
    const els = [card("ana", 10, { size: 1 }), card("bia", 60, { size: 1, vision: { range: 3 } }), card("gob", 100, { size: 1, name: "Goblin" })];
    const out = s.quickVision(s.sceneTokens(els, BOX), GRID);
    // Darkvision, not a range (2026-11-21): in light it sees its whole line of sight.
    assert.deepEqual(out.get("ana").rest, { party: true, vision: { darkvision: 18 } });
    assert.deepEqual(out.get("bia").rest, { vision: { range: 3 }, party: true });
    assert.equal(out.has("gob"), false);
    assert.equal(s.quickRange(null), null);
  });
  test("at a table it is the players' own tokens that see, named or not, and no creature", () => {
    const els = [card("ana", 10, { size: 1, name: "Ana" }), card("gob", 60, { size: 1 })];
    const out = s.quickVision(s.sceneTokens(els, BOX), GRID, new Set(["ana"]));
    assert.deepEqual([...out].map(([id, t]) => [id, t.rest]), [["ana", { vision: { darkvision: 18 } }]]);
    // No player's token there yet: as in a folder of this computer.
    assert.deepEqual([...s.quickVision(s.sceneTokens(els, BOX), GRID, new Set()).keys()], ["gob"]);
  });
});

// Gate B2 in solo Explorar (the core's `SceneFog::shows_point`): the party
// is drawn the teleport points a player is served — shown, on a square in
// sight or explored; never one on a covered square, a hidden one, another
// scene's, or one off the raster. A canary over every square.
describe("the teleport points solo Explorar draws", () => {
  const sq = { x: 100, y: 50, step: 8, cols: 10, rows: 5, covered: new Uint8Array(50) };
  // Covered: the right half.
  for (let r = 0; r < 5; r++) for (let c = 5; c < 10; c++) sq.covered[r * 10 + c] = 1;
  const pt = (id, x, y, shown = true, scene = "cena") => ({ id, x, y, scene, shown });
  test("shown and not covered only", () => {
    const pts = [pt("open", 104, 54), pt("fog", 150, 54), pt("hidden", 104, 60, false), pt("other", 104, 54, true, "torre"), pt("off", 99, 54), pt("past", 181, 54)];
    assert.deepEqual(s.explorePoints(pts, "cena", sq).map((p) => p.id), ["open"]);
  });
  test("a canary: no point on a covered square is ever drawn", () => {
    const all = [];
    for (let y = 50; y < 90; y += 1.5) for (let x = 100; x < 180; x += 1.5) all.push(pt(`${x},${y}`, x, y));
    for (const p of s.explorePoints(all, "cena", sq)) {
      const c = Math.floor((p.x - sq.x) / sq.step);
      const r = Math.floor((p.y - sq.y) / sq.step);
      assert.equal(sq.covered[r * sq.cols + c], 0, `${p.id} drawn on a covered square`);
    }
  });
});
