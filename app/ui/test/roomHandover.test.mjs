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
const { edited, applyToRoom, baseOf, carried, heldBase, joined, placed, Stopwatch } = await import("./.bundles/roomHandover.test-bundle.mjs");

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
    applyToRoom(t, "um\n", "um\nnovo");
    assert.equal(t.toString(), "um\nnovo");
  });
  test("with the room changed meanwhile, the deleted part is found where it moved", () => {
    const t = room("antes\num\n");
    applyToRoom(t, "um\n", "dois\n");
    assert.equal(t.toString(), "antes\ndois\n");
  });
  test("a deletion the room no longer holds drops only the deletion, never the typing", () => {
    const t = room("outra coisa");
    applyToRoom(t, "um\n", "dois\n");
    assert.ok(t.toString().includes("dois"));
  });
});

/** `text` with the edits put, as an editor or the room puts them. */
const put = (text, edits) => [...edits].reverse().reduce((t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to), text);
/** The caret is the "|" of a typed text; where it stands in the joined one. */
function over(base, typed, now) {
  const caret = typed.indexOf("|"), plain = typed.replace("|", "");
  const j = joined(base, plain, now);
  if (!j) return null;
  const text = put(now, j.edits), at = j.at(caret < 0 ? 0 : caret);
  return caret < 0 ? text : text.slice(0, at) + "|" + text.slice(at);
}

describe("two that typed while the server restarted", () => {
  const base = "# Sessão\n\nMestre:\n\nBia:\n";
  test("each at a place of their own: both, and the caret after the word", () => {
    assert.equal(over(base, "# Sessão\n\nMestre:\n\nBia: b1 b2|\n", "# Sessão\n\nMestre: m1 m2 m3\n\nBia:\n"), "# Sessão\n\nMestre: m1 m2 m3\n\nBia: b1 b2|\n");
    assert.equal(over(base, "# Sessão\n\nMestre: m1 m2|\n\nBia:\n", "# Sessão\n\nMestre:\n\nBia: b1 b2 b3\n"), "# Sessão\n\nMestre: m1 m2|\n\nBia: b1 b2 b3\n");
  });
  test("lines added above and below by the other", () => {
    assert.equal(over("um\ndois\n", "um\ndois e meio|\n", "zero\num\ndois\ntrês\n"), "zero\num\ndois e meio|\ntrês\n");
  });
  test("the start of the words the room already took is not put again", () => {
    assert.equal(over(base, base + "m1 m2 m3|", base + "m1 m"), base + "m1 m2 m3|");
    assert.equal(over(base, base + "m1 m2|", base + "m1 m2"), base + "m1 m2|");
    assert.equal(over(base, base + "m1 m|2", base + "m1 m2 m3"), base + "m1 m|2 m3");
  });
  test("two texts at one place both stay, the room's first", () => {
    assert.equal(over("a\n", "a\nmeu|", "a\ndele\n"), "a\ndele\nmeu|");
  });
  test("two that begin alike — items, tasks, headings, rows — keep each its own beginning", () => {
    assert.equal(over("a\n", "a\n- corda|\n", "a\n- tocha\n"), "a\n- tocha\n- corda|\n");
    assert.equal(over("a\n", "a\n- corda|", "a\n- tocha"), "a\n- tocha\n- corda|");
    assert.equal(over("a\n\nb\n", "a\n- [ ] corda|\nb\n", "a\n- [ ] tocha\nb\n"), "a\n- [ ] tocha\n- [ ] corda|\nb\n");
    assert.equal(over("a\n", "a\n## Ana\noi|\n", "a\n## Bia\nola\n"), "a\n## Bia\nola\n## Ana\noi|\n");
    const table = "| a | b |\n", now = `${table}| 3 | 4 |\n`;
    assert.equal(put(now, joined(table, `${table}| 1 | 2 |\n`, now).edits), `${table}| 3 | 4 |\n| 1 | 2 |\n`);
  });
  test("a letter of two units is never cut in half", () => {
    assert.deepEqual(edited("oi 😀!", "oi 😁!"), { from: 3, to: 5, insert: "😁" });
    assert.deepEqual(edited("😀", "😀😀"), { from: 2, to: 2, insert: "😀" });
    // 𝄞 and 😞 end alike.
    assert.deepEqual(edited("𝄞", "😞"), { from: 0, to: 2, insert: "😞" });
  });
  test("both changed the same words: the person's to settle", () => {
    assert.equal(joined("o rei morreu\n", "o rei fugiu\n", "o rei dormiu\n"), null);
    assert.equal(joined("a\nb\nc\n", "a\nc\n", "a\nb!\nc\n"), null);
  });
  test("carried: what overlaps is still put, never dropped", () => {
    const c = carried("o rei morreu\n", "o rei fugiu\n", "o rei dormiu\n");
    assert.match(put("o rei dormiu\n", c.edits), /fugi/);
  });
  test("a deletion of one and words of the other elsewhere", () => {
    assert.equal(over("a\nb\nc\n", "a\n|c\n", "a\nb\nc\nd\n"), "a\n|c\nd\n");
  });
  test("nothing typed: the caret goes on in the same words", () => {
    assert.equal(over("um dois\n", "um do|is\n", "zero\num dois\n"), "zero\num do|is\n");
  });
  test("any two that keep to their own lines: both whole, whatever the order; the caret stays by its letter", () => {
    let seed = 7;
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 3000; round++) {
      const lines = Array.from({ length: 6 }, (_, i) => `linha ${i} ${"xyz"[rnd(3)]}`);
      const mine = [...lines], theirs = [...lines], both = [...lines];
      // Mine on the even lines, theirs on the odd ones.
      for (let i = 0; i < 6; i++) {
        if (rnd(2)) continue;
        const list = i % 2 ? theirs : mine, at = rnd(lines[i].length + 1), word = `<${i}${"ab c"[rnd(4)]}>`;
        const cut = rnd(3) === 0 ? 2 : 0;
        list[i] = both[i] = lines[i].slice(0, at) + word + lines[i].slice(at + cut);
      }
      const typed = mine.join("\n"), j = joined(lines.join("\n"), typed, theirs.join("\n"));
      assert.ok(j);
      const text = put(theirs.join("\n"), j.edits);
      assert.equal(text, both.join("\n"));
      // A caret just before a letter of one of my lines: before the same one.
      const line = rnd(3) * 2, col = rnd(mine[line].length);
      const at = mine.slice(0, line).join("\n").length + (line ? 1 : 0) + col;
      const to = both.slice(0, line).join("\n").length + (line ? 1 : 0) + col;
      assert.equal(j.at(at), to, `${JSON.stringify({ base: lines.join("\n"), typed, theirs: theirs.join("\n"), at })}`);
    }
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
    applyToRoom(text, heldBase(held), typed);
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
