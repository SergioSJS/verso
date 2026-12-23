// What is typed while a note shows before its room is joined goes into the
// room once the room joins: nothing lost, nothing twice.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import * as Y from "yjs";

await esbuild.build({
  stdin: { contents: 'export * from "./src/roomHandover"; export * from "./src/slowOps";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/roomHandover.test-bundle.mjs",
  logLevel: "error",
});
const { edited, applyToRoom, baseOf, heldBase, placed, Stopwatch } = await import("./.bundles/roomHandover.test-bundle.mjs");

function room(text) {
  const doc = new Y.Doc();
  const t = doc.getText("verso");
  t.insert(0, text);
  return t;
}

describe("the edit made before the room joined", () => {
  test("nothing typed is no edit", () => assert.equal(edited("abc", "abc"), null));
  test("an insertion at the end", () => assert.deepEqual(edited("um\n", "um\n+x"), { from: 3, to: 3, insert: "+x" }));
  test("a replacement in the middle", () => assert.deepEqual(edited("abcdef", "abXYef"), { from: 2, to: 4, insert: "XY" }));
  test("a deletion", () => assert.deepEqual(edited("abcdef", "abef"), { from: 2, to: 4, insert: "" }));

  test("lands as made where the room holds the text shown", () => {
    const t = room("um\n");
    applyToRoom(t, "um\n", edited("um\n", "um\nnovo"));
    assert.equal(t.toString(), "um\nnovo");
  });
  test("with the room changed meanwhile, the deleted part is found where it moved", () => {
    const t = room("antes\num\n");
    applyToRoom(t, "um\n", edited("um\n", "dois\n"));
    assert.equal(t.toString(), "antes\ndois\n");
  });
  test("a deletion the room no longer holds drops only the deletion, never the typing", () => {
    const t = room("outra coisa");
    applyToRoom(t, "um\n", edited("um\n", "dois\n"));
    assert.ok(t.toString().includes("dois"));
  });
});

describe("the slow-operation line", () => {
  test("silent under the limit", () => assert.equal(new Stopwatch().line("open a.md", 10_000), null));
  test("names the steps over it", async () => {
    const w = new Stopwatch();
    await new Promise((r) => setTimeout(r, 30));
    w.step("read");
    w.step("room join");
    const line = w.line("open a.md", 10);
    assert.match(line, /^slow open a\.md: \d+ ms \(read \d+ ms, room join \d+ ms\)$/);
  });
});

// A note read again under the person writing it: renamed by another, its
// room closed (the play test of 2026-12-22).
describe("what was typed over a note read again", () => {
  const over = (now, typed, seen) => {
    const base = baseOf(now, typed, seen);
    const e = edited(base, typed);
    if (!e) return now;
    const at = placed(now, base, e);
    return now.slice(0, at.from) + at.insert + now.slice(at.to);
  };
  const was = "um\nsegunda\nfim\n";
  test("the note as the room had it: the words typed since go in", () => assert.equal(over(was, "um\nsegunda linha\nfim\n", [was]), "um\nsegunda linha\nfim\n"));
  test("the room had taken all of it, its word not here yet: not twice", () => assert.equal(over("um\nsegunda linha\nfim\n", "um\nsegunda linha\nfim\n", [was]), "um\nsegunda linha\nfim\n"));
  test("the room had taken the start of it: the rest only", () => assert.equal(over("um\nsegunda li\nfim\n", "um\nsegunda linha\nfim\n", [was]), "um\nsegunda linha\nfim\n"));
  test("the file was written before the last words the room took", () => assert.equal(over(was, "um\nsegunda linha\nfim\n", ["um\nsegunda li\nfim\n", "nada"]), "um\nsegunda linha\nfim\n"));
  test("the file as the room last wrote it", () => assert.equal(over("um\n", "um\ndois\ntres\n", ["um\ndois\n", "um\n"]), "um\ndois\ntres\n"));
  test("another wrote above meanwhile: the words stay in their line", () => assert.equal(over("ZERO\num\nsegunda\nfim\n", "um\nsegunda linha\nfim\n", [was]), "ZERO\num\nsegunda linha\nfim\n"));
  test("another wrote below meanwhile", () => assert.equal(over("um\nsegunda\nfim\nmais\n", "um\nsegunda linha\nfim\n", [was]), "um\nsegunda linha\nfim\nmais\n"));
  test("nothing typed: the note as it is now", () => assert.equal(over("outra coisa\n", was, [was]), "outra coisa\n"));
});

// A note in two places of one window, one room between them: each put what
// was typed back over the room made anew, and it was there twice.
describe("What a closed room had, put back by every holder of it", () => {
  const put = (text, held, typed) => {
    const base = heldBase(held);
    const e = edited(base, typed);
    if (e) applyToRoom(text, base, e);
    held.put = true;
  };
  test("the same words: once", () => {
    const held = { base: "um\n", text: "um\ndois", put: false };
    const t = room("um\n");
    put(t, held, "um\ndois");
    put(t, held, "um\ndois");
    assert.equal(t.toString(), "um\ndois");
  });
  test("over a text another changed: once", () => {
    const held = { base: "um\n", text: "um\ndois", put: false };
    const t = room("zero\num\n");
    put(t, held, "um\ndois");
    put(t, held, "um\ndois");
    assert.equal(t.toString(), "zero\num\ndois");
  });
  test("one of them typed on before it went: its own words too, whichever goes first", () => {
    for (const order of [["um\ndois tres", "um\ndois"], ["um\ndois", "um\ndois tres"]]) {
      const held = { base: "um\n", text: "um\ndois", put: false };
      const t = room("um\n");
      for (const typed of order) put(t, held, typed);
      assert.equal(t.toString(), "um\ndois tres");
    }
  });
});
