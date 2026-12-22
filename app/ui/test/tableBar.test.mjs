// The table bar's order and its tools (the maintainer, 2026-11-18: icons
// only, grouped; the tools one at a time), and the board's pinch through a
// tool's layer, the parts with no DOM: the groups always in the order
// switches, session (the modes and their tools are the rail's since Jogar
// went, ADR 0124 R7); a short row keeps the first icons and puts the
// rest behind ⋯ in the same order; a divider where a group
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
const ALL = [e("bring", "session"), e("fogMode", "toggles"), e("undo", "session"), e("pause", "toggles"), e("seen", "toggles"), e("window", "session")];

describe("the table bar's order", () => {
  test("groups in the order switches, session; within a group as given", () => {
    assert.deepEqual(m.ordered(ALL).map((x) => x.id), ["fogMode", "pause", "seen", "bring", "undo", "window"]);
  });
  test("a short row keeps the first icons; the rest go behind ⋯ in the same order", () => {
    const { row, rest } = m.split(ALL, 4);
    assert.deepEqual(row.map((x) => x.id), ["fogMode", "pause", "seen", "bring"]);
    assert.deepEqual(rest.map((x) => x.id), ["undo", "window"]);
    assert.deepEqual(m.split(ALL, Infinity).rest, []);
    assert.deepEqual(m.split(ALL, 0).row, []);
  });
  test("a divider before each group that follows another", () => {
    assert.deepEqual([...m.dividers(m.ordered(ALL))], ["bring"]);
    assert.deepEqual([...m.dividers([e("a", "session"), e("b", "session")])], []);
  });
  test("an icon put away becomes an item with its name and state", () => {
    const it = m.asItem({ ...e("seen", "toggles"), pressed: true, desc: "d" });
    assert.equal(it.label, "seen");
    assert.equal(it.pressed, true);
    assert.equal(it.testId, "seen");
  });
  // 2026-12-22: a paused scene's ⋯ still read "Pausar a cena".
  test("where its words are read, a switch that says what a press does now has those words, and no pressed look", () => {
    const it = m.asItem({ ...e("pause", "toggles"), pressed: true, inMenu: { label: "Continuar a cena", d: "M0" } });
    assert.deepEqual([it.label, it.d, it.pressed], ["Continuar a cena", "M0", undefined]);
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
// zoom about the pointer. Event sequences as the browsers send them: a notch
// is a multiple of 120 in the older `wheelDeltaY` (Chromium's 100 pixels,
// WebKit's lines of 40), a trackpad's stroke is not; Firefox's wheel counts
// lines. The Mac's web view (WKWebView) events were read back from a probe
// window on 2026-11-19 (~/.cache/verso-kit/mac-mouse/wheellog), posted as
// the Mac's own wheel events: 3 lines `deltaY` −120 `wheelDeltaY` 360; a
// slow notch (0.1 line) −3.9996337890625 and 11; 10 trackpad pixels −10 and
// 30. WebKit gives `wheelDeltaY` as −3 × `deltaY` for every device.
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
    // The Mac's app: 10 pixels of a trackpad, as read back.
    trackpadWKWebView: [ev({ deltaY: -10, wheelDeltaY: 30 }), ev({ deltaY: -10, wheelDeltaY: 30 })],
    // A pinch: Ctrl set by the system, fractional steps.
    pinch: [-1.2, -3.4, -2.1, 1.7].map((d) => ev({ deltaY: d, ctrlKey: true, wheelDeltaY: Math.round(-3 * d) })),
    // A mouse's wheel: Chromium (100 px a notch, 120 the older field),
    // Safari (a notch of 120 in the older field), Firefox (3 lines).
    mouseChromium: [100, 100, -100].map((d) => ev({ deltaY: d, wheelDeltaY: -1.2 * d })),
    mouseSafari: [ev({ deltaY: 4.000244140625, wheelDeltaY: -120 }), ev({ deltaY: -8.00048828125, wheelDeltaY: 240 })],
    // The Mac's app: a mouse's notch of 3 lines, twice (the UX review of
    // 2026-11-19 saw it pan).
    mouseWKWebView: [ev({ deltaY: -120, wheelDeltaY: 360 }), ev({ deltaY: -120, wheelDeltaY: 360 })],
    // Chromium's notch at a quarter (1 line of Windows' 3) and WebKitGTK's
    // line step (40 pixels a notch).
    mouseWindowsLine: [ev({ deltaY: 33, wheelDeltaY: -120 })],
    mouseWebKitGTK: [ev({ deltaY: 40, wheelDeltaY: -120 }), ev({ deltaY: 80, wheelDeltaY: -240 })],
    mouseFirefox: [3, 3].map((d) => ev({ deltaY: d, deltaMode: 1 })),
    // ⌘ (or Ctrl) with a mouse's wheel.
    mouseMeta: [ev({ deltaY: 100, wheelDeltaY: -120, metaKey: true })],
  };
  const start = { zoom: 2, scrollX: -100, scrollY: -50 };
  const run = (seq) => seq.reduce((c, e) => nav.wheelView(c, e, 300, 200, 0.02, 16), start);
  test("a trackpad's two fingers pan by what they moved, the zoom kept", () => {
    for (const name of ["trackpadWebKit", "trackpadDiagonal", "trackpadFirefox", "trackpadWKWebView"]) {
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
    for (const name of ["pinch", "mouseChromium", "mouseSafari", "mouseWKWebView", "mouseWindowsLine", "mouseWebKitGTK", "mouseFirefox", "mouseMeta"]) {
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
  test("who turned the wheel, when told, decides over the event's look", () => {
    // The Mac's slow notch looks like fingers by its fields alone.
    const slow = ev({ deltaY: -3.9996337890625, wheelDeltaY: 11 });
    assert.equal(nav.fromTrackpad(slow), true);
    assert.notEqual(nav.wheelView(start, slow, 300, 200, 0.02, 16, false).zoom, start.zoom);
    const notch = SEQ.mouseWKWebView[0];
    const panned = nav.wheelView(start, notch, 300, 200, 0.02, 16, true);
    assert.equal(panned.zoom, start.zoom);
    assert.ok(Math.abs(panned.scrollY - (start.scrollY + 120 / start.zoom)) < 1e-9);
  });
});

// Who turns the wheel, gesture by gesture (`wheelSense`): the Mac's system
// says (app/src-tauri/src/wheel.rs, `NSEvent.hasPreciseScrollingDeltas`),
// asked once a gesture, its first events held until it answers; else its
// last answer; else the gesture's look, fingers once it looked like them.
describe("who turns the wheel: the system's answer, then the look", () => {
  const ev = (o) => ({ deltaX: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...o });
  const slow = ev({ deltaY: -3.9996337890625, wheelDeltaY: 11 });
  const lines = ev({ deltaY: -120, wheelDeltaY: 360 });
  const pixels = ev({ deltaY: -10, wheelDeltaY: 30 });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  /** A sense with a clock and timers of the test's own, and an ask that answers when told. */
  function rig(answers) {
    let t = 0;
    const timers = [];
    const asked = [];
    const ask = answers === null ? null : () => {
      const a = answers.shift();
      asked.push(a);
      if (a instanceof Error) throw a;
      return a === "never" ? new Promise(() => undefined) : Promise.resolve(a);
    };
    const sense = nav.makeWheelSense(ask, () => t, (f, ms) => timers.push({ f, ms }));
    const acts = [];
    return {
      sense, asked, acts, timers,
      at: (ms) => void (t = ms),
      wheel: (e) => sense.sense(e, (pad) => acts.push(pad)),
    };
  }
  test("the Mac's notch zooms when the system says a wheel, its gesture's events held until then", async () => {
    const r = rig([false]);
    r.wheel(slow);
    r.at(30);
    r.wheel(slow);
    assert.deepEqual(r.acts, [], "held until the answer");
    await tick();
    assert.deepEqual(r.acts, [false, false]);
    r.at(60);
    r.wheel(slow);
    assert.deepEqual(r.acts, [false, false, false], "the gesture's answer, at once");
    assert.equal(r.asked.length, 1, "asked once a gesture");
  });
  test("the exact notch the UX review saw pans only when the system says precise deltas (a Magic Mouse)", async () => {
    const r = rig([true, false]);
    r.wheel(lines);
    await tick();
    r.at(1000);
    r.wheel(lines);
    await tick();
    assert.deepEqual(r.acts, [true, false]);
    assert.equal(r.asked.length, 2, "a pause starts a new gesture, asked again");
  });
  test("the system could not tell at the gesture's start: asked again at its next events, a few times", async () => {
    const r = rig([null, false]);
    r.wheel(lines);
    await tick();
    r.at(20);
    r.wheel(slow);
    assert.deepEqual(r.acts, [false, true], "the look meanwhile, not held");
    await tick();
    r.at(40);
    r.wheel(slow);
    assert.deepEqual(r.acts, [false, true, false], "the answer from then on");
    assert.equal(r.asked.length, 2);
    const q = rig([null, null, null, null, null, null]);
    for (let i = 0; i < 8; i++) {
      q.at(i * 20);
      q.wheel(pixels);
      await tick();
    }
    assert.equal(q.asked.length, 4, "no more than a few times a gesture");
  });
  test("no answer from the system: its last one, else the look", async () => {
    const r = rig([null, false, null]);
    r.wheel(pixels);
    await tick();
    r.at(1000);
    r.wheel(slow);
    await tick();
    r.at(2000);
    r.wheel(pixels);
    await tick();
    assert.deepEqual(r.acts, [true, false, false]);
  });
  test("an ask that never answers lets the gesture go at the wait's end, by the look", async () => {
    const r = rig(["never"]);
    r.wheel(lines);
    await tick();
    assert.deepEqual(r.acts, []);
    assert.equal(r.timers[0].ms, nav.ASK_WAIT);
    r.timers[0].f();
    assert.deepEqual(r.acts, [false]);
    r.timers[0].f();
    assert.deepEqual(r.acts, [false], "released once");
  });
  test("an ask that throws counts as no answer", async () => {
    const r = rig([new Error("not allowed")]);
    r.wheel(pixels);
    await tick();
    assert.deepEqual(r.acts, [true]);
  });
  test("with no system to ask, a gesture that looked like fingers stays fingers", () => {
    const r = rig(null);
    r.wheel(pixels);
    r.at(20);
    r.wheel(ev({ deltaY: -40, wheelDeltaY: 120 }));
    assert.deepEqual(r.acts, [true, true]);
    r.at(500);
    r.wheel(lines);
    assert.deepEqual(r.acts, [true, true, false], "a new gesture looks again");
  });
  test("a pinch, Ctrl or ⌘ zooms at once, never asking", () => {
    const r = rig([]);
    r.wheel(ev({ deltaY: -1.2, ctrlKey: true }));
    r.wheel(ev({ deltaY: -100, metaKey: true }));
    assert.deepEqual(r.acts, [false, false]);
    assert.equal(r.asked.length, 0);
  });
});

// The gate of 2026-11-19 (I1): a slow notch of a mouse's wheel zoomed
// 0.64 % (ten notches +6.6 %), its delta read as pixels. When the system
// says a notched wheel turned it, a notch is a fixed step of about 10 %,
// scaled by the notches in the event (40 pixels a line in the Mac's web
// view, a slow notch a tenth of one: still one notch), about the pointer;
// a trackpad's fingers pan and a pinch, Ctrl or ⌘ zooms as before.
describe("a notched wheel the system names zooms a fixed step a notch", () => {
  const ev = (o) => ({ deltaX: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...o });
  // As read back from the Mac's web view (wheel.rs's probe, 2026-11-19).
  const slow = ev({ deltaY: -3.9996337890625, wheelDeltaY: 11 });
  const slowDown = ev({ deltaY: 3.9996337890625, wheelDeltaY: -11 });
  const lines = ev({ deltaY: -120, wheelDeltaY: 360 });
  const start = { zoom: 0.4968, scrollX: -100, scrollY: -50 };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, b), `${what}: ${a} is not ${b}`);
  test("ten slow notches zoom ten steps; one down a step back", () => {
    const ten = Array.from({ length: 10 }, () => slow).reduce((c, e) => nav.wheelView(c, e, 300, 200, 0.02, 30, false, true), start);
    near(ten.zoom, start.zoom * nav.NOTCH_STEP ** 10, "ten notches");
    assert.ok(ten.zoom / start.zoom > 2.4, `ten notches ${(100 * (ten.zoom / start.zoom - 1)).toFixed(1)} %`);
    near(nav.wheelView(start, slowDown, 300, 200, 0.02, 30, false, true).zoom, start.zoom / nav.NOTCH_STEP, "one down");
    assert.ok(nav.NOTCH_STEP >= 1.08 && nav.NOTCH_STEP <= 1.12);
  });
  test("an event of three lines is three notches; a flick is held to a few", () => {
    near(nav.wheelView(start, lines, 300, 200, 0.02, 30, false, true).zoom, start.zoom * nav.NOTCH_STEP ** 3, "three lines");
    const flick = ev({ deltaY: -4000, wheelDeltaY: 12000 });
    near(nav.wheelView(start, flick, 300, 200, 0.02, 30, false, true).zoom, start.zoom * nav.NOTCH_STEP ** nav.NOTCHES_MOST, "a flick");
  });
  test("about the pointer: the board's point under it stays under it", () => {
    const v = nav.wheelView(start, slow, 300, 200, 0.02, 30, false, true);
    near(300 / v.zoom - v.scrollX, 300 / start.zoom - start.scrollX, "x");
    near(200 / v.zoom - v.scrollY, 200 / start.zoom - start.scrollY, "y");
  });
  test("a trackpad's fingers, a pinch, Ctrl or ⌘, and a wheel no system named, as before", () => {
    const pixels = ev({ deltaY: -10, wheelDeltaY: 30 });
    assert.deepEqual(nav.wheelView(start, pixels, 300, 200, 0.02, 30, true, false), nav.wheelView(start, pixels, 300, 200, 0.02, 30, true));
    const pinch = ev({ deltaY: -1.2, ctrlKey: true });
    assert.equal(nav.wheelView(start, pinch, 300, 200, 0.02, 30, false, true).zoom, nav.wheelView(start, pinch, 300, 200, 0.02, 30, false).zoom);
    const meta = ev({ deltaY: -100, metaKey: true });
    assert.equal(nav.wheelView(start, meta, 300, 200, 0.02, 30, false, true).zoom, nav.wheelView(start, meta, 300, 200, 0.02, 30, false).zoom);
    near(nav.wheelView(start, slow, 300, 200, 0.02, 30, false).zoom, start.zoom * nav.wheelFactor(slow), "no system's word");
  });
  test("the sense tells whether the system named the wheel", async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const told = [];
    const answers = [false, null];
    let t = 0;
    const s = nav.makeWheelSense(() => Promise.resolve(answers.shift()), () => t, () => undefined);
    s.sense(slow, (pad, named) => told.push([pad, named]));
    await tick();
    t = 1000;
    s.sense(lines, (pad, named) => told.push([pad, named]));
    await tick();
    assert.deepEqual(told, [[false, true], [false, true]], "its answer, then its last answer");
    const none = nav.makeWheelSense(null, () => 0, () => undefined);
    none.sense(lines, (pad, named) => told.push([pad, named]));
    assert.deepEqual(told.at(-1), [false, false], "no system: the look");
  });
});
