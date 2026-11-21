// The others' cursors on the board (the real-app test of 2026-11-21, UX 7):
// a name shows while its cursor moves and fades after 2 s still; one's own
// other device's cursor is never drawn; who is there stays as told.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/cursorLabels.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/cursorLabels",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const c = await import("./.bundles/cursorLabels/cursorLabels.mjs");

const person = (name, x, y) => ({ username: name, color: { background: "#0003", stroke: "#000" }, pointer: { x, y, tool: "pointer" } });

test("a still cursor's name fades after 2 s, and comes back when it moves", () => {
  const seen = new Map();
  let r = c.shownPeople(new Map([["1", person("Mestre", 10, 10)]]), "Ana", seen, 0);
  assert.equal(r.people.get("1").username, "Mestre");
  assert.equal(r.next, c.STILL_MS);
  r = c.shownPeople(new Map([["1", person("Mestre", 10, 10)]]), "Ana", seen, 2500);
  assert.equal(r.people.get("1").username, "", "faded");
  assert.ok(r.people.get("1").pointer, "the cursor itself stays");
  assert.equal(r.next, null);
  r = c.shownPeople(new Map([["1", person("Mestre", 40, 10)]]), "Ana", seen, 2600);
  assert.equal(r.people.get("1").username, "Mestre", "moved: named again");
});

test("one's own other device is never drawn as a cursor; one gone is forgotten", () => {
  const seen = new Map();
  const r = c.shownPeople(new Map([["1", person("Ana", 5, 5)], ["2", person("Bia", 1, 1)]]), "Ana", seen, 0);
  assert.equal(r.people.get("1").pointer, undefined);
  assert.equal(r.people.get("1").username, "Ana", "still there, for the list");
  assert.ok(r.people.get("2").pointer);
  c.shownPeople(new Map(), "Ana", seen, 10);
  assert.equal(seen.size, 0);
});
