// A scene's map card moved or resized by the game master in Prepare (the
// maintainer's A1 of 2026-11-19: "sim, junto com tokens e tudo mais"): its
// grid follows so it stays on the same picture pixels, the anchor is
// rewritten in the same write (no "needs aligning"), and everything of the
// scene — tokens at their size in cells, walls and doors, fog strokes,
// teleport points, pins, note cards, drawings — moves and scales with it;
// the frame grows to hold the map (never shrinks); nothing outside the
// scene is touched (sceneFollow.ts).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/sceneFollow.ts", "src/board/scene.ts", "src/board/fog.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sceneFollow",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sf = await import("./.bundles/sceneFollow/sceneFollow.mjs");
const sc = await import("./.bundles/sceneFollow/scene.mjs");
const fog = await import("./.bundles/sceneFollow/fog.mjs");

const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const grid = (more = {}) => ({ ...sc.defaultGrid("en", "square", 50), origin: [10, 20], ...more });

const MAP = { x: 100, y: 100, width: 600, height: 400 };
const FRAME = { x: 0, y: 0, width: 1000, height: 800 };
/** The picture's own pixels: 1200 × 800. */
const PIC = { w: 1200, h: 800 };

function board(g = grid()) {
  const scene = {
    version: 1,
    grid: sc.sceneData({ grid: g, map: null, anchor: null, rest: {} }).grid,
    map: "m1",
    anchor: { size: [FRAME.width, FRAME.height], box: [MAP.x - FRAME.x, MAP.y - FRAME.y, MAP.width, MAP.height], hash: "ab".repeat(16) },
    walls: { version: 1, segments: [{ id: "w1", line: [100, 100, 300, 100] }, { id: "d1", line: [300, 100, 300, 200], door: { secret: true } }] },
    teleports: [{ id: "tp1", at: [400, 300], to: "tp9" }],
    lights: [{ id: "l1", x: 400, y: 300, bright: 4, dim: 8, color: "#ffcc00" }],
    fogged: true,
  };
  const node = (id, type, more, box) => ({ id, type: "embeddable", ...box, frameId: "s1", customData: { canvas: { id, type, x: box.x, y: box.y, width: box.width, height: box.height, ...more } } });
  return [
    { id: "s1", type: "frame", ...FRAME, name: "Cave", customData: { canvas: { id: "s1", type: "group", ...FRAME, label: "Cave", verso: { scene } } } },
    node("m1", "file", { file: "map.png" }, MAP),
    // A token on cell (5, 3): origin (10, 20) + 5 × 50, 3 × 50.
    node("t1", "file", { file: "a.md", verso: { token: { size: 1 } } }, { x: 260, y: 170, width: 50, height: 50 }),
    node("t2", "file", { file: "b.md", verso: { token: { size: 2 } } }, { x: 360, y: 220, width: 100, height: 100 }),
    node("p1", "file", { file: "n.md", verso: { pin: true } }, { x: 484, y: 284, width: 32, height: 32 }),
    node("n1", "text", { text: "a note" }, { x: 700, y: 500, width: 100, height: 60 }),
    { id: "d1", type: "freedraw", x: 300, y: 300, width: 40, height: 10, points: [[0, 0], [20, 10], [40, 0]], frameId: "s1" },
    { id: "x1", type: "text", x: 400, y: 200, width: 80, height: 25, fontSize: 20, frameId: "s1" },
    { id: "r1", type: "rectangle", x: 150, y: 400, width: 60, height: 40 },
    { id: "f1", type: "rectangle", x: 150, y: 150, width: 100, height: 80, locked: true, opacity: 0, customData: { verso: { fog: { of: "s1", n: 1, op: ["rect", "cover", 150, 150, 100, 80] } } } },
    { id: "f2", type: "rectangle", x: 190, y: 190, width: 40, height: 40, locked: true, opacity: 0, customData: { verso: { fog: { of: "s1", n: 2, op: ["brush", "reveal", 10, [200, 200, 220, 220]] } } } },
    { id: "f3", type: "rectangle", x: 0, y: 0, width: 10, height: 10, locked: true, opacity: 0, customData: { verso: { fog: { of: "s1", n: 3, op: ["brush", "cover", 10, [500, 500]] } } } },
    // Outside the scene: another scene and a card of the board.
    { id: "s2", type: "frame", x: 3000, y: 0, width: 500, height: 500, customData: { canvas: { id: "s2", type: "group", x: 3000, y: 0, width: 500, height: 500, verso: { scene: { version: 1, grid: { type: "square", size: 50, origin: [0, 0] } } } } } },
    { id: "t9", type: "embeddable", x: 3100, y: 100, width: 50, height: 50, frameId: "s2", customData: { canvas: { id: "t9", type: "file", file: "c.md", verso: { token: { size: 1 } } } } },
    { id: "o1", type: "rectangle", x: 2000, y: 0, width: 50, height: 50 },
    { id: "f9", type: "rectangle", x: 3000, y: 0, width: 10, height: 10, customData: { verso: { fog: { of: "s2", n: 1, op: ["rect", "cover", 0, 0, 100, 100] } } } },
  ];
}

