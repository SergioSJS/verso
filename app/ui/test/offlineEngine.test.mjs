// The browser's copy of sync's engine is held to the Rust engine's own
// answers (ADR 0092 item 1: "no second protocol"). The cases are in
// test/sync-vectors.json, made by `crates/verso-core/src/sync/vectors.rs`:
// that Rust test fails when the file is not what the engine says, and this
// one when `src/web/offline/engine.ts` does not answer as the file says.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

for (const name of ["engine", "sha256", "blocks"]) {
  await esbuild.build({
    entryPoints: [`src/web/offline/${name}.ts`],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: `test/.bundles/offline-${name}.test-bundle.mjs`,
    external: ["yaml"],
    logLevel: "error",
  });
}
const engine = await import("./.bundles/offline-engine.test-bundle.mjs");
const { sha256, Sha256 } = await import("./.bundles/offline-sha256.test-bundle.mjs");
const blocks = await import("./.bundles/offline-blocks.test-bundle.mjs");
const vectors = JSON.parse(readFileSync(new URL("./sync-vectors.json", import.meta.url), "utf8"));
const enc = new TextEncoder();
const dec = new TextDecoder();

const files = (list) => new Map(list.map((f) => [f.path, { hash: f.hash, size: f.size }]));

describe("SHA-256", () => {
  test("agrees with the platform's, across the block boundaries", async () => {
    const { createHash } = await import("node:crypto");
    for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 70_001]) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255);
      assert.equal(sha256(bytes), createHash("sha256").update(bytes).digest("hex"), `${n} bytes`);
    }
  });
  test("a clone goes on without disturbing the original", () => {
    const half = new Sha256().update(enc.encode("abc"));
    const copy = half.clone();
    assert.equal(half.hex(), sha256(enc.encode("abc")));
    assert.equal(copy.update(enc.encode("def")).hex(), sha256(enc.encode("abcdef")));
  });
});

describe("the plan is the Rust engine's, case by case", () => {
  test(`${vectors.plans.length} pictures`, () => {
    for (const [i, v] of vectors.plans.entries()) {
      const base = new Map(v.base.map((b) => [b.path, b.hash]));
      const got = engine.plan(files(v.local), files(v.remote), { base }, v.confirmed, (path, taken) => engine.conflictName(path, vectors.device, vectors.when, v.pt, taken));
      assert.deepEqual({ actions: got.actions, pause: got.pause, held: got.held }, { actions: v.actions, pause: v.pause, held: v.held }, `plan ${i}: ${JSON.stringify({ local: v.local, remote: v.remote, base: v.base })}`);
    }
  });
});

describe("the files a new file may come from are the Rust engine's, case by case", () => {
  test("every picture's plan, with what waits and what the last pass left", () => {
    let named = 0;
    for (const [i, v] of vectors.plans.entries()) {
      const { waiting, was, of } = v.came;
      const here = (p) => v.local.find((f) => f.path === p)?.hash ?? (waiting.includes(p) ? "" : null);
      const got = engine.cameOf(v.actions, new Map(v.base.map((b) => [b.path, b.hash])), [waiting, here], new Map(Object.entries(was)));
      assert.deepEqual(Object.fromEntries(got), of, `plan ${i}`);
      named += [...got.values()].filter((came) => came.of.length > 0).length;
    }
    assert.ok(named > 50, `the pictures say something: ${named}`);
  });
});

describe("the names of a conflict's copy", () => {
  test(`${vectors.names.length} names`, () => {
    for (const v of vectors.names) {
      const one = engine.conflictName(v.path, v.device, v.when, v.pt, new Set());
      assert.equal(one, v.first, JSON.stringify(v));
      assert.equal(engine.conflictName(v.path, v.device, v.when, v.pt, new Set([one])), v.second, JSON.stringify(v));
      assert.equal(engine.conflictName(v.path, v.device, v.when, v.pt, new Set(v.taken)), v.third, JSON.stringify(v));
    }
  });
});

