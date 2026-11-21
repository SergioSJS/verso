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
  entryPoints: ["src/board/lights.ts", "src/board/vision.ts", "src/board/lightSweep.ts", "src/board/lightGlow.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/lights",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const lt = await import("./.bundles/lights/lights.mjs");
const vi = await import("./.bundles/lights/vision.mjs");
const sw = await import("./.bundles/lights/lightSweep.mjs");
const gl = await import("./.bundles/lights/lightGlow.mjs");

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
    // A torch newly carried flickers (D of 2026-11-20).
    assert.deepEqual(t.rest.light, { flicker: true, bright: 20, dim: 20 });
    assert.equal(lt.carriedOf(t).flicker, true);
    const still = lt.withTokenFlicker(t, false);
    assert.deepEqual(still.rest.light, { bright: 20, dim: 20 });
    assert.equal(lt.withTokenLight(still, { bright: 30, dim: 40 }).rest.light.flicker, undefined, "its own choice kept");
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

describe("a new light flickers, and the switch is written as true or left out", () => {
  test("Tremula", () => {
    const s = [scene("a", 0)];
    const r = lt.addLight(s, [125, 75], () => 0.5);
    const l = lt.boardLights(after(s, r.changed))[0];
    assert.equal(l.flicker, true, "a new torch flickers");
    const off = after(after(s, r.changed), lt.setLight(after(s, r.changed), l.id, { flicker: false }));
    assert.equal(lt.boardLights(off)[0].flicker, false);
    assert.equal("flicker" in off[0].scene.rest.lights[0], false, "off: the key left out");
  });
});

describe("the game master's glow is clipped by the walls that stop light (lightSweep.ts)", () => {
  test("a wall between: the polygon stops at it; a gap lets the light through", () => {
    // A light at (100, 100) of radius 200; a wall across x = 150 from y 0 to 90 and 110 to 300.
    const segs = [
      [150, 0, 150, 90],
      [150, 110, 150, 300],
    ];
    const p = sw.lightPolygon(100, 100, 200, segs);
    assert.ok(p.length >= 64 * 2, "the arc's rays and the walls' ends");
    assert.ok(sw.inside(p, 120, 50), "on its side, in reach");
    assert.ok(!sw.inside(p, 200, 30), "behind the wall");
    assert.ok(sw.inside(p, 250, 100), "through the gap");
    assert.ok(!sw.inside(p, 100, 320), "past its reach");
    // A wall far away is not even read.
    assert.equal(sw.near(100, 100, 200, [[900, 900, 950, 950]]).length, 0);
  });
  test("a cone starts at the light and holds only its angle", () => {
    const p = sw.lightPolygon(0, 0, 100, [], 90, 0);
    assert.deepEqual(p.slice(0, 2), [0, 0]);
    assert.ok(sw.inside(p, 50, 5) && !sw.inside(p, -50, 0) && !sw.inside(p, 5, 60));
  });
});

describe("a player's glow is made from her squares alone (lightGlow.ts)", () => {
  test("strong in the core, fading to the lit edge, nothing where unlit", () => {
    // One row of 11 squares: lit 1..9, core 4..6.
    const cols = 11;
    const lit = Uint8Array.from({ length: cols }, (_, i) => (i >= 1 && i <= 9 ? 1 : 0));
    const core = Uint8Array.from({ length: cols }, (_, i) => (i >= 4 && i <= 6 ? 1 : 0));
    const a = gl.glowAlpha(lit, core, cols, 1);
    assert.equal(a[0], 0);
    assert.equal(a[5], 255);
    assert.ok(a[3] > a[2] && a[2] > a[1] && a[1] > 0, `falls off: ${a}`);
    // No core: rising from its edge.
    const b = gl.glowAlpha(lit, null, cols, 1);
    assert.ok(b[5] > b[1] && b[1] > 0);
  });
  test("the flicker wavers a few percent, and two lights apart", () => {
    const xs = Array.from({ length: 50 }, (_, i) => gl.wavered(i / 12, gl.phaseOf("lt-1")));
    assert.ok(Math.max(...xs) - Math.min(...xs) > 0.03, "it moves");
    assert.ok(xs.every((x) => x > 0.9 && x < 1.1), "a few percent");
    assert.notEqual(gl.phaseOf("lt-1"), gl.phaseOf("lt-2"));
  });
});
