// A token's size is in cells, never in units (ADR 0121 item 4; the
// maintainer's report of 2026-11-19: a token teleported into a pasted Torre
// of bigger cells arrived tiny). tokenFit.ts sizes a token set down in a
// scene — a drag let go, a paste, a move or an undo across scenes — and
// teleports.ts lands a teleport at its size in cells of the far scene.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/tokenFit.ts", "src/board/teleports.ts", "src/board/moveJudge.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenFit",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const fit = await import("./.bundles/tokenFit/tokenFit.mjs");
const tp = await import("./.bundles/tokenFit/teleports.mjs");
const mj = await import("./.bundles/tokenFit/moveJudge.mjs");

const grid = (size, more = {}) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1, ...more });
// His own scene (cells of 50) and the pasted Torre (cells of 150).
const small = { box: { x: 0, y: 0, width: 500, height: 500 }, grid: grid(50) };
const torre = { box: { x: 1000, y: 0, width: 3000, height: 3000 }, grid: grid(150) };
const semGrade = { box: { x: 5000, y: 0, width: 1000, height: 1000 }, grid: grid(120, { snap: false, shown: false }) };
const none = { box: { x: 7000, y: 0, width: 1000, height: 1000 }, grid: null };
const scenes = [small, torre, semGrade, none];

describe("a token set down in a scene takes its size in cells there", () => {
  test("dragged from small cells into the Torre: three times bigger, snapped to its cells", () => {
    const got = fit.fitToken(scenes, { x: 1960, y: 960, width: 50, height: 50 }, 1, "centre");
    assert.deepEqual(got, { x: 1900, y: 900, width: 150, height: 150 });
  });
  test("a token of two cells is two of the Torre's", () => {
    assert.deepEqual(fit.fitToken(scenes, { x: 1950, y: 950, width: 100, height: 100 }, 2, "centre"), { x: 1900, y: 900, width: 300, height: 300 });
  });
  test("back into small cells: its first size; already its size there: nothing", () => {
    assert.deepEqual(fit.fitToken(scenes, { x: 150, y: 150, width: 150, height: 150 }, 1, "centre"), { x: 200, y: 200, width: 50, height: 50 });
    assert.equal(fit.fitToken(scenes, { x: 200, y: 200, width: 50, height: 50 }, 1, "centre"), null);
  });
  test("a Sem grade scene sizes by its kept scale and never snaps; no grid at all is 70 a cell", () => {
    assert.deepEqual(fit.fitToken(scenes, { x: 5475, y: 475, width: 50, height: 50 }, 1, "centre"), { x: 5440, y: 440, width: 120, height: 120 });
    assert.deepEqual(fit.fitToken(scenes, { x: 7475, y: 475, width: 50, height: 50 }, 1, "centre"), { x: 7465, y: 465, width: 70, height: 70 });
  });
  test("outside every scene nothing changes", () => {
    assert.equal(fit.fitToken(scenes, { x: 9000, y: 9000, width: 50, height: 50 }, 1, "centre"), null);
  });
  test("an undo keeps the very corner it stood on, at that scene's size", () => {
    // From the Torre (150) back to (200, 200) of the small scene.
    assert.deepEqual(fit.fitToken(scenes, { x: 200, y: 200, width: 150, height: 150 }, 1, "corner"), { x: 200, y: 200, width: 50, height: 50 });
    // Near the small scene's edge, the big box's centre would fall outside it.
    assert.deepEqual(fit.fitToken(scenes, { x: 450, y: 450, width: 150, height: 150 }, 1, "corner"), { x: 450, y: 450, width: 50, height: 50 });
  });
});

describe("a teleport lands at its size in cells of the far scene (the window's mirror)", () => {
  const nodes = [
    { id: "s-small", x: 0, y: 0, width: 500, height: 500, scene: { grid: { type: "square", size: 50 }, teleports: [{ id: "tp-s", at: [225, 225], to: "tp-t" }] } },
    { id: "s-torre", x: 1000, y: 0, width: 3000, height: 3000, scene: { grid: { type: "square", size: 150 }, teleports: [{ id: "tp-t", at: [975, 975], to: "tp-s" }] } },
  ];
  const read = nodes.map((n) => ({ ...mj.judgeScene(n.id, n.x, n.y, n.width, n.height, n.scene), points: tp.pointsOf(n.scene, n.x, n.y), cell: tp.cellOf(n.scene, n.x, n.y) }));
  test("into cells three times bigger: three times its width and height, centred on the far point", () => {
    const far = tp.moveFar(true, read, [150, 200, 200, 250], [200, 200, 250, 250], () => false, 1);
    assert.deepEqual(far, { kind: "lands", rect: [1900, 900, 2050, 1050] });
  });
  test("and back: its first size", () => {
    assert.deepEqual(tp.landing(read, [1900, 900, 2050, 1050], 1).rect, [200, 200, 250, 250]);
  });
  test("a token's cells as its node says", () => {
    assert.equal(tp.tokenCells({ verso: { token: { size: 3 } } }), 3);
    assert.equal(tp.tokenCells({ verso: { token: { size: 2.6 } } }), 3);
    assert.equal(tp.tokenCells({ verso: { token: {} } }), 1);
    assert.equal(tp.tokenCells(null), 1);
  });
});

// The gate of 2026-11-19 (d), 123-missized-board-drag.png: the Cripta's
// cell set to 32, a token still 64 × 64 dragged on the board and let go
// with the pointer in the cell at 832,576; its box's centre, a corner of
// four cells, put it a cell off (at 832,512 by the gate's read). A token
// that takes a new size where it is let go lands in the cell under the
// pointer; one of its size keeps its box's centre.
describe("A wrong-size token let go lands in the cell under the pointer", () => {
  const cripta = { box: { x: 0, y: 0, width: 2048, height: 1536 }, grid: grid(32) };
  test("a 64 box let go, the pointer in the cell at 832,576: that cell", () => {
    const b = { x: 824, y: 547, width: 64, height: 64 };
    const at = { x: 845, y: 590 };
    const c = fit.dropCentre(b, at, 1, cripta.grid);
    assert.deepEqual(fit.boxAt(cripta, c, 1), { x: 832, y: 576, width: 32, height: 32 });
  });
  test("the box's centre where the pointer is not in it, or the token is of its size", () => {
    const b = { x: 824, y: 547, width: 64, height: 64 };
    assert.deepEqual(fit.dropCentre(b, { x: 2000, y: 2000 }, 1, cripta.grid), { x: 856, y: 579 });
    assert.deepEqual(fit.dropCentre(b, null, 1, cripta.grid), { x: 856, y: 579 });
    assert.deepEqual(fit.dropCentre({ x: 820, y: 570, width: 32, height: 32 }, { x: 822, y: 572 }, 1, cripta.grid), { x: 836, y: 586 });
  });
});
