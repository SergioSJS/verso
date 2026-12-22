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
  entryPoints: ["src/board/lights.ts", "src/board/vision.ts", "src/board/lightSweep.ts", "src/board/lightGlow.ts", "src/board/lightCache.ts", "src/board/lightLook.ts", "src/board/lightEdge.ts", "src/board/softMask.ts", "src/board/visionDraw.ts"],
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
const lc = await import("./.bundles/lights/lightCache.mjs");
const lk = await import("./.bundles/lights/lightLook.mjs");
const le = await import("./.bundles/lights/lightEdge.mjs");
const sm = await import("./.bundles/lights/softMask.mjs");
const vd = await import("./.bundles/lights/visionDraw.mjs");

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
  test("where the light's circle meets a wall the polygon has its corner, not cut off", () => {
    // A long wall 32 under a light of 256, its ends far past the circle.
    const p = sw.lightPolygon(0, 0, 256, [[-600, 32, 600, 32]]);
    const meets = Math.sqrt(256 * 256 - 32 * 32);
    for (const side of [-1, 1]) {
      assert.ok(sw.inside(p, side * (meets - 2), 31), "lit right up to the corner");
      assert.ok(!sw.inside(p, side * (meets - 2), 33), "not past the wall");
      assert.ok(!sw.inside(p, side * (meets + 2), 31), "not past the circle");
    }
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

describe("what the light's canvas keeps between paints (lightCache.ts, Fable 2026-11-21 board-ui I2, I3, M11)", () => {
  const view = { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 };
  const dark = (id, x, flicker) => ({ id, box: { x, y: 0, width: 500, height: 500 }, gloom: 2, gm: true, lights: [{ id: "l", x: x + 10, y: 10, r: 50, bright: 20, color: null, flicker, poly: [] }], glow: null, sight: null, own: [] });
  test("the flicker's clock runs only while a flickering dark scene meets the view", () => {
    assert.equal(lc.flickersInView([dark("a", 0, true)], view), true);
    assert.equal(lc.flickersInView([dark("a", 5000, true)], view), false, "scrolled away: no tick");
    assert.equal(lc.flickersInView([dark("a", 5000, true)], { ...view, scrollX: -4800 }), true, "scrolled to it");
    assert.equal(lc.flickersInView([dark("a", 0, false)], view), false);
    assert.equal(lc.flickersInView([{ ...dark("a", 0, true), gloom: 0 }], view), false, "daylight never flickers");
  });
  test("the scenes as lit are made once per change of their inputs, not per paint", () => {
    const memo = new lc.Memo();
    let made = 0;
    const scenes = [];
    const doors = new Map();
    const make = () => (made++, []);
    const els = [{ id: "t", version: 3, versionNonce: 11 }];
    for (let i = 0; i < 12; i++) memo.get([true, scenes, doors, undefined, lc.elementsStamp(els), 0], make);
    assert.equal(made, 1, "twelve ticks, one making");
    els[0] = { id: "t", version: 4, versionNonce: 99 };
    memo.get([true, scenes, doors, undefined, lc.elementsStamp(els), 0], make);
    assert.equal(made, 2, "a token moved: made again");
    memo.get([true, scenes, new Map(), undefined, lc.elementsStamp(els), 0], make);
    assert.equal(made, 3, "a door played: made again");
    memo.get([true, scenes, doors, undefined, lc.elementsStamp(els), 1], make);
    assert.equal(made, 4, "a picture decoded: made again");
  });
  test("the elements' stamp changes with any element added, removed or changed", () => {
    const a = [{ id: "a", version: 1, versionNonce: 5 }, { id: "b", version: 2, versionNonce: 6 }];
    assert.equal(lc.elementsStamp(a), lc.elementsStamp([...a]));
    assert.notEqual(lc.elementsStamp(a), lc.elementsStamp(a.slice(1)));
    assert.notEqual(lc.elementsStamp(a), lc.elementsStamp([a[0], { id: "b", version: 3, versionNonce: 7 }]));
  });
  test("a scene's walls are named by every wall, past four hundred too (M11)", () => {
    const g = new lc.WallGen();
    const segs = Array.from({ length: 500 }, (_, i) => [i, 0, i, 10]);
    const k = g.of("s", segs);
    assert.equal(g.of("s", segs.map((x) => [...x])), k, "the same walls: the same name");
    const moved = segs.map((x) => [...x]);
    moved[450] = [450, 0, 460, 20];
    assert.notEqual(g.of("s", moved), k, "a wall moved beyond the first fifty: a new name");
  });
  test("a glow being decoded is drawn as the last one shown, never as none (I3)", () => {
    const last = new lc.LastShown();
    assert.equal(last.take("s", "wait"), null, "nothing before: nothing");
    const one = { image: "first" };
    assert.equal(last.take("s", one), one);
    assert.equal(last.take("s", "wait"), one, "the next is decoded: the first stands");
    assert.equal(last.take("t", "wait"), null, "per scene");
    assert.equal(last.take("s", null), null);
    assert.equal(last.take("s", "wait"), null, "a scene with no glow left: none");
  });
});

describe("the darkness's tone per scene (decided 2026-11-21)", () => {
  test("absent, the defaults: the players' 0.42 and 0.86, the game master's 0.20 and 0.46", () => {
    const d = lk.darknessOf({});
    assert.equal(d, 0.86);
    assert.deepEqual([0, 1, 2].map((g) => lk.toneOf(g, false, d)), [0, 0.42, 0.86]);
    assert.deepEqual([0, 1, 2].map((g) => Math.round(lk.toneOf(g, true, d) * 100) / 100), [0, 0.2, 0.46]);
  });

  test("one control: Penumbra and the game master's tones follow it in proportion", () => {
    const d = lk.darknessOf({ darkness: 0.43 });
    assert.equal(lk.toneOf(2, false, d), 0.43);
    assert.ok(Math.abs(lk.toneOf(1, false, d) - 0.21) < 1e-9);
    assert.ok(Math.abs(lk.toneOf(2, true, d) - 0.23) < 1e-9);
    assert.ok(Math.abs(lk.toneOf(1, true, d) - 0.1) < 1e-9);
    assert.ok(lk.toneOf(2, false, 1) <= 1);
  });

  test("only a number from 0 to 1 is read, as the core serves it; the default leaves the key out", () => {
    for (const bad of [1.5, -0.1, "0.5", null, Number.NaN]) assert.equal(lk.darknessOf({ darkness: bad }), 0.86, String(bad));
    const sc = scene("a", 0, { light: "dark" }).scene;
    assert.equal(lk.withDarkness(sc, 0.6).rest.darkness, 0.6);
    assert.equal("darkness" in lk.withDarkness(lk.withDarkness(sc, 0.6), 0.86).rest, false);
    assert.equal(lk.withDarkness(sc, 0.01).rest.darkness, 0.2, "clamped to the lightest");
    assert.equal(lk.withDarkness(sc, 0.6).rest.light, "dark", "the rest of the record kept");
  });

  test("the key is one the core serves", async () => {
    const { readFileSync } = await import("node:fs");
    const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
    assert.match(rust, /pub const DARKNESS: &str = "darkness";/);
    const keys = /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
    assert.ok(keys && /DARKNESS/.test(keys[1]));
  });
});

describe("each light in its own colour (decided 2026-11-21)", () => {
  test("off by default, on written as true, off leaves the key out", () => {
    const sc = scene("a", 0, { light: "dark" }).scene;
    assert.equal(lk.huesOf(sc.rest), false);
    const on = lk.withHues(sc, true);
    assert.equal(on.rest.hues, true);
    assert.equal(lk.huesOf(on.rest), true);
    assert.equal("hues" in lk.withHues(on, false).rest, false);
    assert.equal(lk.huesOf({ hues: "yes" }), false, "only true is on");
  });

  test("her glow's squares take their served colour, the rest stay warm, a colour not #rrggbb is ignored", () => {
    const on = Uint8Array.from([0, 1, 0, 0]);
    const rgb = gl.squareColours(4, gl.WARM, [{ color: "#2050ff", on }, { color: "red", on: Uint8Array.from([1, 1, 1, 1]) }]);
    assert.deepEqual([...rgb.slice(3, 6)], [0x20, 0x50, 0xff]);
    assert.deepEqual([...rgb.slice(0, 3)], [0xff, 0xad, 0x4d], "warm where no colour");
    assert.equal(gl.isHex("#a1b2c3"), true);
    assert.equal(gl.isHex("#zq1234"), false);
  });

  test("the switch is not a key the core serves (his alone)", async () => {
    const { readFileSync } = await import("node:fs");
    const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
    const keys = /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
    assert.ok(keys && !/hues|HUES/.test(keys[1]));
    const light = readFileSync(new URL("../../../crates/verso-core/src/board_light.rs", import.meta.url), "utf8");
    assert.match(light, /pub const HUES: &str = "hues";/);
  });
});

describe("what is remembered of a dark scene (the review of 2026-12-22)", () => {
  /** What is left of the map (0…1): under the veil at `veil` (0…255) and
   *  the darkness laid `laid`, lifted through the veil. */
  const left = (veil, laid, lift) => (1 - veil / 255) * (1 - laid * (1 - (lift * veil) / 255));
  test("a player's and the game master's explored map come to the same, read between the fog and what is in sight", () => {
    for (const gloom of [1, 2])
      for (const darkness of [0.3, lk.DARK_DEFAULT, 1]) {
        const [hers, his] = [lk.toneOf(gloom, false, darkness), lk.toneOf(gloom, true, darkness)];
        const laid = hers * (1 - gl.SIGHT_LIFT);
        const a = left(sm.DIM, laid, gl.memoryLift(hers, laid));
        const b = left(sm.DIM, his, gl.memoryLift(hers, his));
        assert.ok(Math.abs(a - b) < 0.01, `gloom ${gloom}, darkness ${darkness}: hers ${a.toFixed(3)}, his ${b.toFixed(3)}`);
        assert.ok(a > 0.25, `${a.toFixed(3)} of the map is left`);
        assert.ok(a < 0.8 * left(0, laid, 0), "darker than what her darkvision shows");
      }
  });
  test("the veil's edge darkens evenly from what is in sight to what is remembered", () => {
    const hers = lk.toneOf(2, false);
    const laid = hers * (1 - gl.SIGHT_LIFT);
    const lift = gl.memoryLift(hers, laid);
    for (let v = 1; v <= sm.DIM; v++) assert.ok(left(v, laid, lift) < left(v - 1, laid, lift), `at ${v}`);
  });
  test("no darkness, nothing lifted", () => assert.equal(gl.memoryLift(0, 0), 0));
});

describe("lights standing together (lightGlow.ts)", () => {
  const torch = (id, x, y, r = 100) => ({ id, x, y, r, bright: 50, color: null, flicker: true, poly: [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r] });
  const laid = (shares) => 1 - shares.reduce((k, a) => k * (1 - a), 1);
  test("a light alone warms the map in full, three in one place no more than it", () => {
    const [one] = gl.tintShares([torch("a", 0, 0)]);
    assert.ok(one > 0.2);
    const three = gl.tintShares([torch("a", 0, 0), torch("b", 0, 0), torch("c", 0, 0)]);
    assert.ok(Math.abs(laid(three) - one) < 1e-9);
    // Side by side: a little over one's, far from the three laid whole.
    const near = laid(gl.tintShares([torch("a", 0, 0), torch("b", 10, 0), torch("c", 0, 10)]));
    assert.ok(near >= one && near < one * 1.15, String(near));
  });
  test("out of reach, or behind a wall, each warms its own room in full", () => {
    const [one] = gl.tintShares([torch("a", 0, 0)]);
    assert.deepEqual(gl.tintShares([torch("a", 0, 0), torch("b", 101, 0)]), [one, one]);
    const wall = { ...torch("b", 20, 0), poly: [10, -100, 120, -100, 120, 100, 10, 100] };
    const [a, b] = gl.tintShares([{ ...torch("a", 0, 0), poly: [-100, -100, 10, -100, 10, 100, -100, 100] }, wall]);
    assert.equal(a, one);
    assert.equal(b, one);
  });
});

describe("a light's rings (lightEdge.ts)", () => {
  const ring = { x: 40, y: 40, bright: 16, dim: 32, angle: 360, facing: 0 };
  test("bright falls into dim with no jump, gone at the reach (the review of 2026-12-22)", () => {
    let was = le.ringLight([ring], 40, 40);
    assert.equal(was, 255);
    for (let d = 0.25; d <= 33; d += 0.25) {
      const now = le.ringLight([ring], 40 + d, 40);
      assert.ok(now <= was, `no brighter further out, at ${d}`);
      if (d < 31) assert.ok(was - now <= 6, `a step of ${was - now} at ${d} squares`);
      was = now;
    }
    assert.equal(was, 0);
    assert.ok(le.ringLight([ring], 40 + 16, 40) > 200, "bright to its radius");
  });
  test("a cone holds its middle and not what lies behind it", () => {
    const cone = { ...ring, angle: 90, facing: 0 };
    assert.ok(le.inCone(cone, 10, 5) && !le.inCone(cone, -10, 0) && !le.inCone(cone, 5, 10));
  });

  /** A viewer's picture of a room: a wall along the row 20, dark above it;
   *  a torch at (40, 40) of 32 squares; `sees(q, r)`: in sight unlit. */
  const COLS = 80;
  const ROWS = 80;
  function veil(sees) {
    const n = COLS * ROWS;
    const lit = new Uint8Array(n);
    const layer = new Uint8Array(n).fill(1);
    for (let r = 20; r < ROWS; r++)
      for (let q = 0; q < COLS; q++) {
        const nx = Math.max(0, Math.abs(q + 0.5 - ring.x) - 0.5);
        const ny = Math.max(0, Math.abs(r + 0.5 - ring.y) - 0.5);
        if (nx * nx + ny * ny < ring.dim * ring.dim) lit[r * COLS + q] = 1;
        if (lit[r * COLS + q] || sees(q, r)) layer[r * COLS + q] = 0;
      }
    let data = null;
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData: (d) => (data = d.data) }) }) };
    globalThis.ImageData = class {
      constructor(d) {
        this.data = d;
      }
    };
    const c = vd.layerImage(COLS, ROWS, layer, { shapes: null, round: { rings: [ring], lit } });
    delete globalThis.document;
    delete globalThis.ImageData;
    const k = vd.pixelsOf(COLS, ROWS);
    return (q, r) => data[((Math.floor(r * k) + 1) * c.width + Math.floor(q * k) + 1) * 4 + 3];
  }
  test("no veil along a light's circle where she sees on past it, up to a wall (2026-12-22)", () => {
    // Her darkvision: the whole left half.
    const at = veil((q) => q < 40);
    for (let r = 21.625; r < 71; r += 0.5) {
      const x = 40 - Math.sqrt(32 * 32 - (r - 40) * (r - 40));
      for (let d = -2; d <= 2; d += 0.25) assert.equal(at(x + d, r), 0, `at (${(x + d).toFixed(2)}, ${r})`);
    }
  });
  test("the light's circle is her sight's edge where nothing is seen past it", () => {
    const at = veil(() => false);
    for (const a of [0, 0.4, -0.4]) {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      assert.ok(at(40 + 30.5 * c, 40 + 30.5 * s) < 40, "clear inside it");
      assert.ok(at(40 + 32.2 * c, 40 + 32.2 * s) > 200, "covered past it");
    }
  });
});

