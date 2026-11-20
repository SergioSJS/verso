// Dynamic lighting's record with no DOM (ADR 0121 item 11, step T13):
// lights.ts — the level read as the core reads it (absent daylight, a
// word it does not know dark), a light put at its place in the scene with
// a torch's radii in the grid's units, moved inside its scene, its radii
// and colour changed (dim never under bright), removed; the level set;
// a token's light and darkvision written without losing the token's other
// vision keys (vision.ts keeps them too).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/lights.ts", "src/board/vision.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/lights",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const lt = await import("./.bundles/lights/lights.mjs");
const vi = await import("./.bundles/lights/vision.mjs");

const GRID = { type: "square", size: 50, sizeY: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (id, x, rest = {}, grid = GRID) => ({ id, name: id, box: { x, y: 0, width: 500, height: 500 }, scene: { grid, map: null, anchor: null, rest } });
const after = (scenes, changed) => scenes.map((s) => (changed.has(s.id) ? { ...s, scene: changed.get(s.id) } : s));

describe("the level", () => {
  test("absent is daylight, an unknown word dark, daylight leaves the key out", () => {
    assert.equal(lt.levelOf(scene("a", 0).scene), "daylight");
    assert.equal(lt.levelOf(scene("a", 0, { light: "dim" }).scene), "dim");
    assert.equal(lt.levelOf(scene("a", 0, { light: "dusk" }).scene), "dark");
    const s = [scene("a", 0, { light: "dark" })];
    assert.equal(lt.setLevel(s, "a", "dark").size, 0, "unchanged: nothing written");
    const ch = lt.setLevel(s, "a", "daylight");
    assert.equal("light" in ch.get("a").rest, false);
  });
});

describe("a light", () => {
  test("put where clicked, in its scene, a torch of 20 and 40 ft; outside no scene, nothing", () => {
    const s = [scene("a", 0), scene("b", 1000)];
    const r = lt.addLight(s, [1125, 75], () => 0.5);
    assert.equal(r.id, "lt-80000000");
    const list = lt.boardLights(after(s, r.changed));
    assert.deepEqual(list.map((l) => [l.scene, l.rel, l.bright, l.dim, l.x]), [["b", [125, 75], 20, 40, 1125]]);
    assert.equal(lt.addLight(s, [700, 75]).id, null);
    assert.deepEqual(lt.torch(null), { bright: 200, dim: 400 });
  });
  test("moved inside its scene, its radii and colour changed, removed", () => {
    let s = [scene("a", 0, { lights: [{ id: "l1", x: 10, y: 10, bright: 20, dim: 40 }] })];
    s = after(s, lt.moveLight(s, "l1", [900, 200]));
    assert.deepEqual(lt.boardLights(s)[0].rel, [500, 200], "kept inside the scene's box");
    s = after(s, lt.setLight(s, "l1", { bright: 30, dim: 10, color: "#ff8800" }));
    const l = lt.boardLights(s)[0];
    assert.deepEqual([l.bright, l.dim, l.color], [30, 30, "#ff8800"], "dim never under bright");
    s = after(s, lt.removeLight(s, "l1"));
    assert.equal(lt.boardLights(s).length, 0);
    assert.equal("lights" in s[0].scene.rest, false, "the key goes with the last");
  });
  test("one the core cannot read is left out; the nearest is picked", () => {
    const s = [scene("a", 0, { lights: [{ id: "bad", x: 1, y: 1, dim: "far" }, { id: "l1", x: 100, y: 100, dim: 5 }, { id: "l2", x: 130, y: 100 }] })];
    const all = lt.boardLights(s);
    assert.deepEqual(all.map((l) => l.id), ["l1", "l2"]);
    assert.equal(lt.lightNear(all, [125, 100], 20)?.id, "l2");
    assert.equal(lt.lightNear(all, [300, 300], 20), null);
  });
  test("board units per grid unit as the core's scale_of", () => {
    assert.equal(lt.scaleOf(GRID), 10);
    assert.equal(lt.scaleOf(null), 1);
  });
});

describe("a token's light and darkvision", () => {
  const token = (rest = {}) => ({ size: 1, rest });
  test("a torch written, dim never under bright, none takes the key away", () => {
    const t = lt.withTokenLight(token(), { bright: 20, dim: 10 });
    assert.deepEqual(t.rest.light, { bright: 20, dim: 20 });
    assert.deepEqual(lt.tokenLightOf(t), { bright: 20, dim: 20 });
    assert.equal("light" in lt.withTokenLight(t, null).rest, false);
  });
  test("darkvision kept beside who and the range, and kept by a range changed", () => {
    let t = lt.withDarkvision(token({ vision: { range: 60, who: "players" } }), 30);
    assert.deepEqual(t.rest.vision, { range: 60, who: "players", darkvision: 30 });
    t = vi.withTokenVision(t, { range: 90, angle: 360, facing: 0 });
    assert.deepEqual(t.rest.vision, { who: "players", darkvision: 30, range: 90 });
    assert.equal(lt.darkvisionOf(t), 30);
    t = lt.withDarkvision(t, null);
    assert.deepEqual(t.rest.vision, { who: "players", range: 90 });
  });
});
