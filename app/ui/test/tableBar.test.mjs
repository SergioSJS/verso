// The table bar's order and its tools (the maintainer, 2026-11-18: icons
// only, grouped; the tools one at a time), and the board's pinch through a
// tool's layer, the parts with no DOM: the groups always in the order mode,
// tools, switches, session; a short row keeps the first icons and puts the
// rest behind ⋯ in the same order, never the mode; a divider where a group
// starts; opening a tool closes every other one; a pinch keeps the board
// point under the fingers and is held to Excalidraw's zoom range.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/barModel.ts", "src/board/boardNav.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tableBar",
  outExtension: { ".js": ".mjs" },
  external: ["@excalidraw/excalidraw"],
  logLevel: "error",
});
const m = await import("./.bundles/tableBar/barModel.mjs");
const nav = await import("./.bundles/tableBar/boardNav.mjs");

const e = (id, group) => ({ id, group, label: id, run: () => undefined, testId: id });
// Given out of order, as a caller might push them.
const ALL = [e("bring", "session"), e("ruler", "tools"), e("play", "mode"), e("pause", "toggles"), e("walls", "tools"), e("prepare", "mode"), e("seen", "toggles"), e("window", "session")];

describe("the table bar's order", () => {
  test("groups in the order mode, tools, switches, session; within a group as given", () => {
    assert.deepEqual(m.ordered(ALL).map((x) => x.id), ["play", "prepare", "ruler", "walls", "pause", "seen", "bring", "window"]);
  });
  test("a short row keeps the first icons; the rest go behind ⋯ in the same order", () => {
    const { row, rest } = m.split(ALL, 5);
    assert.deepEqual(row.map((x) => x.id), ["play", "prepare", "ruler", "walls", "pause"]);
    assert.deepEqual(rest.map((x) => x.id), ["seen", "bring", "window"]);
    assert.deepEqual(m.split(ALL, Infinity).rest, []);
  });
  test("the mode is never put away", () => {
    assert.deepEqual(m.split(ALL, 0).row.map((x) => x.id), ["play", "prepare"]);
    assert.deepEqual(m.split(ALL, 1).row.map((x) => x.id), ["play", "prepare"]);
  });
  test("a divider before each group that follows another", () => {
    assert.deepEqual([...m.dividers(m.ordered(ALL))], ["ruler", "pause", "bring"]);
    assert.deepEqual([...m.dividers([e("a", "tools"), e("b", "tools")])], []);
  });
  test("an icon put away becomes an item with its name and state", () => {
    const it = m.asItem({ ...e("seen", "toggles"), pressed: true, desc: "d" });
    assert.equal(it.label, "seen");
    assert.equal(it.pressed, true);
    assert.equal(it.testId, "seen");
  });
});

describe("the tools one at a time", () => {
  test("opening one closes every other one", () => {
    assert.deepEqual(m.toClose({ ruler: true, walls: false, fog: false }, { ruler: true, walls: true, fog: false }), ["ruler"]);
    assert.deepEqual(m.toClose({ ruler: false, walls: true, fog: false }, { ruler: false, walls: true, fog: true }), ["walls"]);
  });
  test("closing one, or nothing new, closes nothing", () => {
    assert.deepEqual(m.toClose({ ruler: true, walls: false }, { ruler: false, walls: false }), []);
    assert.deepEqual(m.toClose({ ruler: true }, { ruler: true }), []);
    assert.deepEqual(m.toClose({}, {}), []);
  });
  test("several opened at once: the last in order stays", () => {
    assert.deepEqual(m.toClose({}, { ruler: true, walls: true, grid: true }), ["ruler", "walls"]);
  });
});