const sceneOfEls = (els) => sc.sceneOf(els.find((e) => e.id === "s1").customData.canvas, "en");

function follow(to, opts = {}) {
  const els = opts.els ?? board(opts.grid);
  const s = sceneOfEls(els);
  const out = sf.followMapCard({ els, scene: "s1", frame: FRAME, record: s, map: "m1", from: MAP, to, before: opts.before, lang: "en" });
  return { els, s, out };
}

/** The element `id` after the patches. */
const after = (els, out, id) => ({ ...els.find((e) => e.id === id), ...(out.patches.get(id) ?? {}) });
/** A board point in the picture's pixels, the map lying at `m`. */
const px = (m, p) => [((p[0] - m.x) / m.width) * PIC.w, ((p[1] - m.y) / m.height) * PIC.h];
/** A grid's corner (i, j) on the board, its scene's corner at `f`. */
const corner = (g, f, i, j) => {
  const q = sc.fromGridSpace(g, [i * g.size, j * g.size]);
  return [f.x + q[0], f.y + q[1]];
};

function samePixels(g0, g1, f1, m1) {
  for (const [i, j] of [[0, 0], [3, 2], [7, 5], [11, 7], [-1, 4]]) {
    const a = px(MAP, corner(g0, FRAME, i, j));
    const b = px(m1, corner(g1, f1, i, j));
    near(a[0], b[0], 0.01);
    near(a[1], b[1], 0.01);
  }
}

