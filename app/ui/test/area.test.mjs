// Area templates (ADR 0121 item 3, amended 2026-11-20), the parts with no
// DOM: an area read in the core's bounds (its keys the core's allowlist),
// its outline on square, hex, stretched, turned and gridless grids, where
// an origin is taken (an intersection, a cell's centre, a token's edge,
// free), the aim snapped, who may change one, a reader's sends, the
// strings in both languages, and the room's refusals worded.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/area.ts", "src/board/areaStrings.ts", "src/board/annotations.ts", "src/board/scene.ts", "src/board/sceneFollow.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/area",
  outExtension: { ".js": ".mjs" },
  external: ["@excalidraw/excalidraw"],
  logLevel: "error",
});
const a = await import("./.bundles/area/area.mjs");
const { areaStrings, refusedAreaLine } = await import("./.bundles/area/areaStrings.mjs");
const an = await import("./.bundles/area/annotations.mjs");
const sc = await import("./.bundles/area/scene.mjs");
const follow = await import("./.bundles/area/sceneFollow.mjs");

const square = (over = {}) => ({ ...sc.defaultGrid("en", "square", 50), ...over });
const el = (area, extra = {}) => ({ id: "a", type: "rectangle", x: 0, y: 0, width: 1, height: 1, customData: { verso: { area } }, ...extra });
const near = (p, q, eps = 1e-6) => Math.abs(p[0] - q[0]) < eps && Math.abs(p[1] - q[1]) < eps;

describe("an area as the board keeps it", () => {
  test("its keys are the core's allowlist, its bounds the core's", () => {
    const rust = readFileSync(new URL("../../../crates/verso-core/src/board_area.rs", import.meta.url), "utf8");
    const keys = /pub const KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
    assert.ok(keys);
    assert.deepEqual([...keys[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]), [...a.KEYS]);
    assert.match(rust, new RegExp(`pub const MOST_CELLS: f64 = ${a.MOST_CELLS}\\.0;`));
    assert.match(rust, new RegExp(`pub const MOST_WIDTH: f64 = ${a.MOST_WIDTH}\\.0;`));
    const shapes = /pub const SHAPES: \[&str; 4\] = \[([^\]]*)\]/.exec(rust);
    assert.deepEqual([...shapes[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]), [...a.SHAPES]);
    // `area` is served to players, through its own list (canvas_keys).
    const ck = readFileSync(new URL("../../../crates/verso-core/src/canvas_keys.rs", import.meta.url), "utf8");
    assert.match(ck, /pub const DRAWN_SERVED: \[&str; \d+\] = \[[^\]]*"area"/);
  });

  test("an area is read in its bounds; anything else is none", () => {
    const good = { of: "s", shape: "cone", at: [100, 50], size: 3, dir: 45, angle: 53.13, from: "corner", color: "#e8590c", who: "Ana" };
    assert.deepEqual(a.areaOf(el(good)), good);
    assert.equal(a.isArea(el(good)), true);
    assert.equal(a.isArea({ customData: { verso: { traced: true } } }), false);
    for (const [k, v] of [
      ["shape", "star"],
      ["size", 0],
      ["size", 61],
      ["at", [1]],
      ["width", 21],
      ["angle", 0],
      ["from", "wall"],
      ["color", "red"],
      ["who", ""],
      ["zq", 1],
    ])
      assert.equal(a.areaOf(el({ ...good, [k]: v })), null, k);
    // What is written: the allowlist's keys of its shape, to the hundredth.
    const w = a.written({ of: "s", shape: "circle", at: [1.234, 5.678], size: 4, dir: 90, width: 3, angle: 90 });
    assert.deepEqual(w, { of: "s", shape: "circle", at: [1.23, 5.68], size: 4 });
    const cd = a.withArea({ verso: { by: "acc", traced: true }, other: 1 }, good);
    assert.equal(cd.verso.by, "acc");
    assert.equal(cd.other, 1);
    assert.equal(cd.verso.area.shape, "cone");
  });

  test("the board's areas, deleted ones marked, unreadable ones left out", () => {
    const list = a.areasIn([el({ of: "s", shape: "circle", at: [0, 0], size: 2 }), { ...el({ of: "s", shape: "circle", at: [0, 0], size: 2 }), id: "b", isDeleted: true }, el({ of: "s", shape: "zq", at: [0, 0], size: 2 }), { id: "d", customData: {} }]);
    assert.deepEqual(
      list.map((i) => [i.id, i.deleted]),
      [
        ["a", false],
        ["b", true],
      ],
    );
  });
});