describe("a pinch through a tool's layer", () => {
  test("spreading the fingers twice as far doubles the zoom about their middle", () => {
    const start = { zoom: 1, scrollX: 0, scrollY: 0 };
    const v = nav.pinchView(start, { x: 100, y: 100, d: 100 }, { x: 100, y: 100, d: 200 });
    assert.equal(v.zoom, 2);
    // The board point under the middle (100, 100) stays under it.
    assert.equal((100 / v.zoom) - v.scrollX, 100);
    assert.equal((100 / v.zoom) - v.scrollY, 100);
  });
  test("moving the middle pans; the zoom stays inside Excalidraw's range", () => {
    const start = { zoom: 0.5, scrollX: 10, scrollY: -20 };
    const pan = nav.pinchView(start, { x: 50, y: 50, d: 80 }, { x: 80, y: 30, d: 80 });
    assert.equal(pan.zoom, 0.5);
    assert.equal(80 / 0.5 - pan.scrollX, 50 / 0.5 - start.scrollX);
    assert.equal(nav.pinchView(start, { x: 0, y: 0, d: 100 }, { x: 0, y: 0, d: 1 }).zoom, 0.1);
    assert.equal(nav.pinchView({ zoom: 20, scrollX: 0, scrollY: 0 }, { x: 0, y: 0, d: 10 }, { x: 0, y: 0, d: 100 }).zoom, 30);
  });
});

describe("the wheel through a tool's layer zooms, as in Play", () => {
  const w = (deltaY, more = {}) => nav.wheelFactor({ deltaY, deltaMode: 0, ctrlKey: false, metaKey: false, ...more });
  test("up zooms in, down zooms out, by Play's rate", () => {
    assert.ok(w(-100) > 1 && w(100) < 1);
    assert.equal(w(-100), Math.exp(0.16));
    assert.equal(w(0), 1);
  });
  test("Ctrl or ⌘ (a trackpad's pinch) by the finer steps; lines and pages counted in pixels", () => {
    assert.equal(w(-10, { ctrlKey: true }), Math.exp(0.1));
    assert.equal(w(-10, { metaKey: true }), Math.exp(0.1));
    assert.equal(w(-3, { deltaMode: 1 }), w(-48));
    assert.equal(w(-1, { deltaMode: 2 }), w(-400));
  });
  test("one event zooms at most one notch of the wheel, Ctrl or ⌘ held or not (a notch with Ctrl was 3.3×)", () => {
    const notch = Math.exp(120 * 0.0016);
    assert.equal(w(-120), notch);
    assert.equal(w(-120, { ctrlKey: true }), notch);
    assert.equal(w(-120, { metaKey: true }), notch);
    assert.ok(Math.abs(w(120, { ctrlKey: true }) - 1 / notch) < 1e-12);
    assert.equal(w(-1, { deltaMode: 2, ctrlKey: true }), notch);
    assert.ok(notch < 1.25);
    // A trackpad's pinch, many small events: as fine as before.
    assert.equal(w(-4, { ctrlKey: true }), Math.exp(0.04));
  });
  test("the board's point under the pointer stays under it", () => {
    const start = { zoom: 1, scrollX: -30, scrollY: 40 };
    const at = { x: 220, y: 140 };
    const v = nav.pinchView(start, { ...at, d: 1 }, { ...at, d: w(-200) });
    assert.ok(v.zoom > 1);
    assert.ok(Math.abs((at.x / v.zoom - v.scrollX) - (at.x / start.zoom - start.scrollX)) < 1e-9);
    assert.ok(Math.abs((at.y / v.zoom - v.scrollY) - (at.y / start.zoom - start.scrollY)) < 1e-9);
  });
});

