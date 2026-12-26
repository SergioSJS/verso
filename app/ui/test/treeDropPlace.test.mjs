// Where a row dragged in the file tree lands (tree/dropPlace.ts): before,
// after or into a row from the pointer's height on it — a folder's row too,
// which used to take every drop into itself — and the custom order a drop
// writes, counted once the dragged row is out of the list.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/tree/dropPlace.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/treeDropPlace",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const d = await import("./.bundles/treeDropPlace/dropPlace.mjs");

// The tree's own matching: the exact name, else the name without `.md`.
const noMd = (s) => (s.toLowerCase().endsWith(".md") ? s.slice(0, -3) : s);
const indexOf = (list, rel) => {
  const exact = list.indexOf(rel);
  return exact >= 0 ? exact : list.findIndex((o) => noMd(o) === noMd(rel));
};
const byName = (a, b) => noMd(a).localeCompare(noMd(b), "en", { numeric: true });

describe("where a drop on a row lands", () => {
  // A row 20 px high, from y = 100.
  const at = (y, folder, open = false, sibling = true, manual = true) => d.rowPlace(100, 20, y, folder, open, sibling, manual);

  test("a sibling folder's row: its top edge is before, its bottom edge after, its middle into", () => {
    assert.equal(at(100, true), "before");
    assert.equal(at(104, true), "before");
    assert.equal(at(106, true), "into");
    assert.equal(at(110, true), "into");
    assert.equal(at(114, true), "into");
    assert.equal(at(116, true), "after");
    assert.equal(at(120, true), "after");
  });

  test("an open folder's bottom edge touches its own first row: there it is into, never after", () => {
    assert.equal(at(102, true, true), "before");
    assert.equal(at(118, true, true), "into");
  });

  test("a sibling file's row is cut in two halves", () => {
    assert.equal(at(101, false), "before");
    assert.equal(at(109, false), "before");
    assert.equal(at(111, false), "after");
    assert.equal(at(119, false), "after");
  });

  test("a row of another folder, or a tree in alphabetical order, takes the drop into its folder", () => {
    assert.equal(at(101, true, false, false), "into");
    assert.equal(at(119, false, false, false), "into");
    assert.equal(at(101, true, false, true, false), "into");
    assert.equal(at(119, false, false, true, false), "into");
  });
});

describe("the order a drop writes", () => {
  const list = ["A", "B", "C", "D"];
  const put = (dragged, target, after) => d.placed(list, dragged, target, after, indexOf);

  test("the last to first, the first to the middle, a middle one to last", () => {
    assert.deepEqual(put("D", "A", false), ["D", "A", "B", "C"]);
    assert.deepEqual(put("A", "C", false), ["B", "A", "C", "D"]);
    assert.deepEqual(put("A", "B", true), ["B", "A", "C", "D"]);
    assert.deepEqual(put("B", "D", true), ["A", "C", "D", "B"]);
  });

  test("the place is counted once the dragged row is out: after the row just below is one step down", () => {
    assert.deepEqual(put("B", "C", true), ["A", "C", "B", "D"]);
    assert.deepEqual(put("C", "B", false), ["A", "C", "B", "D"]);
    // Before the row just below, or after the row just above: where it was.
    assert.deepEqual(put("B", "C", false), list);
    assert.deepEqual(put("B", "A", true), list);
  });

  test("with no target, or one not in the list, it goes last", () => {
    assert.deepEqual(put("A", null, true), ["B", "C", "D", "A"]);
    assert.deepEqual(put("B", "Z", false), ["A", "C", "D", "B"]);
  });

  test("a note and a folder of one name are two items", () => {
    const mixed = ["Mapas", "Mapas.md", "Zeta.md"];
    assert.deepEqual(d.placed(mixed, "Mapas", "Zeta.md", true, indexOf), ["Mapas.md", "Zeta.md", "Mapas"]);
    assert.deepEqual(d.placed(mixed, "Mapas.md", "Mapas", false, indexOf), ["Mapas.md", "Mapas", "Zeta.md"]);
  });

  test("the list keeps its own spelling of the dragged item", () => {
    assert.deepEqual(d.placed(["Um.md", "Dois.md"], "Dois", "Um", false, indexOf), ["Dois.md", "Um.md"]);
  });
});

describe("the order the tree draws", () => {
  test("with no order: folders, then files, each by name, numbers as numbers", () => {
    assert.deepEqual(d.drawnOrder([], ["b", "a10", "a2"], ["z.md", "c.md"], indexOf, byName), ["a2", "a10", "b", "c.md", "z.md"]);
  });

  test("the order's items first, folders and files mixed; then the unnamed folders, then the unnamed files", () => {
    const order = ["z.md", "b", "gone"];
    assert.deepEqual(d.drawnOrder(order, ["a", "b", "c"], ["y.md", "z.md"], indexOf, byName), ["z.md", "b", "a", "c", "y.md"]);
  });

  test("an order that names a note without `.md` still finds it", () => {
    assert.deepEqual(d.drawnOrder(["Um", "Dois"], [], ["Dois.md", "Um.md"], indexOf, byName), ["Um.md", "Dois.md"]);
  });
});
