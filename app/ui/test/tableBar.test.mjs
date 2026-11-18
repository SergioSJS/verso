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
