// What Jogar draws and adds beside the tokens (ADR 0121 item 13, as
// requested by the maintainer 2026-11-18), the parts with no DOM: the note
// cards of the open scene (never a token, a pin, a map, a picture, a text
// card, a deleted card or one beside the scene), the card a point falls on
// (the topmost), a point of the screen as a point of the board, and where
// "＋ Token" puts a token — the view's middle held inside the scene, on the
// nearest cell no token stands on.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/playCards.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/playCards",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const c = await import("./.bundles/playCards/playCards.mjs");

const card = (id, node, x, y, w, h, extra = {}) => ({ id, type: "embeddable", x, y, width: w, height: h, isDeleted: false, ...extra, customData: { canvas: { id, x, y, width: w, height: h, ...node } } });
const SCENE = { box: { x: 0, y: 0, width: 700, height: 700 } };

describe("the note cards Jogar draws", () => {
  const els = [
    card("in", { type: "file", file: "Lore/Cripta.md" }, 100, 100, 250, 200),
    card("over", { type: "file", file: "Ana.md" }, 600, 600, 250, 200),
    card("far", { type: "file", file: "Longe.md" }, 900, 900, 250, 200),
    card("tok", { type: "file", file: "Goblin.md", verso: { token: { size: 1 } } }, 70, 70, 70, 70),
    card("pin", { type: "file", file: "Porta.md", verso: { pin: true } }, 200, 200, 30, 30),
    card("pic", { type: "file", file: "Mapa.png" }, 0, 0, 700, 700),
    card("map", { type: "file", file: "Mapa.md", verso: { map: true } }, 0, 0, 700, 700),
    card("txt", { type: "text", text: "olá" }, 300, 300, 250, 60),
    card("gone", { type: "file", file: "Apagada.md" }, 300, 300, 250, 60, { isDeleted: true }),
    { id: "rect", type: "rectangle", x: 10, y: 10, width: 50, height: 50, isDeleted: false },
  ];
  test("only cards of notes inside the scene or overlapping it, in the board's order", () => {
    assert.deepEqual(
      c.notesIn(els, SCENE).map((n) => [n.el.id, n.file]),
      [
        ["in", "Lore/Cripta.md"],
        ["over", "Ana.md"],
      ],
    );
  });
  test("a card touching the scene's edge only from outside is not drawn", () => {
    assert.deepEqual(c.notesIn([card("edge", { type: "file", file: "E.md" }, 700, 0, 100, 100)], SCENE), []);
  });
  test("the card a point falls on is the topmost; none beside them", () => {
    const boxes = [
      { id: "a", x: 0, y: 0, width: 200, height: 200 },
      { id: "b", x: 100, y: 100, width: 200, height: 200 },
    ];
    assert.equal(c.cardAt(boxes, 150, 150), "b");
    assert.equal(c.cardAt(boxes, 50, 50), "a");
    assert.equal(c.cardAt(boxes, 250, 250), "b");
    assert.equal(c.cardAt(boxes, 350, 50), null);
    assert.equal(c.cardAt([], 0, 0), null);
  });
});

describe("Jogar's camera and points", () => {
  test("the view's middle and a screen point, in the board's convention", () => {
    const cam = { scrollX: -100, scrollY: 50, zoom: 2 };
    assert.deepEqual(c.viewMiddle(cam, 800, 600), { x: 300, y: 100 });
    // (x + scrollX) * zoom + left = clientX
    assert.deepEqual(c.boardPoint(10 + (300 - 100) * 2, 20 + (100 + 50) * 2, 10, 20, cam), { x: 300, y: 100 });
  });
});

describe("where ＋ Token puts a token", () => {
  const box = { x: 0, y: 0, width: 700, height: 700 };
  const at = (x, y) => ({ x: x - 35, y: y - 35, width: 70, height: 70 });
  test("at the wanted middle when nothing stands there", () => {
    assert.deepEqual(c.spotFor({ x: 315, y: 245 }, 70, box, []), { x: 315, y: 245 });
  });
  test("held inside the scene when the view's middle lies beside it", () => {
    assert.deepEqual(c.spotFor({ x: -500, y: 2000 }, 70, box, []), { x: 35, y: 665 });
    assert.deepEqual(c.spotFor({ x: 900, y: -10 }, 70, box, []), { x: 665, y: 35 });
  });
  test("a scene smaller than the token: its middle", () => {
    assert.deepEqual(c.spotFor({ x: 900, y: 900 }, 70, { x: 0, y: 0, width: 50, height: 40 }, []), { x: 25, y: 20 });
  });
  test("the nearest free cell when a token stands there: the upper first, then the left, never beside the scene", () => {
    assert.deepEqual(c.spotFor({ x: 315, y: 245 }, 70, box, [at(315, 245)]), { x: 315, y: 175 });
    assert.deepEqual(c.spotFor({ x: 315, y: 245 }, 70, box, [at(315, 245), at(315, 175)]), { x: 245, y: 245 });
    // In the corner: the spots beside the scene are skipped.
    assert.deepEqual(c.spotFor({ x: 35, y: 35 }, 70, box, [at(35, 35)]), { x: 105, y: 35 });
  });
  test("everything near taken: the held middle", () => {
    const all = [];
    for (let x = 35; x < 700; x += 70) for (let y = 35; y < 700; y += 70) all.push(at(x, y));
    assert.deepEqual(c.spotFor({ x: 315, y: 315 }, 70, box, all), { x: 315, y: 315 });
  });
});

describe("the drawings and annotations Jogar draws inside a scene (T10b, T10c; item 13 P1-3)", () => {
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
    // Cards, the scene's frame, pictures: drawn in their own way, or not at all.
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
      c.drawingsIn(els, S, false).map((e) => e.id),
      ["rect", "ell", "dia", "txt", "pen", "arr", "kid", "box", "lab"],
    );
  });
  test("a hidden drawing (and its text) only for the game master's own view", () => {
    assert.deepEqual(
      c.drawingsIn(els, S, true).map((e) => e.id),
      ["rect", "ell", "dia", "txt", "pen", "arr", "kid", "box", "lab", "secret", "secretLab"],
    );
  });
  test("a turned shape counts by the circle it turns in", () => {
    // A tall bar beside the scene, turned a quarter: it lies across the edge.
    const turned = d("rot", "rectangle", 705, 300, 10, 100, { angle: Math.PI / 2 });
    assert.deepEqual(c.drawingsIn([turned], S, false).map((e) => e.id), ["rot"]);
    assert.deepEqual(c.drawingsIn([{ ...turned, angle: 0 }], S, false), []);
  });
  test("a stroke's box is its points', not its corner", () => {
    assert.deepEqual(c.drawnBox(d("p", "freedraw", 50, 50, 0, 0, { points: [[0, 0], [-40, 30], [10, -5]] })), { x: 10, y: 45, width: 50, height: 35 });
  });
});