describe("its outline, in the grid's own space", () => {
  test("a circle of 4 cells is a radius of 4 cells; a stretched grid makes it an ellipse", () => {
    const pts = a.outline({ of: "s", shape: "circle", at: [100, 100], size: 4 }, square());
    const b = a.boundsOf(pts);
    assert.ok(Math.abs(b.width - 400) < 1e-6 && Math.abs(b.height - 400) < 1e-6);
    const tall = a.boundsOf(a.outline({ of: "s", shape: "circle", at: [100, 100], size: 4 }, square({ sizeY: 100 })));
    assert.ok(Math.abs(tall.width - 400) < 1e-6 && Math.abs(tall.height - 800) < 1e-6);
  });

  test("a square from an intersection lies in the quarter it is aimed at; from a centre, about it", () => {
    const g = square();
    const se = a.boundsOf(a.outline({ of: "s", shape: "square", at: [100, 100], size: 3, from: "corner", dir: 45 }, g));
    assert.deepEqual([se.x, se.y, se.width, se.height], [100, 100, 150, 150]);
    const nw = a.boundsOf(a.outline({ of: "s", shape: "square", at: [100, 100], size: 3, from: "corner", dir: 225 }, g));
    assert.deepEqual([nw.x, nw.y], [-50, -50]);
    const mid = a.boundsOf(a.outline({ of: "s", shape: "square", at: [125, 125], size: 3, from: "centre" }, g));
    assert.deepEqual([mid.x, mid.y, mid.width], [50, 50, 150]);
  });

  test("a cone has its apex at the origin and its length; a line its width", () => {
    const g = square();
    const cone = a.outline({ of: "s", shape: "cone", at: [0, 0], size: 3, dir: 0, angle: 90 }, g);
    assert.ok(near(cone[0], [0, 0]));
    const cb = a.boundsOf(cone);
    assert.ok(Math.abs(cb.x + cb.width - 150) < 1e-6);
    assert.ok(Math.abs(cb.height - 2 * 150 * Math.sin(Math.PI / 4)) < 1e-6);
    const line = a.boundsOf(a.outline({ of: "s", shape: "line", at: [0, 0], size: 6, dir: 0, width: 1 }, g));
    assert.deepEqual([line.x, line.y, line.width, line.height], [0, -25, 300, 50]);
    // A turned grid turns it: a line along its rows goes down at 90°.
    const turned = a.boundsOf(a.outline({ of: "s", shape: "line", at: [0, 0], size: 6, dir: 0, width: 1 }, square({ angle: 90 })));
    assert.ok(Math.abs(turned.height - 300) < 1e-6 && Math.abs(turned.width - 50) < 1e-6);
  });
});