// The wheel on Play's stage and over the table's tools (decided 2026-11-18
// by the maintainer, "como Figma"): a trackpad's two fingers pan, a pinch
// (Ctrl with the wheel, as macOS sends it), Ctrl or ⌘ and a mouse's wheel
// zoom about the pointer. Event sequences as the browsers send them, written
// after their documented fields (no device recording in this repository):
// WebKit and Chromium give a trackpad's `wheelDeltaY` as −3 × `deltaY` and
// a wheel's as a multiple of 120 a notch; Firefox's wheel counts lines.
describe("what a wheel does: a trackpad pans, a pinch and a mouse zoom", () => {
  const ev = (o) => ({ deltaX: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...o });
  const SEQ = {
    // Two fingers down a MacBook's trackpad, Safari and Chromium: small
    // steps, slowing (the inertia's tail).
    trackpadWebKit: [4, 10, 18, 22, 15, 9, 4, 2, 1].map((d) => ev({ deltaY: d, wheelDeltaY: -3 * d })),
    // Two fingers sideways and down at once.
    trackpadDiagonal: [ev({ deltaX: 6, deltaY: 3, wheelDeltaX: -18, wheelDeltaY: -9 }), ev({ deltaX: 12, deltaY: 0, wheelDeltaX: -36, wheelDeltaY: 0 })],
    // Firefox on a trackpad: pixels with a fraction, no older field.
    trackpadFirefox: [1.5, 3.25, 7.75, 2.5].map((d) => ev({ deltaY: d })),
    // A pinch: Ctrl set by the system, fractional steps.
    pinch: [-1.2, -3.4, -2.1, 1.7].map((d) => ev({ deltaY: d, ctrlKey: true, wheelDeltaY: Math.round(-3 * d) })),
    // A mouse's wheel: Chromium (100 px a notch, 120 the older field),
    // Safari (a notch of 120 in the older field), Firefox (3 lines).
    mouseChromium: [100, 100, -100].map((d) => ev({ deltaY: d, wheelDeltaY: -1.2 * d })),
    mouseSafari: [ev({ deltaY: 4.000244140625, wheelDeltaY: -120 }), ev({ deltaY: -8.00048828125, wheelDeltaY: 240 })],
    mouseFirefox: [3, 3].map((d) => ev({ deltaY: d, deltaMode: 1 })),
    // ⌘ (or Ctrl) with a mouse's wheel.
    mouseMeta: [ev({ deltaY: 100, wheelDeltaY: -120, metaKey: true })],
  };
  const start = { zoom: 2, scrollX: -100, scrollY: -50 };
  const run = (seq) => seq.reduce((c, e) => nav.wheelView(c, e, 300, 200, 0.02, 16), start);
  test("a trackpad's two fingers pan by what they moved, the zoom kept", () => {
    for (const name of ["trackpadWebKit", "trackpadDiagonal", "trackpadFirefox"]) {
      const seq = SEQ[name];
      for (const e of seq) assert.equal(nav.fromTrackpad(e), true, name);
      const v = run(seq);
      assert.equal(v.zoom, start.zoom, name);
      const dx = seq.reduce((s, e) => s + e.deltaX, 0);
      const dy = seq.reduce((s, e) => s + e.deltaY, 0);
      assert.ok(Math.abs(v.scrollX - (start.scrollX - dx / start.zoom)) < 1e-9, name);
      assert.ok(Math.abs(v.scrollY - (start.scrollY - dy / start.zoom)) < 1e-9, name);
    }
  });
  test("a pinch, a mouse's wheel and ⌘ or Ctrl zoom about the pointer", () => {
    for (const name of ["pinch", "mouseChromium", "mouseSafari", "mouseFirefox", "mouseMeta"]) {
      if (!name.startsWith("pinch") && name !== "mouseMeta") for (const e of SEQ[name]) assert.equal(nav.fromTrackpad(e), false, name);
      const v = run(SEQ[name]);
      assert.notEqual(v.zoom, start.zoom, name);
      // The board point under the pointer (300, 200) stays under it.
      assert.ok(Math.abs(300 / v.zoom - v.scrollX - (300 / start.zoom - start.scrollX)) < 1e-9, name);
      assert.ok(Math.abs(200 / v.zoom - v.scrollY - (200 / start.zoom - start.scrollY)) < 1e-9, name);
    }
  });
  test("a zoom is held to the range given", () => {
    const far = Array.from({ length: 60 }, () => ev({ deltaY: -100, wheelDeltaY: 120 }));
    assert.equal(far.reduce((c, e) => nav.wheelView(c, e, 0, 0, 0.1, 30), start).zoom, 30);
  });
});
