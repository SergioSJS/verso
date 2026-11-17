// Players' annotations inside a scene, the window's half (ADR 0121 step
// T10b): the author the server stamped read where it puts it, the game
// master's count of a scene's players' annotations (with the text bound to
// one), the switch written as the core's allowlist serves it, and the room's
// refusals said in both languages, never whose a thing is.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/annotations.ts", "src/board/annotateStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/annotations",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const a = await import("./.bundles/annotations/annotations.mjs");
const { annotateStrings, refusedInsideLine } = await import("./.bundles/annotations/annotateStrings.mjs");

const box = { x: 0, y: 0, width: 700, height: 700 };
const stroke = (id, x, by) => ({ id, type: "freedraw", x, y: 100, width: 40, height: 30, isDeleted: false, customData: by ? { verso: { by } } : undefined });
const card = (id, by) => ({ id, type: "embeddable", x: 100, y: 400, width: 200, height: 100, isDeleted: false, customData: { canvas: { id, type: "file", file: "Livre.md", x: 100, y: 400, width: 200, height: 100, ...(by ? { verso: { by } } : {}) } } });

test("the author is read where the server stamps it, a card's under its node", () => {
  assert.equal(a.authorOf(stroke("d", 0, "acc-ana")), "acc-ana");
  assert.equal(a.authorOf(card("c", "acc-bia")), "acc-bia");
  assert.equal(a.authorOf(stroke("d", 0)), null);
  assert.equal(a.authorOf(card("c")), null);
});

test("a scene's players' annotations: authored, in it, live, and the text bound to one", () => {
  const els = [
    stroke("in", 100, "acc-ana"),
    { ...stroke("framed", 2000, "acc-ana"), frameId: "s" },
    stroke("out", 2000, "acc-ana"),
    stroke("gm", 100),
    { ...stroke("gone", 100, "acc-ana"), isDeleted: true },
    card("c", "acc-bia"),
    { id: "label", type: "text", x: 2000, y: 0, width: 10, height: 10, isDeleted: false, containerId: "in" },
  ];
  assert.deepEqual(a.annotationsIn(els, "s", box).sort(), ["c", "framed", "in", "label"]);
});

test("the switch: absent on, written off as the one value the core serves", () => {
  const scene = { grid: null, map: null, anchor: null, rest: { walls: { version: 1 } } };
  assert.equal(a.annotates(scene), true);
  const off = a.withAnnotate(scene, false);
  assert.deepEqual(off.rest, { walls: { version: 1 }, annotate: "off" });
  assert.equal(a.annotates(off), false);
  assert.deepEqual(a.withAnnotate(off, true).rest, { walls: { version: 1 } });
  // Any other value is off, as the server reads it.
  assert.equal(a.annotates({ ...scene, rest: { annotate: false } }), false);
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  assert.match(rust, new RegExp(`pub const OFF: &str = "${a.OFF}";`));
  assert.match(rust, /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] = \[[^\]]*"annotate"/);
  const keys = readFileSync(new URL("../../../crates/verso-core/src/canvas_keys.rs", import.meta.url), "utf8");
  assert.match(keys, new RegExp(`pub const AUTHOR: &str = "${a.AUTHOR}";`));
});

test("the room's refusals inside a scene, said in both languages, never whose", () => {
  for (const lang of ["pt-BR", "en"]) {
    const s = annotateStrings(lang);
    assert.equal(refusedInsideLine("not yours: inside a scene a player changes only what she added", lang), s.notYours);
    assert.equal(refusedInsideLine("not an annotation: inside a scene a player adds only a drawing, a text or a note's card", lang), s.notAnAnnotation);
    assert.equal(refusedInsideLine("inside a scene only the game master changes anything", lang), s.inside);
    assert.equal(refusedInsideLine("blocked: the token cannot go there", lang), null);
    for (const k of ["notYours", "notAnAnnotation", "inside"]) assert.doesNotMatch(s[k], /mestre pôs|game master's|outro jogador|another player/);
  }
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(annotateStrings("pt")), keys(annotateStrings("en")));
  assert.notEqual(annotateStrings("pt").annotate, annotateStrings("en").annotate);
  assert.equal(annotateStrings("pt").annotate, "Jogadores podem anotar aqui");
  assert.equal(annotateStrings("en").annotate, "Players may annotate here");
});
