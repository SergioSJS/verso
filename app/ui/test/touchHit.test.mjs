// A finger on the Prepare board (ADR 0121 P0-3; the polish round of
// 2026-11-19: at a low zoom a token shrank with the map and a finger missed
// it): a token and a door button answer a finger within 22 px of their
// middle (44 px across) at any zoom, as in Play (playHit.ts); the nearest
// wins; a token always wins over a door beside it; a press on another card
// stays that card's; the grab point is inside the token, so the drag moves
// it as far as the finger goes.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/pressHit.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/touchHit",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const ph = await import("./.bundles/touchHit/pressHit.mjs");

const scene = { id: "s", type: "frame", x: 0, y: 0, width: 800, height: 600, isDeleted: false, customData: { canvas: { id: "s", type: "group", x: 0, y: 0, width: 800, height: 600, verso: { scene: { grid: { type: "square", size: 50 } } } } } };
const card = (id, x, y, w, h, extra = {}) => ({ id, type: "embeddable", x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, type: "file", file: `${id}.png`, x, y, width: w, height: h, ...extra } } });
const map = card("mapa", 0, 0, 800, 600, { verso: { map: true } });
const token = (id, x, y) => card(id, x, y, 50, 50, { file: `${id}.md`, verso: { token: { size: 1 } } });
const note = card("nota", 300, 100, 100, 100, { file: "nota.md" });

// At zoom 0.2 a 50-unit token is 10 px on the screen; 22 px are 110 units.
const Z = 0.2;

describe("A finger on the Prepare board", () => {
  test("hits a token 10 px across from 21 px away, not from 23", () => {
    const els = [scene, map, token("ana", 100, 100)];
    const hit = ph.touchHit(els, [], { x: 125 + 21 / Z, y: 125 }, Z);
    assert.equal(hit?.token?.id, "ana");
    assert.equal(hit.inside, false);
    assert.equal(ph.touchHit(els, [], { x: 125 + 23 / Z, y: 125 }, Z), null, "past 22 px: the map's");
  });
  test("grabs the token at a point inside it, nearest the finger", () => {
    const hit = ph.touchHit([scene, map, token("ana", 100, 100)], [], { x: 125 + 20 / Z, y: 130 }, Z);
    assert.ok(hit.grab.x > 100 && hit.grab.x < 150 && hit.grab.y > 100 && hit.grab.y < 150);
    assert.ok(hit.grab.x > 145, "on the side of the finger");
    assert.equal(hit.grab.y, 130);
  });
  test("a press inside the token is the token's, inside", () => {
    const hit = ph.touchHit([scene, map, token("ana", 100, 100)], [], { x: 110, y: 110 }, Z);
    assert.equal(hit.token.id, "ana");
    assert.equal(hit.inside, true);
  });
  test("the nearest of two tokens wins", () => {
    const els = [scene, map, token("ana", 100, 100), token("bia", 200, 100)];
    assert.equal(ph.touchHit(els, [], { x: 160, y: 125 }, Z).token.id, "ana");
    assert.equal(ph.touchHit(els, [], { x: 190, y: 125 }, Z).token.id, "bia");
  });
  test("a door answers 44 px across at any zoom, the nearest door winning", () => {
    const doors = [{ x: 400, y: 400 }, { x: 700, y: 400 }];
    assert.equal(ph.touchHit([scene, map], doors, { x: 400 + 21 / Z, y: 400 }, Z)?.door, 0);
    assert.equal(ph.touchHit([scene, map], doors, { x: 400 + 23 / Z, y: 400 }, Z), null);
    assert.equal(ph.touchHit([scene, map], doors, { x: 680, y: 400 }, 0.1)?.door, 1);
  });
  test("a token always wins over a door beside it", () => {
    // The door nearer the finger than the token's middle, both in reach.
    const doors = [{ x: 125 + 20 / Z, y: 125 }];
    const hit = ph.touchHit([scene, map, token("ana", 100, 100)], doors, { x: 125 + 15 / Z, y: 125 }, Z);
    assert.equal(hit?.token?.id, "ana");
  });
  test("a press on another card stays that card's", () => {
    // The note's edge, 15 px from the token's middle.
    const els = [scene, map, token("ana", 225, 125), note];
    assert.equal(ph.touchHit(els, [], { x: 250 + 15 / Z - 0.5, y: 150 }, Z), null);
  });
  test("never with no zoom", () => {
    assert.equal(ph.touchHit([scene, map, token("ana", 100, 100)], [{ x: 0, y: 0 }], { x: 110, y: 110 }, 0), null);
  });
});