describe("where its origin is taken (answer 2)", () => {
  test("an intersection, a cell's centre, the point itself", () => {
    const g = square();
    assert.ok(near(a.snapOrigin(g, [118, 131], "corner"), [100, 150]));
    assert.ok(near(a.snapOrigin(g, [118, 131], "centre"), [125, 125]));
    assert.ok(near(a.snapOrigin(g, [118, 131], "free"), [118, 131]));
    // A stretched, turned grid: its own intersections.
    const odd = square({ sizeY: 80, angle: 30, origin: [10, 20] });
    const p = a.snapOrigin(odd, [200, 170], "corner");
    const q = sc.toGridSpace(odd, p);
    assert.ok(Math.abs(q[0] / 50 - Math.round(q[0] / 50)) < 1e-6 && Math.abs(q[1] / 50 - Math.round(q[1] / 50)) < 1e-6);
  });

  test("a hex grid's nearest corner; a scene with no snap takes the point", () => {
    const hex = sc.defaultGrid("en", "hex-pointy", 60);
    const p = [130, 95];
    const c = a.snapOrigin(hex, p, "corner");
    const corners = sc.cornersOf(hex, sc.cellAt(hex, p));
    assert.ok(corners.some((k) => near(k, c)));
    const best = Math.min(...corners.map((k) => Math.hypot(k[0] - p[0], k[1] - p[1])));
    assert.ok(Math.abs(Math.hypot(c[0] - p[0], c[1] - p[1]) - best) < 1e-9);
    const none = sc.gridless("en", square());
    assert.ok(near(a.snapOrigin(none, [118, 131], "corner"), [118, 131]));
    assert.ok(near(a.snapOrigin(none, [118, 131], "centre"), [118, 131]));
  });

  test("from a token: its centre for a circle, its edge the aim leaves by for a cone", () => {
    const g = square();
    const box = { x: 100, y: 100, width: 50, height: 50 };
    assert.ok(near(a.tokenOrigin(g, box, "circle", 0), [125, 125]));
    assert.ok(near(a.tokenOrigin(g, box, "cone", 0), [150, 125]));
    assert.ok(near(a.tokenOrigin(g, box, "line", 90), [125, 150]));
    assert.ok(near(a.tokenOrigin(g, box, "cone", 45), [150, 150]));
  });

  test("the aim snaps to eight directions on a square grid, twelve on a hex one, a degree with Alt", () => {
    const g = square();
    assert.equal(a.aimAt(g, [0, 0], [100, 30], false), 0);
    assert.equal(a.aimAt(g, [0, 0], [100, 80], false), 45);
    assert.equal(a.aimAt(g, [0, 0], [-100, -100], false), 225);
    assert.equal(a.aimAt(g, [0, 0], [100, 30], true), Math.round((Math.atan2(30, 100) * 180) / Math.PI));
    assert.equal(a.aimAt(sc.defaultGrid("en", "hex-flat", 60), [0, 0], [100, 60], false), 30);
    assert.equal(a.aimAt(g, [5, 5], [5, 5], false), null);
    // Arrows step the origin a cell in the grid's axes.
    assert.ok(near(a.stepOrigin(g, [100, 100], "ArrowRight", false), [150, 100]));
    assert.ok(near(a.stepOrigin(g, [100, 100], "ArrowUp", true), [100, -150]));
    assert.equal(a.stepOrigin(g, [100, 100], "x", false), null);
  });
});