describe("The map card resized evenly (twice its size)", () => {
  const to = { x: 100, y: 100, width: 1200, height: 800 };
  const { els, s, out } = follow(to);
  test("the grid's lines land on the same picture pixels", () => {
    assert.ok(out);
    near(out.scene.grid.size, 100);
    samePixels(s.grid, out.scene.grid, out.frame, to);
  });
  test("the frame grows to hold the map and what followed it; never shrinks", () => {
    assert.ok(out.frame.x <= FRAME.x && out.frame.y <= FRAME.y);
    assert.ok(out.frame.x + out.frame.width >= to.x + to.width);
    assert.ok(out.frame.y + out.frame.height >= to.y + to.height);
    const f = after(els, out, "s1");
    assert.deepEqual([f.x, f.y, f.width, f.height], [out.frame.x, out.frame.y, out.frame.width, out.frame.height]);
    for (const id of ["t1", "t2", "p1", "n1", "d1", "x1", "r1"]) {
      const e = after(els, out, id);
      assert.ok(e.x >= out.frame.x - 0.5 && e.y >= out.frame.y - 0.5 && e.x + e.width <= out.frame.x + out.frame.width + 0.5 && e.y + e.height <= out.frame.y + out.frame.height + 0.5, `${id} left the scene`);
    }
  });
  test("the anchor is rewritten in the same write: the scene does not drift", () => {
    assert.equal(sc.driftOf(out.scene, out.frame, to, "ab".repeat(16)), "ok");
    const written = sc.sceneOf(after(els, out, "s1").customData.canvas, "en");
    assert.equal(sc.driftOf(written, out.frame, to, "ab".repeat(16)), "ok");
    assert.equal(written.anchor.hash, "ab".repeat(16));
    assert.equal(written.map, "m1");
  });
  test("tokens keep their size in cells and their cell", () => {
    const t1 = after(els, out, "t1");
    const t2 = after(els, out, "t2");
    assert.deepEqual([t1.width, t1.height, t2.width, t2.height], [100, 100, 200, 200]);
    const g1 = out.scene.grid;
    const rel = (e, f) => [e.x + e.width / 2 - f.x, e.y + e.height / 2 - f.y];
    assert.deepEqual(sc.cellAt(g1, rel(t1, out.frame)), sc.cellAt(s.grid, rel(els.find((e) => e.id === "t1"), FRAME)));
    // A token's corner on a cell's corner, as the scene snaps.
    const snapped = sc.snapBox(g1, { ...t1, x: t1.x - out.frame.x, y: t1.y - out.frame.y });
    near(snapped.x + out.frame.x, t1.x, 0.01);
    near(snapped.y + out.frame.y, t1.y, 0.01);
  });
  test("a pin keeps its size and moves its centre; a note card scales; a text's font scales", () => {
    const p = after(els, out, "p1");
    assert.deepEqual([p.width, p.height], [32, 32]);
    near(p.x + 16, 100 + (500 - 100) * 2);
    near(p.y + 16, 100 + (300 - 100) * 2);
    const n = after(els, out, "n1");
    assert.deepEqual([n.x, n.y, n.width, n.height], [1300, 900, 200, 120]);
    const x = after(els, out, "x1");
    near(x.fontSize, 40);
    const d = after(els, out, "d1");
    assert.deepEqual(d.points, [[0, 0], [40, 20], [80, 0]]);
    assert.deepEqual([d.x, d.y], [500, 500]);
    const r = after(els, out, "r1");
    assert.deepEqual([r.x, r.y, r.width, r.height], [200, 700, 120, 80]);
  });
  test("walls and doors, teleport points, follow; their other keys kept", () => {
    const rest = out.scene.rest;
    const abs = (l) => [l[0] + out.frame.x, l[1] + out.frame.y, l[2] + out.frame.x, l[3] + out.frame.y];
    assert.deepEqual(abs(rest.walls.segments[0].line), [100, 100, 500, 100]);
    assert.deepEqual(abs(rest.walls.segments[1].line), [500, 100, 500, 300]);
    assert.deepEqual(rest.walls.segments[1].door, { secret: true });
    assert.equal(rest.walls.version, 1);
    assert.deepEqual([rest.teleports[0].at[0] + out.frame.x, rest.teleports[0].at[1] + out.frame.y], [700, 500]);
    assert.equal(rest.teleports[0].to, "tp9");
    assert.equal(rest.fogged, true);
  });
  test("the scene's lights follow (their place; their radii, in the grid's units, follow the cell)", () => {
    const l = out.scene.rest.lights[0];
    assert.deepEqual([l.x + out.frame.x, l.y + out.frame.y], [700, 500]);
    assert.deepEqual([l.bright, l.dim, l.color, l.id], [4, 8, "#ffcc00", "l1"]);
  });
  test("fog strokes follow, their elements' boxes with them", () => {
    const f1 = fog.itemOf(after(els, out, "f1"));
    assert.deepEqual(f1.op, ["rect", "cover", 200 - out.frame.x, 200 - out.frame.y, 200, 160]);
    const e1 = after(els, out, "f1");
    assert.deepEqual([e1.x, e1.y, e1.width, e1.height], [200, 200, 200, 160]);
    assert.equal(f1.of, "s1");
    assert.equal(f1.n, 1);
  });
  test("nothing outside the scene is touched", () => {
    for (const id of ["s2", "t9", "o1", "f9", "m1"]) assert.ok(!out.patches.has(id), `${id} was touched`);
  });
});

