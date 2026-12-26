// The one way into a scene (the polish round of 2026-11-19): "deveria ser
// uma solução só, VTTs fazem isso juntos". A picture or a frame offers
// "Fazer uma cena"; a map an earlier version marked offers "Transformar em
// cena"; a scene's "Sem grade" keeps the scale; and a note is pinned on any
// scene's map, as on a map.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: 'export * from "./src/board/sceneEntry"; export * from "./src/board/scene"; export { pinMaps, pinMapAt, mapAt } from "./src/board/maps"; export { toElements } from "./src/board/model";',
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/sceneEntry.test-bundle.mjs",
  logLevel: "error",
});
const m = await import("./.bundles/sceneEntry.test-bundle.mjs");

const pic = { x: 0, y: 0, width: 600, height: 400 };
const plain = { picture: true, map: false, scene: false };

describe("what the selection offers", () => {
  test("a picture on its own: Fazer uma cena (a new scene round it)", () => {
    assert.equal(m.sceneEntry(pic, { type: "file" }, plain, []), "picture");
  });
  test("a map an earlier version marked, outside any scene: Transformar em cena", () => {
    assert.equal(m.sceneEntry(pic, { type: "file" }, { ...plain, map: true }, []), "convert");
  });
  test("a frame that is no scene yet: Fazer uma cena; a scene already: nothing", () => {
    assert.equal(m.sceneEntry(pic, { type: "group" }, { picture: false, map: false, scene: false }, []), "frame");
    assert.equal(m.sceneEntry(pic, { type: "group" }, { picture: false, map: false, scene: true }, []), null);
  });
  test("a picture inside a scene, or in a frame, is the scene's: nothing, map or not", () => {
    const scene = { x: -10, y: -10, width: 700, height: 500 };
    assert.equal(m.sceneEntry(pic, { type: "file" }, plain, [scene]), null);
    assert.equal(m.sceneEntry(pic, { type: "file" }, { ...plain, map: true }, [scene]), null);
    assert.equal(m.sceneEntry({ ...pic, frameId: "f" }, { type: "file" }, plain, []), null);
  });
  test("a note, a text card, a picture whose file is not here: nothing", () => {
    assert.equal(m.sceneEntry(pic, { type: "file" }, { ...plain, picture: false }, []), null);
    assert.equal(m.sceneEntry(pic, { type: "text" }, { ...plain, picture: false }, []), null);
  });
});

describe("Sem grade keeps the scale", () => {
  test("a grid neither drawn nor snapped to, with its cell's size and distance", () => {
    const g = m.gridless("pt-BR");
    assert.equal(g.shown, false);
    assert.equal(g.snap, false);
    assert.equal(g.size, 50);
    assert.equal(g.distance, 1.5);
    assert.equal(g.unit, "m");
    assert.equal(g.diagonals, "euclid", "with no cells, the ruler measures straight");
    assert.equal(m.isGridless(g), true);
  });
  test("from a grid: its scale kept, only its drawing and snap off", () => {
    const from = { ...m.defaultGrid("en", "hex-flat", 72), distance: 10, unit: "mi" };
    const g = m.gridless("en", from);
    assert.deepEqual({ ...g, shown: true, snap: true }, from);
    assert.equal(m.isGridless(from), false);
  });
  test("an older scene with no grid at all counts as Sem grade, and is read as it is (nothing rewritten)", () => {
    assert.equal(m.isGridless(null), true);
    const node = { type: "group", verso: { scene: { version: 1 } } };
    assert.equal(m.sceneOf(node).grid, null);
  });
  test("a hidden grid round-trips through the file", () => {
    const g = m.gridless("pt-BR");
    const node = m.withScene({ id: "s", type: "group" }, { grid: g, map: null, anchor: null, rest: {} });
    const back = m.sceneOf(node, "pt-BR");
    assert.equal(back.grid.shown, false);
    assert.equal(back.grid.snap, false);
    assert.equal(back.grid.size, 50);
  });
});

describe("a note is pinned on any scene's map", () => {
  const restored = (doc) => m.toElements(doc).map((e) => ({ isDeleted: false, ...e }));
  const scene = { id: "cena", type: "group", label: "Reino", x: 0, y: 0, width: 1000, height: 800, verso: { scene: { version: 1, map: "foto", grid: { type: "square", size: 50, shown: false, snap: false } } } };
  const foto = { id: "foto", type: "file", file: "Reino.png", x: 0, y: 0, width: 1000, height: 800 };
  const solta = { id: "solta", type: "file", file: "Outra.png", x: 2000, y: 0, width: 300, height: 200 };
  test("the picture a scene names is pinnable, a loose picture is not", () => {
    const els = restored({ nodes: [scene, foto, solta], edges: [] });
    assert.deepEqual(m.pinMaps(els).map((e) => e.id), ["foto"]);
    assert.equal(m.pinMapAt(els, 400, 300)?.id, "foto");
    assert.equal(m.pinMapAt(els, 2100, 100), undefined);
    assert.equal(m.mapAt(els, 400, 300), undefined, "it is no map marked: the panel of maps does not list it");
  });
  test("a map an earlier version marked stays pinnable", () => {
    const old = { ...foto, id: "velho", verso: { map: true, locked: true } };
    const els = restored({ nodes: [old], edges: [] });
    assert.deepEqual(m.pinMaps(els).map((e) => e.id), ["velho"]);
  });
});