describe("who changes it and who is told", () => {
  test("who runs the scene changes any; anyone else her own, by her name (answer 1)", () => {
    const ana = { of: "s", shape: "circle", at: [0, 0], size: 2, who: "Ana" };
    assert.equal(a.mayChange(ana, true, null), true);
    assert.equal(a.mayChange(ana, false, "Ana"), true);
    assert.equal(a.mayChange(ana, false, "Bia"), false);
    assert.equal(a.mayChange({ ...ana, who: undefined }, false, "Ana"), false);
    assert.equal(a.mayChange(ana, false, null), false);
  });

  test("one who only sees the board sends her areas in every scene, never other changes there", () => {
    const scenes = [{ id: "s", box: { x: 0, y: 0, width: 500, height: 500 } }];
    const area = { ...el({ of: "s", shape: "circle", at: [0, 0], size: 2 }), x: 10, y: 10, width: 20, height: 20 };
    assert.equal(an.readerSendsArea(area, undefined, scenes), true);
    assert.equal(an.readerSendsArea({ ...area, x: 900 }, undefined, scenes), false);
    const stroke = { id: "d", type: "freedraw", x: 10, y: 10, width: 20, height: 20 };
    assert.equal(an.readerSendsArea(stroke, undefined, scenes), false);
    assert.equal(an.readerSendsArea(area, stroke, scenes), false);
    // The room is told every scene, the switch off too, only for one who only sees.
    let told = null;
    const room = (reader) => ({ reader, areasIn: (o) => (told = o) });
    const frame = { id: "s", type: "frame", x: 0, y: 0, width: 500, height: 500, isDeleted: false, customData: { canvas: { id: "s", type: "group", verso: { scene: { version: 1, annotate: "off" } } } } };
    assert.equal(an.readerAreas(room(true), true, [frame]), true);
    assert.deepEqual(told, scenes);
    assert.equal(an.readerAreas(room(false), true, [frame]), false);
    assert.deepEqual(told, []);
    assert.equal(an.readerAreas(room(true), false, [frame]), false);
    // An area is never counted among the players' annotations.
    const authored = { ...area, customData: { verso: { by: "acc", area: area.customData.verso.area } } };
    assert.deepEqual(an.annotationsIn([authored], "s", scenes[0].box), []);
  });

  test("an area follows its scene when the map is moved: its origin carried, its size in cells", () => {
    const grid = { ...square(), origin: [0, 0] };
    const scene = { grid, map: "m", anchor: null, rest: {} };
    const frame = { id: "s", type: "frame", x: 0, y: 0, width: 500, height: 500, customData: { canvas: { id: "s", type: "group", verso: { scene: { version: 1, grid, map: "m" } } } } };
    const map = { id: "m", type: "embeddable", x: 0, y: 0, width: 500, height: 500, customData: { canvas: { id: "m", type: "file", file: "m.png" } } };
    const area = { ...el({ of: "s", shape: "circle", at: [100, 100], size: 2 }), id: "ar", x: 0, y: 0, width: 200, height: 200 };
    const out = follow.followMapCard({ els: [frame, map, area], scene: "s", frame: { x: 0, y: 0, width: 500, height: 500 }, record: scene, map: "m", from: { x: 0, y: 0, width: 500, height: 500 }, to: { x: 100, y: 0, width: 500, height: 500 } });
    const p = out.patches.get("ar");
    assert.ok(p, "the area moved with its scene");
    // Its origin is the scene's, whose corner went with the map (2026-12-22).
    const at = p.customData.verso.area.at;
    assert.deepEqual([out.frame.x + at[0], out.frame.y + at[1]], [200, 100]);
    assert.equal(p.customData.verso.area.size, 2);
  });
});

test("its strings in both languages, and the room's refusals worded", () => {
  const pt = areaStrings("pt-BR");
  const en = areaStrings("en");
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(pt), keys(en));
  assert.equal(pt.area, "Área");
  assert.equal(en.area, "Area");
  assert.deepEqual(keys(pt.shape), keys(en.shape));
  assert.equal(pt.colorName.length, a.COLORS.length);
  assert.equal(en.toward.length, 8);
  const rust = (f) => readFileSync(new URL(`../../../crates/${f}`, import.meta.url), "utf8");
  const said = (f, name) => rust(f).match(new RegExp(`pub const ${name}: &str =\\s*"([^"]+)"`))[1];
  for (const lang of ["pt-BR", "en"]) {
    const s = areaStrings(lang);
    assert.equal(refusedAreaLine(said("verso-server/src/board_annotate.rs", "NOT_YOUR_AREA"), lang), s.notYours);
    assert.equal(refusedAreaLine(said("verso-server/src/board_annotate.rs", "NOT_YOUR_NAME"), lang), s.notYourName);
    assert.equal(refusedAreaLine(said("verso-core/src/board_area.rs", "NOT_AN_AREA"), lang), s.notAnArea);
    assert.equal(refusedAreaLine("not yours: inside a scene a player changes only what she added", lang), null);
  }
});
