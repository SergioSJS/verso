// When a player's window asks what she hears (the real-app retest of
// 2026-11-22: it asked every two seconds all session long): after a change
// of the board at most once a second, otherwise every ten seconds.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/table/sound/hearPace.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/hearPace", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const p = await import("./.bundles/hearPace/hearPace.mjs");

test("a change of the board asks at once, or a second after the last ask", () => {
  assert.equal(p.hearWait(10000, 0), 0);
  assert.equal(p.hearWait(10000, 9600), 600);
  assert.equal(p.hearWait(10000, 10000), p.HEAR_AFTER_CHANGE_MS);
});

test("with nothing changed the window asks every ten seconds, not every two", () => {
  assert.equal(p.HEAR_EVERY_MS, 10000);
  assert.equal(p.hearDue(2000, 0), false, "two seconds after an ask: not yet");
  assert.equal(p.hearDue(9999, 0), false);
  assert.equal(p.hearDue(10000, 0), true);
});
