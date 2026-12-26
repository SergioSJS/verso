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

test("a picture or a frame drawn in the scene is baked, as the server withholds it (Fable 2026-11-21 server M7); never the scene's own frame", () => {
  const els = [
    { ...card("s", { type: "group", verso: { scene: { version: 1, drawn: true } } }, 0, 0), type: "frame", width: 600, height: 400 },
    shape("pic", 20, 20, { type: "image", fileId: "f1", status: "saved", scale: [1, 1] }),
    shape("room", 300, 100, { type: "frame", name: "Sala", frameId: null }),
    shape("web", 120, 220, { type: "embeddable", link: "https://example.org" }),
    shape("far-pic", 900, 900, { type: "image", fileId: "f2", frameId: null }),
    shape("hid-pic", 40, 40, { type: "image", fileId: "f3", customData: { verso: { secret: true } } }),
  ];
  assert.deepEqual(ids(els), ["pic", "room", "web"]);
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

const dm = d;
describe("the drawings of a scene (once Jogar's; the bake's since R7)", () => {
  const S = { id: "cena", box: { x: 0, y: 0, width: 700, height: 700 } };
  const d = (id, type, x, y, w, h, extra = {}) => ({ id, type, x, y, width: w, height: h, isDeleted: false, version: 1, ...extra });
  const els = [
    d("rect", "rectangle", 100, 100, 80, 60),
    d("ell", "ellipse", 200, 200, 40, 40),
    d("dia", "diamond", 300, 300, 40, 40),
    d("txt", "text", 120, 400, 90, 25, { text: "Armadilha" }),
    // A stroke whose x, y lie outside but whose points come in.
    d("pen", "freedraw", 760, 50, 100, 20, { points: [[0, 0], [-100, 20]] }),
    // A line whose points go out from inside: its box meets the scene.
    d("arr", "arrow", 650, 650, 200, 200, { points: [[0, 0], [200, 200]] }),
    // In the scene's frame though its box lies beyond (Excalidraw's child).
    d("kid", "line", 900, 900, 10, 10, { points: [[0, 0], [10, 10]], frameId: "cena" }),
    // Outside, wholly.
    d("far", "rectangle", 900, 100, 80, 60),
    d("farTxt", "text", 900, 300, 80, 20, { text: "longe" }),
    // A label bound to a shape inside goes with it; one bound to a shape outside does not.
    d("box", "rectangle", 400, 100, 120, 60, { boundElements: [{ id: "lab", type: "text" }] }),
    d("lab", "text", 420, 110, 80, 20, { containerId: "box", text: "Sala" }),
    d("labFar", "text", 690, 10, 80, 20, { containerId: "far", text: "fora" }),
    // An edge between cards and its label: never.
    d("edge", "arrow", 100, 600, 200, 0, { points: [[0, 0], [200, 0]], customData: { canvas: { id: "edge", fromNode: "a", toNode: "b" } } }),
    d("edgeLab", "text", 180, 590, 40, 20, { containerId: "edge", text: "vai" }),
    // Cards and the scene's frame: drawn in their own way. A picture drawn
    // in it is of the drawing: the server withholds it as it does a stroke
    // (Fable 2026-11-21 server M7).
    d("card", "embeddable", 100, 100, 200, 100, { customData: { canvas: { id: "card", type: "file", file: "N.md" } } }),
    d("cena", "frame", 0, 0, 700, 700),
    d("img", "image", 10, 10, 100, 100),
    // A fog stroke, a map's tracing, an invisible element, a deleted one.
    d("fog", "freedraw", 10, 10, 30, 30, { points: [[0, 0], [30, 30]], customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", 0, 0, 1, 1] } } } }),
    d("traced", "line", 10, 10, 30, 30, { points: [[0, 0], [30, 30]], customData: { verso: { traced: true } } }),
    d("ghost", "rectangle", 10, 10, 30, 30, { opacity: 0 }),
    d("gone", "rectangle", 10, 10, 30, 30, { isDeleted: true }),
    // The game master's hidden drawing.
    d("secret", "rectangle", 500, 500, 40, 40, { customData: { verso: { secret: true } } }),
    d("secretLab", "text", 505, 505, 30, 20, { containerId: "secret", text: "baú" }),
  ];
  test("what lies in the scene, in the board's order, with its bound text; nothing outside", () => {
    assert.deepEqual(
      dm.drawingsIn(els, S, false).map((e) => e.id),
      ["rect", "ell", "dia", "txt", "pen", "arr", "kid", "box", "lab", "img"],
    );
  });
  test("a hidden drawing (and its text) only for the game master's own view", () => {
    assert.deepEqual(
      dm.drawingsIn(els, S, true).map((e) => e.id),
      ["rect", "ell", "dia", "txt", "pen", "arr", "kid", "box", "lab", "img", "secret", "secretLab"],
    );
  });
  test("a turned shape counts by the circle it turns in", () => {
    // A tall bar beside the scene, turned a quarter: it lies across the edge.
    const turned = d("rot", "rectangle", 705, 300, 10, 100, { angle: Math.PI / 2 });
    assert.deepEqual(dm.drawingsIn([turned], S, false).map((e) => e.id), ["rot"]);
    assert.deepEqual(dm.drawingsIn([{ ...turned, angle: 0 }], S, false), []);
  });
  test("a stroke's box is its points', not its corner", () => {
    assert.deepEqual(dm.drawnBox(d("p", "freedraw", 50, 50, 0, 0, { points: [[0, 0], [-40, 30], [10, -5]] })), { x: 10, y: 45, width: 50, height: 35 });
  });
});