describe("The map card stretched unevenly and moved out of its frame", () => {
  // 1.5 across, 1 down, its corner 200 to the left: past the frame's edge.
  const to = { x: -100, y: 100, width: 900, height: 400 };
  const { els, s, out } = follow(to);
  test("the grid stretches: its lines on the same pixels", () => {
    near(out.scene.grid.size, 75);
    near(out.scene.grid.sizeY, 50);
    samePixels(s.grid, out.scene.grid, out.frame, to);
  });
  test("the frame goes with the map, its margins stretched; scene-relative data rebased on its new corner", () => {
    assert.deepEqual([out.frame.x, out.frame.y, out.frame.width, out.frame.height], [-250, 0, 1500, 800]);
    const l = out.scene.rest.walls.segments[0].line;
    // (100, 100) → −100 + (100 − 100) × 1.5 = −100 on the board.
    near(l[0] + out.frame.x, -100);
    near(l[2] + out.frame.x, 200);
    near(l[1] + out.frame.y, 100);
  });
  test("a token of two cells is two cells of the stretched grid", () => {
    const t2 = after(els, out, "t2");
    assert.deepEqual([t2.width, t2.height], [150, 100]);
  });
  test("fog fails closed: a revealing brush keeps the smaller scale, a covering one the larger", () => {
    const f2 = fog.itemOf(after(els, out, "f2"));
    near(f2.op[2], 10);
    const f3 = fog.itemOf(after(els, out, "f3"));
    near(f3.op[2], 15);
  });
  test("the scene does not drift", () => {
    assert.equal(sc.driftOf(out.scene, out.frame, to), "ok");
  });
});

describe("The map card moved, not resized", () => {
  const to = { x: 160, y: 140, width: 600, height: 400 };
  const { els, s, out } = follow(to);
  test("everything moves by the same step; the grid keeps its cell", () => {
    near(out.scene.grid.size, 50);
    samePixels(s.grid, out.scene.grid, out.frame, to);
    const t1 = after(els, out, "t1");
    assert.deepEqual([t1.x, t1.y, t1.width, t1.height], [320, 210, 50, 50]);
    const n = after(els, out, "n1");
    assert.deepEqual([n.x, n.y], [760, 540]);
  });
  // It kept its corner and grew, a band of grid over nothing left behind (2026-12-22).
  test("the frame goes with it, whichever way: no empty band left behind", () => {
    assert.deepEqual([out.frame.x, out.frame.y, out.frame.width, out.frame.height], [60, 40, 1000, 800]);
    for (const [dx, dy] of [[900, 0], [0, 700], [-900, -700]]) {
      const f = follow({ ...MAP, x: MAP.x + dx, y: MAP.y + dy }).out.frame;
      assert.deepEqual([f.x, f.y, f.width, f.height], [dx, dy, 1000, 800]);
    }
  });
  test("a frame inside it, which does not move, stays held", () => {
    const els = [...board(), { id: "in", type: "frame", x: 20, y: 700, width: 60, height: 60 }];
    const f = follow(to, { els }).out.frame;
    assert.deepEqual([f.x, f.y, f.width, f.height], [20, 40, 1040, 800]);
  });
});

describe("Stretched and turned grids", () => {
  test("a stretched grid resized evenly stays on its pixels", () => {
    const g = grid({ sizeY: 40 });
    const to = { x: 100, y: 100, width: 900, height: 600 };
    const { s, out } = follow(to, { grid: g });
    near(out.scene.grid.size, 75);
    near(out.scene.grid.sizeY, 60);
    samePixels(s.grid, out.scene.grid, out.frame, to);
  });
  test("a turned grid resized evenly stays on its pixels", () => {
    const g = grid({ angle: 20 });
    const to = { x: 100, y: 100, width: 300, height: 200 };
    const { s, out } = follow(to, { grid: g });
    near(out.scene.grid.angle, 20);
    near(out.scene.grid.size, 25);
    samePixels(s.grid, out.scene.grid, out.frame, to);
  });
  test("a turned grid stretched unevenly keeps its count of cells (scaleGrid's closest grid)", () => {
    const g = grid({ angle: 20 });
    const to = { x: 100, y: 100, width: 1200, height: 400 };
    const { out } = follow(to, { grid: g });
    near(out.scene.grid.size * out.scene.grid.sizeY, 50 * 50 * 2, 1);
    assert.equal(sc.driftOf(out.scene, out.frame, to), "ok");
  });
});