describe("two appends joined", () => {
  test(`${vectors.merges.length} pairs of versions, over a base and over a template`, () => {
    for (const [i, v] of vectors.merges.entries()) {
      const a = engine.appendMerge(v.base, enc.encode(v.local), enc.encode(v.remote));
      assert.equal(a === null ? null : dec.decode(a), v.append, `append ${i}: ${JSON.stringify(v)}`);
      const t = engine.templateMerge(v.template, enc.encode(v.local), enc.encode(v.remote));
      assert.equal(t === null ? null : dec.decode(t), v.templated, `template ${i}: ${JSON.stringify(v)}`);
    }
  });
  test("which paths are notes", () => {
    for (const v of vectors.md) assert.equal(engine.mergesByAppend(v.path), v.merges, v.path);
  });
});

describe("the merge by block is the Rust engine's (ADR 0122)", () => {
  const labels = {
    title: "Both changed this block (2026-11-15 14:32)",
    there: "From the server: Ana, MacBook",
    here: "From this device: iPhone",
    deleted: "deleted on this side",
    kept: "(kept in the properties)",
  };
  test(`${vectors.blocks.length} three versions merged, or the copy and why`, () => {
    for (const [i, v] of vectors.blocks.entries()) {
      const got = blocks.merge(v.kind, enc.encode(v.base), enc.encode(v.here), enc.encode(v.there), labels);
      const what = `case ${i}: ${JSON.stringify({ base: v.base, here: v.here, there: v.there })}`;
      if (v.refused !== undefined) {
        assert.deepEqual(got, { refused: v.refused }, what);
        continue;
      }
      assert.equal(got.refused, undefined, what);
      assert.equal(dec.decode(got.bytes), v.merged, what);
      assert.deepEqual([got.here, got.there, got.conflicts], v.counts, what);
      assert.deepEqual(got.marks.map((m) => [m.start, m.end, m.origin]), v.marks, what);
    }
  });
  test("the split is its input, whatever the text", () => {
    for (const t of ["", "a", "\r\n\r\n", "\ufeff---\na: 1\n---\n", "# x\n- a\n  b\n```\nc", "$$\nx\n$$\n%% y %%\n> q"]) assert.equal(blocks.split(t).blocks.join(""), t);
  });
  test("which files merge, and as what", () => {
    assert.equal(blocks.mergesByBlock("a/Nota.MD"), "note");
    assert.equal(blocks.mergesByBlock("Tudo.base"), "base");
    assert.equal(blocks.mergesByBlock("board.canvas"), "board");
    assert.equal(blocks.mergesByBlock("a/Mapa.CANVAS"), "board");
    assert.equal(blocks.mergesByBlock(".md"), null);
  });
});

test("a file put over another is that one, a new one may be any touched on its pass; of many, it says they are too many", () => {
  const said = (came) => new Map([["B.md", { hash: "b", of: [], ...came }]]);
  const A = [["A.md", "a"]];
  for (const [came, is, may] of [
    [{ of: A }, true, true],
    [{ of: A, over: "o" }, true, true],
    // The day's note made on both sides while another was touched may be that
    // one, but where it holds the template it was made from.
    [{ like: A }, false, true],
    [{ like: A, over: "o" }, true, true],
    [{}, false, false],
  ]) {
    assert.deepEqual([engine.isAnother(said(came), "B.md"), engine.mayBeAnother(said(came), "B.md")], [is, may], JSON.stringify(came));
  }
  assert.equal(engine.isAnother(said({ of: A }), "C.md"), false);
  const holds = (text, template) => engine.holds(enc.encode(text), enc.encode(template));
  assert.equal(holds("# Dia\r\n\n## Manhã\n\nchuva\n", "# Dia\n\n## Manhã\n"), true);
  assert.equal(holds("## Manhã\n\n# Dia\n", "# Dia\n\n## Manhã\n"), false);
  assert.equal(holds("# Dia\n", "\n"), false);
  for (const [n, named] of [
    [1000, 1000],
    [1001, 1],
  ]) {
    const paths = Array.from({ length: n }, (_, i) => `N${i}.md`);
    const base = new Map(paths.map((p) => [p, `was ${p}`]));
    const plan = [...paths.map((path) => ({ t: "upload", path, base: `was ${path}` })), { t: "upload", path: "Nova.md", base: null }];
    const came = engine.cameOf(plan, base, [[], (p) => `now ${p}`], new Map()).get("Nova.md");
    assert.deepEqual([came.of, came.like.length], [[], named]);
    assert.equal(came.like[0][0], named === 1 ? "?" : "N0.md");
  }
});
