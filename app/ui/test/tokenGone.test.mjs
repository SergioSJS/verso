// A token taken off the board says so, with its Desfazer (the maintainer's
// test of 2026-11-18), the parts with no DOM: which tokens of before are
// now deleted (one absent, as when the board's file is read again, is not
// counted), and the line's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/dropAskStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenGone",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const tk = await import("./.bundles/tokenGone/token.mjs");
const { dropAskStrings } = await import("./.bundles/tokenGone/dropAskStrings.mjs");

const el = (id, deleted = false) => ({ id, type: "embeddable", x: 0, y: 0, width: 70, height: 70, isDeleted: deleted, customData: { canvas: { id, type: "file", file: "Ana.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1 } } } } });

describe("Tokens taken off the board", () => {
  test("a token of before now deleted is counted, with the name it had", () => {
    const before = new Map([["a", "Ana"], ["g", "Goblin 2"]]);
    assert.deepEqual(tk.goneTokens(before, [el("a", true), el("g")]), { ids: ["a"], names: ["Ana"] });
  });
  test("several at once (Delete on a selection) are all counted", () => {
    const before = new Map([["a", "Ana"], ["g", "Goblin 2"]]);
    assert.deepEqual(tk.goneTokens(before, [el("a", true), el("g", true)]).names, ["Ana", "Goblin 2"]);
  });
  test("one absent (the board's file read again), one deleted that was not a token before, none: not counted", () => {
    const before = new Map([["a", "Ana"]]);
    assert.deepEqual(tk.goneTokens(before, [el("b", true)]).ids, []);
    assert.deepEqual(tk.goneTokens(before, []).ids, []);
    assert.deepEqual(tk.goneTokens(new Map(), [el("a", true)]).ids, []);
  });
});

describe("The line's words", () => {
  test("one token by its name, several by their count, Desfazer and Undo", () => {
    const pt = dropAskStrings("pt-BR");
    const en = dropAskStrings("en");
    assert.equal(pt.gone(["Ana"]), "Ana saiu do board");
    assert.equal(en.gone(["Ana"]), "Ana taken off the board");
    assert.equal(pt.gone(["Ana", "Bo"]), "2 tokens saíram do board");
    assert.equal(en.gone(["Ana", "Bo"]), "2 tokens taken off the board");
    assert.equal(pt.undo, "Desfazer");
    assert.equal(en.undo, "Undo");
    // An undo that takes a token away (one just dropped) is not "taken off".
    assert.equal(pt.undone(["Esqueleto 2"]), "Desfeito: Esqueleto 2");
    assert.equal(en.undone(["Esqueleto 2"]), "Undone: Esqueleto 2");
    assert.equal(pt.undone(["A", "B"]), "Desfeito: 2 tokens");
  });
});