describe("What the drag itself moved", () => {
  test("an element dragged with the map is placed from where it was when the drag began", () => {
    const els = board();
    // The drag moved t1 with the map's corner (+60, +40), and the map.
    const t1 = els.find((e) => e.id === "t1");
    const before = new Map([["t1", { x: t1.x, y: t1.y, width: t1.width, height: t1.height }]]);
    t1.x += 60;
    t1.y += 40;
    const to = { x: 160, y: 140, width: 600, height: 400 };
    const { out } = follow(to, { els, before });
    const t = after(els, out, "t1");
    assert.deepEqual([t.x, t.y], [320, 210]);
  });
  test("no change, a box with no area: nothing to follow", () => {
    assert.equal(follow(MAP).out, null);
    assert.equal(follow({ ...MAP, width: 0 }).out, null);
  });
});

describe("Which press is followed (useMapFollow.ts)", () => {
  const live = (els) => {
    const f = els.find((e) => e.id === "s1");
    const m = els.find((e) => e.id === "m1");
    return [{ id: "s1", name: "Cave", box: { x: f.x, y: f.y, width: f.width, height: f.height }, scene: sceneOfEls(els), map: { id: "m1", box: { x: m.x, y: m.y, width: m.width, height: m.height } } }];
  };
  const records = (els) => new Map([["s1", sceneOfEls(els)]]);
  const press = (els) => sf.heldAt(live(els), els, new Set(["m1"]));
  const drag = (els, to) => Object.assign(els.find((e) => e.id === "m1"), to);
  test("a press on the map card of a scene that lies as aligned is held; a press elsewhere is not", () => {
    const els = board();
    assert.equal(press(els).length, 1);
    assert.equal(sf.heldAt(live(els), els, new Set(["t1"])).length, 0);
  });
  test("a scene that already needs aligning is not held (it is not followed from a wrong place)", () => {
    const els = board();
    drag(els, { x: 130 });
    assert.equal(press(els).length, 0);
  });
  test("let go: followed when the map card moved and is selected", () => {
    const els = board();
    const held = press(els);
    drag(els, { x: 100, y: 100, width: 1200, height: 800 });
    const got = sf.followsAfter(held, els, records(els), new Set(["m1"]));
    assert.equal(got.length, 1);
    assert.equal(sc.driftOf(got[0].out.scene, got[0].out.frame, { x: 100, y: 100, width: 1200, height: 800 }), "ok");
  });
  test("not followed: the map not selected (a change from elsewhere), the frame moved too, the card turned, no move", () => {
    let els = board();
    let held = press(els);
    drag(els, { width: 1200 });
    assert.equal(sf.followsAfter(held, els, records(els), new Set()).length, 0);
    els = board();
    held = press(els);
    drag(els, { x: 150 });
    Object.assign(els.find((e) => e.id === "s1"), { x: 50 });
    assert.equal(sf.followsAfter(held, els, records(els), new Set(["m1", "s1"])).length, 0);
    els = board();
    held = press(els);
    drag(els, { width: 1200, angle: 0.3 });
    assert.equal(sf.followsAfter(held, els, records(els), new Set(["m1"])).length, 0);
    els = board();
    held = press(els);
    assert.equal(sf.followsAfter(held, els, records(els), new Set(["m1"])).length, 0);
  });
  test("a player's move meanwhile is kept: only what is selected is placed from the press", () => {
    const els = board();
    const held = press(els);
    drag(els, { x: 160, y: 140 });
    // Another window moved t1 one cell right while the press was held.
    Object.assign(els.find((e) => e.id === "t1"), { x: 310 });
    const got = sf.followsAfter(held, els, records(els), new Set(["m1"]));
    const t = after(els, got[0].out, "t1");
    assert.deepEqual([t.x, t.y], [370, 210]);
  });
});

describe("Its words", async () => {
  const strings = await esbuild.build({ entryPoints: ["src/board/mapFollowStrings.ts"], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error" });
  const mod = await import(`data:text/javascript,${encodeURIComponent(strings.outputFiles[0].text)}`);
  test("both languages say the same things", () => {
    const { pt, en } = mod.MAP_FOLLOW_STRINGS;
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.match(pt.followed("Caverna"), /Caverna/);
    assert.match(en.unlocked("Cave"), /Cave/);
  });
});
