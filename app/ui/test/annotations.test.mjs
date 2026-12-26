// Players' annotations inside a scene, the window's half (ADR 0121 steps
// T10b and T10c): the author the server stamped read where it puts it, the
// game master's count of a scene's players' annotations (with the text bound
// to one), the switch written as the core's allowlist serves it, what the
// window of one who only sees the board sends, and the room's refusals said
// in both languages, never whose a thing is.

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
  assert.match(rust, /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] =\s*\[[^\]]*"annotate"/);
  const keys = readFileSync(new URL("../../../crates/verso-core/src/canvas_keys.rs", import.meta.url), "utf8");
  assert.match(keys, new RegExp(`pub const AUTHOR: &str = "${a.AUTHOR}";`));
});

test("the room's refusals inside a scene, said in both languages, never whose", () => {
  const rust = (f) => readFileSync(new URL(`../../../crates/verso-server/src/${f}`, import.meta.url), "utf8");
  const said = (f, name) => rust(f).match(new RegExp(`pub const ${name}: &str =\\s*"([^"]+)"`))[1];
  const players = said("board_annotate.rs", "NOT_PLAYERS");
  const reads = said("collab_players_read.rs", "READS_ONLY");
  const held = said("board_annotate.rs", "HELD_WORDS");
  const own = said("board_annotate.rs", "NOT_HER_OWN");
  for (const lang of ["pt-BR", "en"]) {
    const s = annotateStrings(lang);
    assert.equal(refusedInsideLine(players, lang), s.notPlayers);
    // A server before T10c said "not yours".
    assert.equal(refusedInsideLine("not yours: inside a scene a player changes only what she added", lang), s.notPlayers);
    assert.equal(refusedInsideLine(reads, lang), s.outside);
    assert.equal(refusedInsideLine(held, lang), s.heldWords);
    assert.equal(refusedInsideLine(own, lang), s.onlyOwn, "a reader's change of another's (2026-11-21)");
    assert.equal(refusedInsideLine("not an annotation: inside a scene a player adds only a drawing, a text or a note's card", lang), s.notAnAnnotation);
    assert.equal(refusedInsideLine("inside a scene only the game master changes anything", lang), s.inside);
    assert.equal(refusedInsideLine("blocked: the token cannot go there", lang), null);
    // Into the fog or out of her sight: why, and nothing of where (2026-11-18).
    assert.equal(refusedInsideLine("outside your sight: drawn where you do not see", lang), s.outsideSight);
    assert.doesNotMatch(s.outsideSight, /\d/);
    assert.notEqual(s.outsideSight, refusedInsideLine("an element they would not see", lang));
    for (const k of ["notPlayers", "notAnAnnotation", "inside", "outside", "heldWords", "onlyOwn"]) assert.doesNotMatch(s[k], /mestre pôs|game master's|outro jogador|another player|você mesmo|yourself/);
  }
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(annotateStrings("pt")), keys(annotateStrings("en")));
  assert.notEqual(annotateStrings("pt").annotate, annotateStrings("en").annotate);
  assert.equal(annotateStrings("pt").annotate, "Jogadores podem anotar aqui");
  assert.equal(annotateStrings("en").annotate, "Players may annotate here");
});

const frame = (annotate) => ({ id: "s", type: "frame", x: 0, y: 0, width: 700, height: 700, isDeleted: false, name: "Cripta",
  customData: { canvas: { id: "s", type: "group", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, ...(annotate === false ? { annotate: "off" } : {}) } } } } });

test("one who only sees the board: the scenes she annotates in, and what her window sends", () => {
  assert.deepEqual(a.openScenes([frame(), stroke("d", 100)]), [{ id: "s", box }]);
  assert.deepEqual(a.openScenes([frame(false)]), []);
  assert.deepEqual(a.openScenes([{ ...frame(), isDeleted: true }]), []);
  const open = a.openScenes([frame()]);
  // An annotation in the scene, new or lying there: sent.
  assert.equal(a.readerSends(stroke("d", 100), undefined, open), true);
  assert.equal(a.readerSends(stroke("d", 300), stroke("d", 100), open), true);
  assert.equal(a.readerSends(card("c"), undefined, open), true);
  // Outside, brought in, taken out, no scene open: not sent.
  assert.equal(a.readerSends(stroke("d", 2000), undefined, open), false);
  assert.equal(a.readerSends(stroke("d", 100), stroke("d", 2000), open), false);
  assert.equal(a.readerSends(stroke("d", 2000), stroke("d", 100), open), false);
  assert.equal(a.readerSends(stroke("d", 100), undefined, []), false);
  // A kind no player adds: a picture's card, a map, a token, an image, the scene.
  const pic = card("p");
  pic.customData.canvas.file = "Anexos/mapa.png";
  const map = card("m");
  map.customData.canvas.verso = { map: true };
  const token = card("t");
  token.customData.canvas.verso = { token: { size: 1 } };
  for (const e of [pic, map, token, { ...stroke("i", 100), type: "image" }, frame()]) assert.equal(a.readerSends(e, undefined, open), false, e.id);
  // The room is told the open scenes only for one who only sees the board.
  let told = null;
  const room = (reader) => ({ reader, annotateIn: (o) => (told = o) });
  assert.equal(a.readerAnnotating(room(true), true, [frame()]), true);
  assert.deepEqual(told, open);
  assert.equal(a.readerAnnotating(room(true), true, [frame(false)]), false);
  assert.deepEqual(told, []);
  assert.equal(a.readerAnnotating(room(false), true, [frame()]), false);
  assert.equal(a.readerAnnotating(room(true), false, [frame()]), false);
  assert.equal(a.readerAnnotating(undefined, true, [frame()]), false);
});
