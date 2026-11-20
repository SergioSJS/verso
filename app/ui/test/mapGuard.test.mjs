// A scene's map card kept in place (the maintainer's test of 2026-11-18,
// the map dragged 160 px off its grid and walls), the parts with no DOM:
// what a press lands on, topmost first (frames and locked elements passed
// through, a line by its points' box), whether that is a map inside a
// scene, and a selection of several left without its maps.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/pressHit.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/mapGuard",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const ph = await import("./.bundles/mapGuard/pressHit.mjs");

const scene = { id: "s", type: "frame", x: 0, y: 0, width: 800, height: 600, isDeleted: false, customData: { canvas: { id: "s", type: "group", x: 0, y: 0, width: 800, height: 600, verso: { scene: { grid: { type: "square", size: 50 } } } } } };
const plain = { ...scene, id: "f", x: 2000, customData: { canvas: { id: "f", type: "group", x: 2000, y: 0, width: 800, height: 600 } } };
const card = (id, x, y, w, h, extra = {}) => ({ id, type: "embeddable", x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, type: "file", file: `${id}.png`, x, y, width: w, height: h, ...extra } } });
const map = card("mapa", 0, 0, 800, 600, { verso: { map: true } });
const token = card("tok", 100, 100, 50, 50, { file: "Ana.md", verso: { token: { size: 1 } } });

describe("What a press lands on", () => {
  test("the topmost element by its box; frames and locked elements passed through", () => {
    const els = [scene, map, token];
    assert.equal(ph.topHit(els, { x: 120, y: 120 })?.id, "tok");
    assert.equal(ph.topHit(els, { x: 400, y: 400 })?.id, "mapa");
    assert.equal(ph.topHit([scene, { ...map, locked: true }], { x: 400, y: 400 }), undefined);
    assert.equal(ph.topHit([scene], { x: 400, y: 400 }), undefined);
    assert.equal(ph.topHit([scene, map, { ...token, isDeleted: true }], { x: 120, y: 120 })?.id, "mapa");
  });
  test("a line by the box of its points (its x, y are its first point's)", () => {
    const line = { id: "l", type: "line", x: 300, y: 300, width: 100, height: 100, points: [[0, 0], [-100, -100]], isDeleted: false };
    assert.equal(ph.topHit([scene, map, line], { x: 250, y: 250 })?.id, "l");
    assert.equal(ph.topHit([scene, map, line], { x: 350, y: 350 })?.id, "mapa");
  });
});

describe("A map inside a scene", () => {
  test("a map card whose centre lies inside a scene's frame", () => {
    assert.equal(ph.isMapInScene(map, [scene, map], "en"), true);
  });
  test("the card a scene names as its map, marked a map or not, wherever it lies", () => {
    const named = { ...scene, customData: { canvas: { ...scene.customData.canvas, verso: { scene: { grid: { type: "square", size: 50 }, map: "foto" } } } } };
    const foto = card("foto", 40, 20, 800, 600);
    assert.equal(ph.isMapInScene(foto, [named, foto], "en"), true);
    assert.equal(ph.isMapInScene({ ...foto, x: 3000 }, [named, foto], "en"), true);
    assert.equal(ph.isMapInScene(foto, [scene, foto], "en"), false);
  });
  test("not a map outside every scene, in a plain frame, nor a card that is no map", () => {
    const away = card("longe", 2100, 100, 400, 300, { verso: { map: true } });
    assert.equal(ph.isMapInScene(away, [scene, plain, away], "en"), false);
    assert.equal(ph.isMapInScene(token, [scene, token], "en"), false);
    assert.equal(ph.isMapInScene(card("foto", 10, 10, 100, 100), [scene], "en"), false);
    assert.equal(ph.isMapInScene(undefined, [scene], "en"), false);
  });
  // The maintainer's report of 2026-11-19: a scene that names no map draws
  // its largest picture as the map in Jogar (play.ts), and the arrows
  // nudged that picture from 0,0 to 1,1 while he moved a token.
  test("the picture a scene that names no map takes as its map: the largest inside it", () => {
    const foto = card("foto", 0, 0, 800, 600);
    const small = card("retrato", 100, 100, 200, 150);
    const els = [scene, foto, small, token];
    assert.equal(ph.isMapInScene(foto, els, "en"), true);
    assert.equal(ph.isMapInScene(small, els, "en"), false);
    assert.equal(ph.isMapInScene(token, els, "en"), false);
    assert.equal(ph.isMapInScene(card("nota", 0, 0, 800, 600, { file: "Nota.md" }), [scene, card("nota", 0, 0, 800, 600, { file: "Nota.md" })], "en"), false);
    // A scene naming its map: no other picture is taken for it.
    const named = { ...scene, customData: { canvas: { ...scene.customData.canvas, verso: { scene: { grid: { type: "square", size: 50 }, map: "retrato" } } } } };
    assert.equal(ph.isMapInScene(foto, [named, foto, small], "en"), false);
    assert.equal(ph.isMapInScene(small, [named, foto, small], "en"), true);
    // An arrow with a token and the map selected: the token alone is stepped.
    assert.deepEqual(ph.lessMaps(["foto", "tok"], els, "en"), ["tok"]);
    assert.deepEqual(ph.lessMaps(["foto"], els, "en"), []);
  });
  test("a selection of several drops its maps; one alone, or none among them, is left", () => {
    const els = [scene, map, token];
    assert.deepEqual(ph.withoutMaps(["mapa", "tok"], els, "en"), ["tok"]);
    assert.equal(ph.withoutMaps(["mapa"], els, "en"), null);
    assert.equal(ph.withoutMaps(["tok"], els, "en"), null);
    assert.equal(ph.withoutMaps(["tok", "x"], els, "en"), null);
  });
});

describe("The map lock (decided 2026-11-20, ADR 0124 fork 1)", () => {
  const unlocked = { ...scene, customData: { canvas: { ...scene.customData.canvas, verso: { scene: { grid: { type: "square", size: 50 }, mapLock: "off" } } } } };
  test("a scene that says nothing is locked: nobody moves its map", () => {
    assert.equal(ph.mapFree(map, [scene, map], "en", true), false);
    assert.equal(ph.mapFree(map, [scene, map], "en", false), false);
  });
  test("unlocked, who runs the scene moves its map; anyone else never", () => {
    assert.equal(ph.mapFree(map, [unlocked, map], "en", true), true);
    assert.equal(ph.mapFree(map, [unlocked, map], "en", false), false);
  });
  test("only a scene's map: a card that is none, or a token, is not freed by it", () => {
    assert.equal(ph.mapFree(token, [unlocked, token], "en", true), false);
    assert.equal(ph.mapFree(card("foto", 10, 10, 100, 100), [unlocked], "en", true), false);
  });
  test("its scene's lock, not another's", () => {
    const two = { ...plain, id: "t", customData: { canvas: { ...plain.customData.canvas, id: "t", verso: { scene: { grid: { type: "square", size: 50 }, mapLock: "off" } } } } };
    assert.equal(ph.mapFree(map, [scene, two, map], "en", true), false);
  });
});
