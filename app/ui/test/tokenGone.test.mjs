// A token taken off the board says so, with its Desfazer (the maintainer's
// test of 2026-11-18), the parts with no DOM: which tokens of before are
// now deleted (one absent, as when the board's file is read again, is not
// counted), and the line's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/dropAskStrings.ts", "src/board/doneLine.ts", "src/board/fogStrings.ts", "src/board/wallsStrings.ts"],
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
const done = await import("./.bundles/tokenGone/doneLine.mjs");
const { fogStrings } = await import("./.bundles/tokenGone/fogStrings.mjs");
const { wallStrings } = await import("./.bundles/tokenGone/wallsStrings.mjs");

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

describe("A finished action's line in the status bar (2026-11-18)", () => {
  const bar = (text) => ({ textContent: text });
  test("a line said as done is put away; any other words stay", () => {
    let shown = "";
    done.sayDone((t) => (shown = t), "Esqueleto virou um token.");
    assert.equal(shown, "Esqueleto virou um token.");
    const b = bar(shown);
    done.putAwayDone(b);
    assert.equal(b.textContent, "");
    const kept = bar("A conexão caiu e a nota foi relida do servidor.");
    done.putAwayDone(kept);
    assert.equal(kept.textContent, "A conexão caiu e a nota foi relida do servidor.");
    done.putAwayDone(null);
  });
  test("the fog's lines and the undo's notices are done lines, in both languages", () => {
    for (const lang of ["pt-BR", "en"]) {
      const f = fogStrings(lang);
      const d = dropAskStrings(lang);
      for (const t of [f.revealed, f.covered, f.allRevealed("Cripta"), f.allCovered("Cripta"), d.undoneAny, d.redone, d.undone(["Esqueleto 2"]), d.undone(["A", "B"])]) assert.ok(done.isDoneLine(t), t);
      assert.ok(!done.isDoneLine(""));
      assert.ok(!done.isDoneLine(f.full));
    }
    assert.equal(dropAskStrings("pt").undoneAny, "Desfeito.");
    assert.equal(dropAskStrings("pt").redone, "Refeito.");
    assert.equal(dropAskStrings("en").undoneAny, "Undone.");
    assert.equal(dropAskStrings("en").redone, "Redone.");
  });
  test("a door's lines are done lines: the next action puts \"Porta fechada.\" away (the gate of 2026-11-18)", () => {
    for (const lang of ["pt-BR", "en"]) {
      const w = wallStrings(lang);
      for (const t of [w.doorOpened, w.doorShut, w.doorUnlocked]) {
        assert.ok(done.isDoneLine(t), t);
        const b = bar(t);
        done.putAwayDone(b);
        assert.equal(b.textContent, "", t);
      }
    }
  });
});

describe("A new token's public name (ADR 0121 Q12, decided 2026-11-18)", () => {
  const edits = (note) => note === "Mundo/Ana.md";
  test("a note a player edits: the note's name; one no player edits, or no table: none", () => {
    assert.deepEqual(tk.newToken("Mundo/Ana.md", edits), { size: 1, name: "Ana", rest: {} });
    assert.deepEqual(tk.newToken("Mundo/Goblin.md", edits), { size: 1, rest: {} });
    assert.deepEqual(tk.newToken("Mundo/Ana.md"), { size: 1, rest: {} });
    assert.deepEqual(tk.newToken("Mundo/Ana.md", () => false), { size: 1, rest: {} });
  });
  test("written as the face's name; an emptied name is not written, so nothing fills it again", () => {
    assert.deepEqual(tk.tokenData(tk.newToken("Mundo/Ana.md", edits)), { size: 1, name: "Ana" });
    assert.deepEqual(tk.tokenData({ ...tk.newToken("Mundo/Ana.md", edits), name: "" }), { size: 1 });
  });
});
