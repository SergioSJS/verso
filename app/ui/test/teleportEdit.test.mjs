// The teleport points' editor with no DOM (ADR 0121 item 21, step T14):
// teleportEdit.ts — a link of two points written to both scenes at once,
// two-way or one-way, shown or hidden; a point picked made one-way or both
// ways, shown, removed (its pair then leads nowhere); a point snapped to its
// cell's centre, refused on a wall, on another point, in a full scene; ids
// `tp-` and 8 hex, unique on the board; and what the editor writes read
// back by the core's own reading (teleports.ts) lands where it should.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleportEdit.ts", "src/board/teleports.ts", "src/board/moveJudge.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportEdit",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const te = await import("./.bundles/teleportEdit/teleportEdit.mjs");
const tp = await import("./.bundles/teleportEdit/teleports.mjs");
const mj = await import("./.bundles/teleportEdit/moveJudge.mjs");

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (id, name, x, y, rest = {}, grid = GRID) => ({ id, name, box: { x, y, width: 500, height: 500 }, scene: { grid, map: null, anchor: null, rest } });
const two = () => [scene("cripta", "Cripta", 0, 0), scene("torre", "Torre", 1000, 0)];
/** The scenes after an edit. */
const after = (scenes, changed) => scenes.map((s) => (changed.has(s.id) ? { ...s, scene: changed.get(s.id) } : s));
const seq = (...vs) => {
  let i = 0;
  return () => vs[i++ % vs.length];
};

describe("a link", () => {
  test("two new points in two scenes, written together, two-way, hidden by default", () => {
    const scenes = two();
    const r = te.link(scenes, { scene: "cripta", at: [75, 75] }, { scene: "torre", at: [125, 25] }, { oneWay: false, shown: false }, seq(0.1, 0.2));
    assert.deepEqual([...r.changed.keys()].sort(), ["cripta", "torre"]);
    assert.match(r.a, /^tp-[0-9a-f]{8}$/);
    assert.match(r.b, /^tp-[0-9a-f]{8}$/);
    assert.notEqual(r.a, r.b);
    assert.deepEqual(r.changed.get("cripta").rest.teleports, [{ id: r.a, at: [75, 75], to: r.b }]);
    assert.deepEqual(r.changed.get("torre").rest.teleports, [{ id: r.b, at: [125, 25], to: r.a }]);
  });

  test("one-way: the second is an arrival only; shown: both shown", () => {
    const r = te.link(two(), { scene: "cripta", at: [75, 75] }, { scene: "torre", at: [125, 25] }, { oneWay: true, shown: true }, seq(0.1, 0.2));
    assert.deepEqual(r.changed.get("cripta").rest.teleports, [{ id: r.a, at: [75, 75], to: r.b, shown: true }]);
    assert.deepEqual(r.changed.get("torre").rest.teleports, [{ id: r.b, at: [125, 25], shown: true }]);
  });

  test("two places of one scene: one scene changed, both points in it", () => {
    const r = te.link(two(), { scene: "cripta", at: [75, 75] }, { scene: "cripta", at: [425, 425] }, { oneWay: false, shown: false }, seq(0.1, 0.2));
    assert.deepEqual([...r.changed.keys()], ["cripta"]);
    assert.equal(r.changed.get("cripta").rest.teleports.length, 2);
  });

  test("a point with no pair linked again keeps its other keys", () => {
    const scenes = [scene("cripta", "Cripta", 0, 0, { teleports: [{ id: "tp-00000001", at: [75, 75], shown: true, note: "kept" }] }), scene("torre", "Torre", 1000, 0)];
    const r = te.link(scenes, { id: "tp-00000001" }, { scene: "torre", at: [25, 25] }, { oneWay: false, shown: false }, seq(0.5));
    assert.equal(r.a, "tp-00000001");
    assert.deepEqual(r.changed.get("cripta").rest.teleports, [{ id: "tp-00000001", at: [75, 75], shown: true, note: "kept", to: r.b }]);
    assert.deepEqual(r.changed.get("torre").rest.teleports, [{ id: r.b, at: [25, 25], to: "tp-00000001" }]);
  });

  test("ids are unique on the board: a drawn id taken in another scene is drawn again", () => {
    const taken = `tp-${(0x1a2b3c4d).toString(16)}`;
    const scenes = [scene("cripta", "Cripta", 0, 0), scene("torre", "Torre", 1000, 0, { teleports: [{ id: taken, at: [25, 25] }] })];
    const r = te.link(scenes, { scene: "cripta", at: [75, 75] }, { scene: "cripta", at: [175, 75] }, { oneWay: false, shown: false }, seq(0x1a2b3c4d / 0x100000000, 0.25, 0.75));
    assert.notEqual(r.a, taken);
    assert.notEqual(r.b, taken);
    assert.equal(te.pointId(new Set(), () => 0), "tp-00000000");
    assert.equal(te.pointId(new Set(["tp-00000000"]), seq(0, 0.999999999)), "tp-fffffffb");
  });

  test("what the editor wrote, read as the core reads it, lands at the pair (and one-way never back)", () => {
    let scenes = two();
    const r = te.link(scenes, { scene: "cripta", at: [75, 75] }, { scene: "torre", at: [125, 25] }, { oneWay: true, shown: false }, seq(0.1, 0.2));
    scenes = after(scenes, r.changed);
    const read = scenes.map((s) => ({ ...mj.judgeScene(s.id, s.box.x, s.box.y, s.box.width, s.box.height, s.scene.rest), points: tp.pointsOf(s.scene.rest, s.box.x, s.box.y), cell: tp.cellOf({ grid: s.scene.grid }, s.box.x, s.box.y) }));
    const l = tp.landingAfter(read, [0, 50, 50, 100], [50, 50, 100, 100]);
    assert.equal(l?.scene, "torre");
    assert.deepEqual(l?.rect, [1100, 0, 1150, 50]);
    assert.equal(tp.landingAfter(read, [1050, 0, 1100, 50], [1100, 0, 1150, 50]), null);
  });
});

