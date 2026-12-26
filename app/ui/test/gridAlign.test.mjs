// The grid aligner's arithmetic (the maintainer's decisions of 2026-11-19,
// A1–A13; gridAlignModel.ts): moving the preview, a cell size that pivots
// on the last point placed, a turn about it, "Medir N casas" over many
// cells (square linked and stretched, turned, hex), the guess of the image
// analysis laid from the picture's pixels on the map card and back, the
// handles, the corners, the keys' steps.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/gridAlignModel.ts", "src/board/scene.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/gridAlign",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const m = await import("./.bundles/gridAlign/gridAlignModel.mjs");
const sc = await import("./.bundles/gridAlign/scene.mjs");

const base = (over = {}) => ({ ...sc.defaultGrid("pt"), size: 70, sizeY: 70, angle: 0, origin: [10, 20], ...over });
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const nearPt = (p, q, eps = 1e-3) => near(p[0], q[0], eps) && near(p[1], q[1], eps);
/** The grid's point under `p`, in fractional cells. */
const under = (g, p) => sc.toGridSpace(g, p).map((v) => v / g.size);

describe("moving and resizing the preview", () => {
  test("moved shifts the origin only", () => {
    const g = m.moved(base(), 1.5, -2);
    assert.deepEqual(g.origin, [11.5, 18]);
    assert.equal(g.size, 70);
  });
  test("a new cell pivots on the last point placed: what lies under it stays", () => {
    for (const g of [base(), base({ angle: 12 }), base({ sizeY: 75 }), base({ type: "hex-pointy" })]) {
      const pivot = [250.3, 410.7];
      const was = under(g, pivot);
      const r = m.resized(g, pivot, 71.3);
      assert.ok(near(r.size, 71.3), `size ${r.size}`);
      assert.ok(nearPt(under(r, pivot), was, 1e-4), `${g.type} ${g.angle} ${g.sizeY}: ${under(r, pivot)} vs ${was}`);
      // Linked: the stretch kept.
      assert.ok(near(r.sizeY / r.size, g.sizeY / g.size, 1e-4));
    }
  });
  test("a turn about the pivot keeps the pivot's place on the grid", () => {
    const g = base({ angle: 0 });
    const pivot = [300, 300];
    const t = m.turned(g, pivot, 5);
    assert.equal(t.angle, 5);
    assert.ok(nearPt(under(t, pivot), under(g, pivot), 1e-4));
    assert.equal(m.turned(g, pivot, 400).angle, 90);
  });
  test("the keys' steps: arrows 1 px, Shift 10, Alt 0.1; +/− 0.1, Shift 1; [ ] turn", () => {
    assert.deepEqual(m.keyStep("ArrowLeft", false, false), { move: [-1, 0] });
    assert.deepEqual(m.keyStep("ArrowDown", true, false), { move: [0, 10] });
    assert.deepEqual(m.keyStep("ArrowUp", false, true), { move: [0, -0.1] });
    assert.deepEqual(m.keyStep("+", false, false), { grow: 0.1 });
    assert.deepEqual(m.keyStep("-", true, false), { grow: -1 });
    assert.deepEqual(m.keyStep("]", false, false), { turn: 0.1 });
    assert.equal(m.keyStep("a", false, false), null);
  });
  test("a key in a control of the strip is the control's: a slider's arrows move the slider, not the grid (F5)", () => {
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "+", "-"]) {
      assert.equal(m.controlKeeps("INPUT", "range", k), true, `range ${k}`);
      assert.equal(m.controlKeeps("SELECT", "", k), true, `select ${k}`);
      assert.equal(m.controlKeeps("INPUT", "number", k), true, `number ${k}`);
    }
    // Esc closes the aligner and Enter is Pronto from a slider or a checkbox.
    assert.equal(m.controlKeeps("INPUT", "range", "Escape"), false);
    assert.equal(m.controlKeeps("INPUT", "range", "Enter"), false);
    assert.equal(m.controlKeeps("INPUT", "checkbox", "Enter"), false);
    assert.equal(m.controlKeeps("SELECT", "", "Escape"), false);
    // A text field keeps even Esc; a button or the layer itself keeps nothing.
    assert.equal(m.controlKeeps("INPUT", "text", "Escape"), true);
    assert.equal(m.controlKeeps("BUTTON", "", "ArrowLeft"), false);
    assert.equal(m.controlKeeps("DIV", "", "ArrowLeft"), false);
  });
});

