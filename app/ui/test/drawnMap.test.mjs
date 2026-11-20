// A drawn frame made a scene (the maintainer's decision of 2026-11-19;
// drawnMap.ts), the parts with no DOM: what of the frame's drawing is made
// into its tiles (never a card, a token, a fog item, an area, a player's
// annotation, a hidden shape nor what is bound to a hidden card), the
// drawing's signature (it changes with an element's version or the frame's
// box only), the picture's scale, and the mark that says a scene is drawn
// (only with no picture, never undone by a map named).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/drawnMap.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/drawnMap",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const d = await import("./.bundles/drawnMap/drawnMap.mjs");

const FRAME = { id: "s", box: { x: 0, y: 0, width: 600, height: 400 } };
const shape = (id, x, y, more = {}) => ({ id, type: "rectangle", x, y, width: 100, height: 80, isDeleted: false, version: 1, opacity: 100, frameId: "s", ...more });
const card = (id, node, x, y, more = {}) => ({ id, type: "embeddable", x, y, width: 80, height: 60, isDeleted: false, ...more, customData: { canvas: { id, x, y, width: 80, height: 60, ...node } } });
const ids = (els) => d.bakeable(els, FRAME).map((e) => e.id);

describe("what of the drawing is made into its tiles", () => {
  test("the strokes, shapes and text inside the frame, and nothing else", () => {
    const els = [
      shape("wall", 10, 10),
      shape("text", 200, 10, { type: "text", text: "Cripta", fontSize: 20 }),
      shape("far", 900, 10, { frameId: null }),
      shape("gone", 10, 10, { isDeleted: true }),
      card("note", { type: "text", text: "nota" }, 50, 50),
      card("hero", { type: "file", file: "Ana.md", verso: { token: { size: 1 } } }, 60, 60),
      shape("fog", 0, 0, { customData: { verso: { fog: { of: "s", n: 1, op: ["all", "cover"] } } } }),
      shape("area", 100, 100, { type: "ellipse", customData: { verso: { area: { of: "s", shape: "circle" } } } }),
      shape("hers", 100, 100, { customData: { verso: { by: "acc-ana" } } }),
    ];
    assert.deepEqual(ids(els), ["wall", "text"]);
  });

  test("never a hidden shape, its bound text, nor what is bound to or grouped with a hidden card", () => {
    const els = [
      shape("vault", 300, 50, { customData: { verso: { secret: true } } }),
      shape("label", 310, 60, { type: "text", text: "ouro", containerId: "vault" }),
      card("pin", { type: "text", text: "x", verso: { secret: true } }, 400, 200, { groupIds: ["g1"] }),
      shape("arrow", 100, 100, { type: "arrow", points: [[0, 0], [300, 100]], endBinding: { elementId: "pin" } }),
      shape("ring", 390, 190, { groupIds: ["g1"] }),
      shape("wall", 10, 10),
    ];
    assert.deepEqual(ids(els), ["wall"]);
  });
});

test("the signature changes with an element's version or the frame's box, not with what is not baked", () => {
  const els = [shape("wall", 10, 10)];
  const sig = d.drawnSig(els, FRAME);
  assert.equal(d.drawnSig([shape("wall", 10, 10)], FRAME), sig);
  assert.notEqual(d.drawnSig([shape("wall", 10, 10, { version: 2 })], FRAME), sig);
  assert.notEqual(d.drawnSig(els, { id: "s", box: { ...FRAME.box, width: 700 } }), sig);
  assert.equal(d.drawnSig([...els, shape("hers", 100, 100, { customData: { verso: { by: "acc-ana" } } })], FRAME), sig);
});

test("two pixels a board unit, fewer for a frame past 8,192 pixels", () => {
  assert.equal(d.scaleFor(FRAME.box), 2);
  assert.equal(d.scaleFor({ x: 0, y: 0, width: 8192, height: 100 }), 1);
  assert.ok(Math.round(16000 * d.scaleFor({ x: 0, y: 0, width: 16000, height: 9000 })) <= 8192);
});

test("a scene is marked drawn only with no picture, and a map named wins", () => {
  const bare = { grid: null, map: null, anchor: null, rest: {} };
  const drawn = d.withDrawn(bare, false);
  assert.equal(drawn.rest.drawn, true);
  assert.ok(d.isDrawnScene(drawn));
  assert.equal(d.withDrawn(bare, true), bare, "a picture in the frame: its map");
  assert.equal(d.withDrawn(drawn, false), drawn, "already marked: no rewrite");
  const named = { ...drawn, map: "m" };
  assert.equal(d.withDrawn(named, false), named);
  assert.ok(!d.isDrawnScene(named));
});
