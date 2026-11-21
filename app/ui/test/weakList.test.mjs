// The notes whose column follows the settings (leaves/note/head.ts) are
// held so that none is kept alive by it (Fable 2026-11-21 sound-web I7: a
// module-level Set kept every note opened in a session, its sheet and its
// editor, after its tab closed).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/leaves/note/weakList.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/weakList", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { WeakList } = await import("./.bundles/weakList/weakList.mjs");
v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc");

test("added once however often, walked while kept, dropped when not", () => {
  const l = new WeakList();
  const a = { on: true };
  const b = { on: false };
  l.add(a);
  l.add(a);
  l.add(b);
  assert.equal(l.size, 2);
  const seen = [];
  l.each((v) => v.on, (v) => seen.push(v));
  assert.deepEqual(seen, [a]);
  assert.equal(l.size, 1, "the one not kept left");
  l.add(b);
  assert.equal(l.size, 2, "back on the page: back in the list");
  l.delete(a);
  assert.equal(l.size, 1);
});

test("a note nobody else holds is collected, and its entry leaves", async () => {
  const l = new WeakList();
  (() => {
    for (let i = 0; i < 50; i++) l.add({ sheet: new Array(1000).fill(i) });
  })();
  assert.equal(l.size, 50);
  await new Promise((r) => setTimeout(r, 0));
  gc();
  await new Promise((r) => setTimeout(r, 0));
  let walked = 0;
  l.each(() => true, () => walked++);
  assert.equal(walked, 0, "none kept alive");
  assert.equal(l.size, 0);
});

test("head.ts holds its notes in a WeakList, never a Set", () => {
  const src = readFileSync(new URL("../src/leaves/note/head.ts", import.meta.url), "utf8");
  assert.match(src, /const shown = new WeakList<Sheeted>\(\);/);
  assert.doesNotMatch(src, /new Set<Sheeted>/);
});
