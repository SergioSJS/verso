// A field that writes once, when its edit is done (commitBind.ts; Fable
// 2026-11-21 board-ui I4 and sound-web I6): a slider dragged through sixty
// values, a colour picker walked through its shades, a number typed digit
// by digit — each one write, one step of the board's history, one call to
// the table; a number that does not read writes nothing and the field
// shows the record's value again; a live preview is paced. Also: the light
// balloon and the Som editor use it for every slider, picker and number.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import { Window } from "happy-dom";

await esbuild.build({ entryPoints: ["src/board/commitBind.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/commitField", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const cb = await import("./.bundles/commitField/commitBind.mjs");

const win = new Window({ url: "https://verso.test/" });
const doc = win.document;
const field = (type, value) => {
  const el = doc.createElement("input");
  el.type = type;
  el.value = value;
  doc.body.appendChild(el);
  return el;
};
const type = (el, v) => {
  el.value = v;
  el.dispatchEvent(new win.Event("input", { bubbles: true }));
};
const done = (el) => el.dispatchEvent(new win.Event("change", { bubbles: true }));

describe("a field writes once per finished edit", () => {
  test("a slider dragged from 100 to 40: sixty inputs, one write, at the end", () => {
    const el = field("range", "100");
    const wrote = [];
    const b = cb.bindCommit(el, { parse: cb.numberAtLeast(0), commit: (v) => wrote.push(v), valueText: (r) => `${r} %` });
    for (let v = 99; v >= 40; v--) type(el, String(v));
    assert.deepEqual(wrote, [], "nothing while dragged");
    assert.equal(el.getAttribute("aria-valuetext"), "40 %", "the value said follows the thumb");
    done(el);
    assert.deepEqual(wrote, [40]);
    done(el);
    assert.deepEqual(wrote, [40], "the same value again is no new step");
    b.dispose();
  });
  test("a colour walked through its shades: one write when the picker closes", () => {
    const el = field("color", "#d97706");
    const wrote = [];
    cb.bindCommit(el, { parse: cb.colourOf, commit: (v) => wrote.push(v) });
    for (const c of ["#aa0000", "#bb0000", "#cc0000", "#dd1100"]) type(el, c);
    done(el);
    assert.deepEqual(wrote, ["#dd1100"]);
  });
  test("a radius typed as 12: never 0 between two digits, one write", () => {
    const el = field("number", "6");
    const wrote = [];
    cb.bindCommit(el, { parse: cb.numberAtLeast(0), commit: (v) => wrote.push(v) });
    type(el, "");
    type(el, "1");
    type(el, "12");
    done(el);
    assert.deepEqual(wrote, [12]);
  });
  test("a number that does not read writes nothing, and the field shows the record's again", () => {
    const el = field("number", "6");
    const wrote = [];
    cb.bindCommit(el, { parse: cb.numberAtLeast(0), commit: (v) => wrote.push(v) });
    type(el, "");
    done(el);
    assert.deepEqual(wrote, []);
    assert.equal(el.value, "6");
    type(el, "-3");
    el.dispatchEvent(new win.Event("blur"));
    assert.equal(el.value, "6", "left without a change told: back too");
  });
  test("the record's value is shown unless the field is being edited", () => {
    const el = field("range", "50");
    const b = cb.bindCommit(el, { parse: cb.numberAtLeast(0), commit: () => {} });
    b.show("70");
    assert.equal(el.value, "70", "another window changed it: shown");
    type(el, "20");
    b.show("80");
    assert.equal(el.value, "20", "never under the thumb while dragged");
  });
  test("a live preview is paced, and the last value always reaches it", async () => {
    const el = field("range", "0");
    const seen = [];
    const b = cb.bindCommit(el, { parse: cb.numberAtLeast(0), commit: () => {}, live: (v) => seen.push(v), liveMs: 40 });
    for (let v = 1; v <= 30; v++) type(el, String(v));
    assert.ok(seen.length <= 2, `paced: ${seen.length}`);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(seen.at(-1), 30, "the last one comes");
    b.dispose();
  });
});

describe("the light balloon and the Som editor write on commit", () => {
  const strip = (f) => readFileSync(new URL(`../src/board/${f}`, import.meta.url), "utf8");
  for (const f of ["lightLayer.tsx", "soundLayer.tsx"])
    test(f, () => {
      const src = strip(f);
      assert.doesNotMatch(src, /<input type="(range|color|number)"/, "no slider, picker or number field writes per input event");
      assert.match(src, /<CommitInput/);
    });
});
