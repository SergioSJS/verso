// The pictures of a drawing copied in Excalidraw, read from the clipboard's
// text, and the card that takes an image's place (board/drawingPictures.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/drawingPictures.ts"], bundle: true, format: "esm", platform: "node", outfile: "test/.bundles/drawingPictures.test-bundle.mjs", logLevel: "error" });
const { picturesOf, nodeInPlace, withCards } = await import("./.bundles/drawingPictures.test-bundle.mjs");

const clip = (files) => JSON.stringify({ type: "excalidraw/clipboard", elements: [], files });

test("each picture's bytes, named by its own type", () => {
  const got = picturesOf(clip({ a: { dataURL: "data:image/png;base64,AAAA" }, b: { dataURL: "data:image/jpeg;base64,BBBB" } }));
  assert.deepEqual([...got], [["a", { name: "image.png", base64: "AAAA" }], ["b", { name: "image.jpg", base64: "BBBB" }]]);
});

test("an SVG written as text comes as bytes too", () => {
  const got = picturesOf(clip({ s: { dataURL: `data:image/svg+xml;charset=utf-8,${encodeURIComponent("<svg>ã</svg>")}` } }));
  assert.equal(got.get("s").name, "image.svg");
  assert.equal(Buffer.from(got.get("s").base64, "base64").toString("utf8"), "<svg>ã</svg>");
});

test("no other text has any: a note's, a drawing without pictures, a broken one, an address outside", () => {
  assert.equal(picturesOf("um texto").size, 0);
  assert.equal(picturesOf(JSON.stringify({ type: "excalidraw/clipboard", elements: [] })).size, 0);
  assert.equal(picturesOf('{"type":"excalidraw/clipboard","files":').size, 0);
  assert.equal(picturesOf(clip({ a: { dataURL: "https://example.com/a.png" }, b: {}, c: null })).size, 0);
});

test("the card has the image's box and the part of the picture it showed", () => {
  const e = { id: "i1", type: "image", x: 10.4, y: -3.6, width: 200, height: 99.7, crop: { x: 100, y: 0, width: 200, height: 50, naturalWidth: 400, naturalHeight: 100 } };
  assert.deepEqual(nodeInPlace(e, "assets/image.png"), { id: "i1", type: "file", file: "assets/image.png", x: 10, y: -4, width: 200, height: 100, verso: { crop: { x: 0.25, y: 0, w: 0.5, h: 0.5 } } });
  assert.deepEqual(nodeInPlace({ ...e, crop: null }, "a.png"), { id: "i1", type: "file", file: "a.png", x: 10, y: -4, width: 200, height: 100 });
});

test("the drawing goes on with the cards in the pictures' places, and none that has no file", () => {
  const img = (id, fileId, more) => ({ id, type: "image", fileId, x: 0, y: 0, width: 10, height: 10, angle: 0.5, groupIds: ["g"], boundElements: [{ id: "seta", type: "arrow" }], ...more });
  const text = JSON.stringify({ type: "excalidraw/clipboard", elements: [{ id: "r", type: "rectangle", x: 0, y: 0, width: 5, height: 5 }, img("a", "f1"), img("b", "f2")], files: { f1: {}, f2: {} } });
  const got = JSON.parse(withCards(text, new Map([["f1", "assets/image.png"]])));
  assert.equal(got.type, "excalidraw/clipboard");
  assert.equal(got.files, undefined);
  assert.deepEqual(got.elements.map((e) => [e.id, e.type]), [["r", "rectangle"], ["a", "embeddable"]]);
  const card = got.elements[1];
  assert.deepEqual([card.angle, card.groupIds, card.boundElements], [0.5, ["g"], [{ id: "seta", type: "arrow" }]]);
  assert.equal(card.customData.canvas.file, "assets/image.png");
});