describe("a point picked", () => {
  const linked = () => {
    const scenes = two();
    const r = te.link(scenes, { scene: "cripta", at: [75, 75] }, { scene: "torre", at: [125, 25] }, { oneWay: false, shown: false }, seq(0.1, 0.2));
    return { scenes: after(scenes, r.changed), a: r.a, b: r.b };
  };

  test("its pair and its way", () => {
    const { scenes, a, b } = linked();
    const pts = te.boardPoints(scenes);
    assert.equal(te.pairOf(pts, a)?.id, b);
    assert.equal(te.wayOf(pts, a), "both");
    assert.deepEqual(pts.map((p) => [p.id, p.scene, p.x, p.y]), [[a, "cripta", 75, 75], [b, "torre", 1125, 25]]);
  });

  test("one-way from it, then both ways again", () => {
    const { scenes, a, b } = linked();
    const s1 = after(scenes, te.setWay(scenes, b, false));
    let pts = te.boardPoints(s1);
    assert.equal(te.wayOf(pts, b), "out");
    assert.equal(te.wayOf(pts, a), "in");
    assert.equal(pts.find((p) => p.id === a).to, null);
    const s2 = after(s1, te.setWay(s1, a, true));
    pts = te.boardPoints(s2);
    assert.equal(te.wayOf(pts, a), "both");
  });

  test("shown, then hidden: the key comes and goes", () => {
    const { scenes, a } = linked();
    const s1 = after(scenes, te.setShown(scenes, a, true));
    assert.equal(s1[0].scene.rest.teleports[0].shown, true);
    const s2 = after(s1, te.setShown(s1, a, false));
    assert.equal("shown" in s2[0].scene.rest.teleports[0], false);
  });

  test("removed: gone, its pair no longer leads to it, and an empty list leaves no key", () => {
    const { scenes, a, b } = linked();
    const changed = te.removePoint(scenes, a);
    assert.deepEqual([...changed.keys()].sort(), ["cripta", "torre"]);
    const s1 = after(scenes, changed);
    assert.equal("teleports" in s1[0].scene.rest, false);
    assert.deepEqual(s1[1].scene.rest.teleports, [{ id: b, at: [125, 25] }]);
    assert.equal(te.wayOf(te.boardPoints(s1), b), "none");
  });

  test("the point nearest a click within reach", () => {
    const { scenes, a } = linked();
    const pts = te.boardPoints(scenes);
    assert.equal(te.pointNear(pts, [80, 70], 10)?.id, a);
    assert.equal(te.pointNear(pts, [100, 100], 10), null);
  });
});

describe("where a point may go", () => {
  test("snapped to its cell's centre when the grid snaps; as clicked otherwise", () => {
    assert.deepEqual(te.snapped(GRID, [61, 99]), [75, 75]);
    assert.deepEqual(te.snapped({ ...GRID, snap: false }, [61.234, 99.876]), [61.23, 99.88]);
    assert.deepEqual(te.snapped(null, [10, 20]), [10, 20]);
    // Shift held (2026-11-22): where it was let go, the grid snapping or not.
    assert.deepEqual(te.snapped(GRID, [61.234, 99.876], true), [61.23, 99.88]);
  });

  test("refused nearer than a quarter cell to a wall, a door too; taken; a full scene", () => {
    const walls = { version: 1, segments: [{ id: "w1", line: [0, 100, 500, 100] }, { id: "d1", line: [200, 300, 300, 300], door: {} }] };
    const s = scene("cripta", "Cripta", 0, 0, { walls });
    assert.equal(te.refusal(s, [75, 90], []), "wall");
    assert.equal(te.refusal(s, [75, 75], []), null);
    assert.equal(te.refusal(s, [250, 310], []), "wall");
    const pts = te.boardPoints([scene("cripta", "Cripta", 0, 0, { teleports: [{ id: "tp-1", at: [75, 75] }] })]);
    assert.equal(te.refusal(s, [75, 75], pts), "taken");
    const full = Array.from({ length: 200 }, (_, i) => ({ id: `tp-${i}`, at: [i, 400] }));
    const big = scene("cripta", "Cripta", 0, 0, { teleports: full });
    assert.equal(te.refusal(big, [475, 25], te.boardPoints([big])), "most");
  });

  test("the scene of a point: the smallest holding it", () => {
    const inner = { id: "sala", name: "Sala", box: { x: 100, y: 100, width: 100, height: 100 } };
    const outer = { id: "casa", name: "Casa", box: { x: 0, y: 0, width: 500, height: 500 } };
    assert.equal(te.sceneAtPoint([outer, inner], [150, 150])?.id, "sala");
    assert.equal(te.sceneAtPoint([outer, inner], [50, 50])?.id, "casa");
    assert.equal(te.sceneAtPoint([outer, inner], [600, 50]), null);
  });
});
