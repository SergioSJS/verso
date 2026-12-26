// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A connection lost around a time out of sight is said only if it lasts
// (notify/backSoon.ts, 2026-12-23).

import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const doc = new EventTarget();
doc.visibilityState = "visible";
globalThis.document = doc;
const see = (to) => {
  doc.visibilityState = to;
  doc.dispatchEvent(new Event("visibilitychange"));
};
mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
const src = readFileSync(new URL("../src/notify/backSoon.ts", import.meta.url), "utf8");
const { code } = await esbuild.transform(src, { loader: "ts", format: "esm" });
const { GRACE_MS, JUST_BACK_MS, mended, sayUnlessMended } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const tick = (ms) => mock.timers.tick(ms);

test("in front of the person: said at once", () => {
  let n = 0;
  sayUnlessMended("a", () => n++);
  assert.equal(n, 1);
});

test("out of sight or just back: not said when it mends, said when it lasts, with the newest words, no later", () => {
  const said = [];
  see("hidden");
  see("visible");
  sayUnlessMended("a", () => said.push("first"));
  tick(GRACE_MS - 1);
  mended("a");
  tick(60_000);
  assert.deepEqual(said, []);
  see("hidden");
  sayUnlessMended("a", () => said.push("dropped"));
  tick(4000);
  sayUnlessMended("a", () => said.push("out of reach"));
  tick(GRACE_MS - 4000);
  assert.deepEqual(said, ["out of reach"]);
  see("visible");
});

test("the wait starts again as the window is seen, and one left behind is told all the same", () => {
  let n = 0;
  see("hidden");
  sayUnlessMended("a", () => n++);
  tick(3000);
  see("visible");
  tick(GRACE_MS - 3000);
  assert.equal(n, 0, "she has only just come back");
  tick(3000);
  assert.equal(n, 1);
  see("hidden");
  sayUnlessMended("b", () => n++);
  tick(GRACE_MS);
  assert.equal(n, 2);
  see("visible");
  tick(JUST_BACK_MS);
  sayUnlessMended("a", () => n++);
  assert.equal(n, 3, "long back: at once");
});
