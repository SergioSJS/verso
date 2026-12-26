// Every unit test file is run by `npm test`. The runner names its files one
// by one (package.json's "test" script), so a new file that is not added
// there is never run, and 18 were found that way on 2026-11-24 (one,
// audioEmbed, had been appended to the "build" script instead). This test
// is in that list itself: it fails when a file in test/ is not, when the
// list names a file that is gone, or when a test file sits in another script.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const words = (s) => s.split(/\s+/).filter((w) => /\.test\.mjs$/.test(w));

test("every test/*.test.mjs is in the test script, once", () => {
  const listed = words(pkg.scripts.test);
  const files = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => `test/${f}`);
  const missing = files.filter((f) => !listed.includes(f));
  assert.deepEqual(missing, [], `add to package.json's "test" script: ${missing.join(" ")}`);
  const gone = listed.filter((f) => !files.includes(f));
  assert.deepEqual(gone, [], `the "test" script names files that do not exist: ${gone.join(" ")}`);
  const twice = listed.filter((f, i) => listed.indexOf(f) !== i);
  assert.deepEqual(twice, [], `named twice in the "test" script: ${twice.join(" ")}`);
});

test("no other script names a test file", () => {
  const stray = Object.entries(pkg.scripts).filter(([k]) => k !== "test").flatMap(([k, v]) => words(v).map((w) => `${k}: ${w}`));
  assert.deepEqual(stray, []);
});