describe("Medir N casas (A13)", () => {
  test("square, linked: the cell from two intersections 12 × 8 cells apart, error divided by N", () => {
    const truth = base({ size: 64.4, sizeY: 64.4, origin: [3.1, 7.7] });
    const a = sc.fromGridSpace(truth, [2 * 64.4, 1 * 64.4]);
    const b = sc.fromGridSpace(truth, [14 * 64.4, 9 * 64.4]);
    // One pixel off on each click.
    const got = m.measured(base(), [a[0] + 1, a[1] - 1], [b[0] - 1, b[1] + 1], 12, 8, true);
    assert.ok(Math.abs(got.size - 64.4) < 0.2, `size ${got.size}`);
    assert.ok(nearPt(got.origin, [a[0] + 1, a[1] - 1], 1e-3));
  });
  test("square, unlinked: a stretched cell from N columns and M rows", () => {
    const got = m.measured(base(), [0, 0], [10 * 70, 6 * 73.5], 10, 6, false);
    assert.ok(near(got.size, 70) && near(got.sizeY, 73.5), `${got.size} × ${got.sizeY}`);
  });
  test("a turned grid measures along its own axes", () => {
    const g = base({ angle: 20 });
    const truth = { ...g, size: 50, sizeY: 50, origin: [0, 0] };
    const a = sc.fromGridSpace(truth, [0, 0]);
    const b = sc.fromGridSpace(truth, [10 * 50, 4 * 50]);
    const got = m.measured(g, a, b, 10, 4, true);
    assert.ok(near(got.size, 50, 1e-3), `size ${got.size}`);
    assert.equal(got.angle, 20);
  });
  test("hex: two centres N cells apart along a row", () => {
    const got = m.measured(base({ type: "hex-pointy" }), [100, 100], [100 + 7 * 61, 100], 7, 0, true);
    assert.ok(near(got.size, 61));
    assert.deepEqual(got.origin, [100, 100]);
  });
  test("the chips' guess counts the cells between the points on the grid now", () => {
    assert.deepEqual(m.cellsBetween(base(), [10, 20], [10 + 12 * 70 + 3, 20 + 8 * 70 - 4]), { n: 12, m: 8 });
  });
  test("no cells, or a cell out of bounds: no grid", () => {
    assert.equal(m.measured(base(), [0, 0], [100, 100], 0, 0, true), null);
    assert.equal(m.measured(base(), [0, 0], [2, 2], 1, 1, true), null);
  });
});

describe("the picture's pixels and the board's units (§2.9)", () => {
  const frame = { box: { x: 40, y: 60, width: 1024, height: 768 }, width: 2048, height: 1536 };
  test("a guess is laid on the map card scaled, and read back the same", () => {
    const guess = { type: "square", cellX: 64, cellY: 64.5, angle: 1.5, origin: [12, 30] };
    const g = m.fromPicture(guess, frame, base());
    assert.ok(near(g.size, 32) && near(g.sizeY, 32.25));
    assert.deepEqual(g.origin, [46, 75]);
    assert.equal(g.angle, 1.5);
    const back = m.toPicture(g, frame);
    assert.ok(near(back.cellX, 64) && near(back.cellY, 64.5) && nearPt(back.origin, [12, 30]));
  });
  test("a size suggestion's chip applies the cell in pixels about the pivot", () => {
    const g = m.withPictureCell(base(), frame, 100, [500, 500]);
    assert.ok(near(g.size, 50) && near(g.sizeY, 50));
  });
});

