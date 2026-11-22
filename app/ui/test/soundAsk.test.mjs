// The sound picker's guard against the ghost click (table/sound/ask.ts):
// a finger's tap that opened the dialog ends in a click sent after it is
// up, which must not choose the item under the finger; any other click
// counts, a click made by VoiceOver, Switch Control or voice control too,
// which has no pointer press before it (Fable 2026-11-22 ui M10).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/table/sound/ask.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/soundAsk.test-bundle.mjs",
  logLevel: "error",
});
const { clickCounts, GHOST_MS } = await import("./.bundles/soundAsk.test-bundle.mjs");

test("a click right after the dialog opened, with no press in it, is the ghost and is ignored", () => {
  assert.equal(clickCounts({ detail: 1 }, false, 50), false);
  assert.equal(clickCounts({ detail: 1 }, false, GHOST_MS - 1), false);
});

test("the keyboard's click, a press begun in the dialog, or any click once the moment passed, counts", () => {
  assert.equal(clickCounts({ detail: 0 }, false, 10), true, "the keyboard's");
  assert.equal(clickCounts({ detail: 1 }, true, 10), true, "a press in the dialog");
  // An assistive click: a count of 1, no pointer press before it.
  assert.equal(clickCounts({ detail: 1 }, false, GHOST_MS + 1), true, "an assistive click later on");
});