describe("a light given a token by one choice of its menu (2026-12-22)", () => {
  const token = (rest = {}) => ({ size: 1, rest });
  test("a candle, a torch and a lantern, in the grid's units; read back as what they are", () => {
    assert.deepEqual(lt.carryRadii("torch", GRID), { bright: 20, dim: 40 });
    assert.deepEqual(lt.carryRadii("candle", { ...GRID, unit: "m", distance: 1.5 }), { bright: 1.5, dim: 3 });
    assert.deepEqual(lt.carryRadii("lantern", null), { bright: 300, dim: 600 });
    for (const k of lt.CARRY_KINDS) {
      const t = lt.withCarry(token(), k, GRID);
      assert.equal(lt.carriedKind(t, GRID), k);
      assert.equal(t.rest.light.flicker, true, "a torch newly carried flickers");
    }
  });
  test("one put out is lit again by the choice, its colour kept; none takes it away; other radii are 'other'", () => {
    const out = token({ light: { bright: 20, dim: 40, color: "#aabbcc", off: true } });
    assert.equal(lt.carriedKind(out, GRID), null, "put out: nothing lit");
    const lit = lt.withCarry(out, "candle", GRID);
    assert.deepEqual(lit.rest.light, { bright: 5, dim: 10, color: "#aabbcc" });
    assert.equal(lt.withCarry(lit, null, GRID).rest.light, undefined);
    assert.equal(lt.carriedKind(token({ light: { bright: 7, dim: 9 } }), GRID), "other");
    assert.equal(lt.carriedKind(token(), GRID), null);
  });
});

test("at rest, a light under a token has no icon over its face; the others keep theirs", () => {
  const token = (x) => ({ type: "embeddable", x, y: 0, width: 50, height: 50, customData: { canvas: { type: "file", file: "G.md", verso: { token: { size: 1 } } } } });
  const card = { type: "embeddable", x: 100, y: 0, width: 50, height: 50, customData: { canvas: { type: "file", file: "G.md" } } };
  const at = (id, x) => ({ id, scene: "s", x, y: 25, bright: 1, dim: 2 });
  const lights = [at("a", 25), at("b", 125), at("c", 400)];
  assert.deepEqual(lt.clearOfTokens(lights, [token(0), card]).map((l) => l.id), ["b", "c"]);
  assert.equal(lt.clearOfTokens(lights, [card]), lights);
  assert.deepEqual(lt.clearOfTokens(lights, [{ ...token(0), isDeleted: true }]), lights);
});