describe("handles and corners", () => {
  test("the move handle on the intersection nearest the middle, the size handle 3 cells off", () => {
    const g = base({ origin: [0, 0], size: 50, sizeY: 50 });
    const h = m.handlesOf(g, null, { x: 0, y: 0, width: 1000, height: 600 });
    assert.deepEqual(h.move, [500, 300]);
    assert.deepEqual(h.size, [650, 450]);
  });
  test("dragging the size handle sets the cell, pivoting on the move handle", () => {
    const g = base({ origin: [0, 0], size: 50, sizeY: 50 });
    const r = m.sizeDragged(g, [500, 300], [500 + 3 * 52, 300 + 3 * 52], true);
    assert.ok(near(r.size, 52));
    assert.ok(nearPt(under(r, [500, 300]), under(g, [500, 300]), 1e-4));
    const s = m.sizeDragged(g, [500, 300], [500 + 3 * 52, 300 + 3 * 55], false);
    assert.ok(near(s.size, 52) && near(s.sizeY, 55));
  });
  test("the four corners: the intersections nearest the map's corners", () => {
    const g = base({ origin: [0, 0], size: 50, sizeY: 50 });
    assert.deepEqual(m.cornerNodes(g, { x: 0, y: 0, width: 1000, height: 600 }), [[0, 0], [1000, 0], [0, 600], [1000, 600]]);
  });
});

describe("the aligner's words", () => {
  test("both languages say every key, and every reason has words", async () => {
    await esbuild.build({ entryPoints: ["src/board/gridAlignStrings.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/gridAlignStrings", outExtension: { ".js": ".mjs" }, logLevel: "error" });
    const { GRID_ALIGN_STRINGS } = await import("./.bundles/gridAlignStrings/gridAlignStrings.mjs");
    const { pt, en } = GRID_ALIGN_STRINGS;
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    for (const r of [{ kind: "uvtt" }, { kind: "name", text: "70px", checked: false }, { kind: "image", support: 0.94 }, { kind: "image", support: 0.9, confirms: "name", text: "70px" }, { kind: "gridless", text: "gridless" }, { kind: "none" }, { kind: "none", timedOut: true }, { kind: "noWorker" }, { kind: "unreadable" }]) {
      assert.ok(pt.reason(r, "pt-BR").length > 10 && en.reason(r, "en").length > 10, r.kind);
    }
    assert.match(pt.reason({ kind: "image", support: 0.94 }, "pt-BR"), /94 %/);
  });
  test("with no grid there is none to drag, and after the second click of a measure there is none to click (the VTT review of 2026-12-22)", async () => {
    const { GRID_ALIGN_STRINGS } = await import("./.bundles/gridAlignStrings/gridAlignStrings.mjs");
    const { pt, en } = GRID_ALIGN_STRINGS;
    assert.doesNotMatch(pt.readyNone + en.readyNone, /Arraste|Drag/);
    assert.match(pt.measureCount, /aplique/);
    assert.match(en.measureCount, /apply/);
  });
  test("a video map's grid is looked for in a frame of it, and the words say so (real-app retest 2026-11-22: a 1024 px video's map had no grid drawn)", async () => {
    const { GRID_ALIGN_STRINGS } = await import("./.bundles/gridAlignStrings/gridAlignStrings.mjs");
    const { pt, en } = GRID_ALIGN_STRINGS;
    assert.equal(pt.reason({ kind: "none" }, "pt-BR", true), "Nenhuma grade achada no quadro do vídeo: meça N casas.");
    assert.equal(en.reason({ kind: "none" }, "en", true), "No grid found in the video's frame: measure N cells.");
    assert.equal(pt.reason({ kind: "unreadable" }, "pt-BR", true), "Nenhum quadro do vídeo do mapa pôde ser lido: meça N casas.");
    assert.equal(en.reason({ kind: "unreadable" }, "en", true), "No frame of the map's video could be read: measure N cells.");
    // A picture's words stay.
    assert.equal(pt.reason({ kind: "none" }, "pt-BR"), "Nenhuma grade achada na imagem: meça N casas.");
    // The aligner reads a video map as its still frame and says it is a video.
    const hook = readFileSync(new URL("../src/board/useGridAlign.tsx", import.meta.url), "utf8");
    assert.match(hook, /isVideoFile\(file\) \? frameBlob\(/);
    assert.match(hook, /gs\.reason\(g\.reason, host\.lang, isVideoFile\(/);
    assert.match(hook, /gs\.reason\(\{ kind: "unreadable" \}, host\.lang, isVideoFile\(/);
  });
});
