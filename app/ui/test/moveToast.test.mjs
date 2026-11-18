// A move in the file tree said, with its Desfazer, and taken back by ⌘Z
// (the maintainer's test of 2026-11-18: a note moved by a drag in the tree,
// and Ctrl+Z did nothing), the parts with no DOM: the line's words in both
// languages — what moved, where to, and what did not, with why — and which
// keys ask for undo and redo on a Mac and off one.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/moveToastStrings.ts", "src/undoKey.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/moveToast",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { moveToastStrings, moveLine } = await import("./.bundles/moveToast/moveToastStrings.mjs");
const { undoCommandOf } = await import("./.bundles/moveToast/undoKey.mjs");

describe("The move's line", () => {
  const pt = moveToastStrings("pt-BR");
  const en = moveToastStrings("en-US");
  test("one entry moved: where it went, in both languages", () => {
    assert.equal(moveLine(pt, "Aventura/NPCs", 1, []), "Movido para Aventura/NPCs");
    assert.equal(moveLine(en, "Aventura/NPCs", 1, []), "Moved to Aventura/NPCs");
  });
  test("to the folder's root, and several at once", () => {
    assert.equal(moveLine(pt, "", 1, []), "Movido para a raiz");
    assert.equal(moveLine(en, "", 3, []), "3 items moved to the root");
    assert.equal(moveLine(pt, "Aventura", 2, []), "2 itens movidos para Aventura");
  });
  test("partly refused: what moved, then what did not and why", () => {
    assert.equal(moveLine(pt, "Aventura", 1, ["Bia.md (já existe)"]), "Movido para Aventura. Não foi possível mover: Bia.md (já existe)");
    assert.equal(moveLine(en, "Aventura", 1, ["Bia.md (exists)", "Caio.md (exists)"]), "Moved to Aventura. Could not move: Bia.md (exists), Caio.md (exists)");
  });
  test("all refused: only what did not move", () => {
    assert.equal(moveLine(pt, "Aventura", 0, ["Ana.md (já existe)"]), "Não foi possível mover: Ana.md (já existe)");
  });
  test("the button's words", () => {
    assert.equal(pt.undo, "Desfazer");
    assert.equal(en.undo, "Undo");
    assert.ok(pt.undoTitle.length > 0 && en.undoTitle.length > 0);
    assert.notEqual(pt.undoFailed, en.undoFailed);
  });
});

describe("The keys of undo and redo", () => {
  const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
  test("on a Mac: ⌘Z, ⌘⇧Z; Ctrl+Z and ⌘Y are nothing", () => {
    assert.equal(undoCommandOf(key("z", { metaKey: true }), true), "undo");
    assert.equal(undoCommandOf(key("Z", { metaKey: true, shiftKey: true }), true), "redo");
    assert.equal(undoCommandOf(key("z", { ctrlKey: true }), true), null);
    assert.equal(undoCommandOf(key("y", { metaKey: true }), true), null);
  });
  test("off a Mac: Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y; ⌘ (the Windows key) is nothing", () => {
    assert.equal(undoCommandOf(key("z", { ctrlKey: true }), false), "undo");
    assert.equal(undoCommandOf(key("Z", { ctrlKey: true, shiftKey: true }), false), "redo");
    assert.equal(undoCommandOf(key("y", { ctrlKey: true }), false), "redo");
    assert.equal(undoCommandOf(key("z", { metaKey: true }), false), null);
  });
  test("with ⌥, or a plain Z: nothing", () => {
    assert.equal(undoCommandOf(key("z", { ctrlKey: true, altKey: true }), false), null);
    assert.equal(undoCommandOf(key("z"), false), null);
  });
});
