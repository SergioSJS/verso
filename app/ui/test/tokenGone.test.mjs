// A token taken off the board says so, with its Desfazer (the maintainer's
// test of 2026-11-18), the parts with no DOM: which tokens of before are
// now deleted (one absent, as when the board's file is read again, is not
// counted), and the line's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/sceneGone.ts", "src/board/dropAskStrings.ts", "src/board/doneLine.ts", "src/board/fogStrings.ts", "src/board/wallsStrings.ts", "src/board/tokenFace.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenGone",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const tk = await import("./.bundles/tokenGone/token.mjs");
const { scenesGone } = await import("./.bundles/tokenGone/sceneGone.mjs");
const { dropAskStrings } = await import("./.bundles/tokenGone/dropAskStrings.mjs");
const done = await import("./.bundles/tokenGone/doneLine.mjs");
const { fogStrings } = await import("./.bundles/tokenGone/fogStrings.mjs");
const { wallStrings } = await import("./.bundles/tokenGone/wallsStrings.mjs");
const { newTokenFor } = await import("./.bundles/tokenGone/tokenFace.mjs");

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

// A scene cut said "6 tokens saíram do board", and its Desfazer put back the
// six with no map, wall or fog (the play test of 2026-12-22).
describe("Scenes taken off the board", () => {
  const scene = (deleted, verso = { scene: { version: 1 } }) => ({ id: "s", type: "frame", name: "Cripta", x: 0, y: 0, width: 500, height: 500, isDeleted: deleted, customData: { canvas: { id: "s", type: "group", x: 0, y: 0, width: 500, height: 500, label: "Cripta", verso } } });
  const fog = (deleted) => ({ id: "f", type: "rectangle", x: 0, y: 0, width: 1, height: 1, isDeleted: deleted, customData: { verso: { fog: { of: "s", n: 1, op: ["all", "cover"] } } } });
  test("a scene that went is named, with every element that went with it", () => {
    const before = [scene(false), el("a"), el("old", true), fog(false), el("b")];
    const now = [scene(true), el("a", true), el("old", true), fog(true), el("b")];
    assert.deepEqual(scenesGone(before, now, "pt-BR"), { ids: ["s", "a", "f"], names: ["Cripta"] });
  });
  test("tokens alone, a plain frame, a scene long gone: none", () => {
    assert.equal(scenesGone([scene(false), el("a")], [scene(false), el("a", true)], "pt-BR"), null);
    assert.equal(scenesGone([scene(false, {})], [scene(true, {})], "pt-BR"), null);
    assert.equal(scenesGone([scene(true), el("a")], [scene(true), el("a", true)], "pt-BR"), null);
  });
  test("said by the scene's name", () => {
    const pt = dropAskStrings("pt-BR");
    assert.equal(pt.sceneGone(["Cripta"]), "A cena “Cripta” saiu do board");
    assert.equal(pt.undone([pt.scenes(["Cripta"])]), "Desfeito: a cena “Cripta”");
    assert.equal(done.isDoneLine("Desfeito: a cena “Cripta”"), true);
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

describe("Who edits a note, for the name filled in (the gate of 2026-11-18)", () => {
  test("only a player who edits it: a grant with no editors, or a read-only one, fills nothing", () => {
    assert.equal(tk.playerEditsNote({ grant: { kind: "group" }, edits: ["acc-ana"] }), true);
    assert.equal(tk.playerEditsNote({ grant: { kind: "none" }, edits: ["acc-ana"] }), true);
    assert.equal(tk.playerEditsNote({ grant: { kind: "group" }, edits: [] }), false);
    assert.equal(tk.playerEditsNote({ grant: { kind: "player", account: "acc-ana" } }), false);
    assert.equal(tk.playerEditsNote({ grant: { kind: "none" }, sees: ["acc-ana"] }), false);
    assert.equal(tk.playerEditsNote(undefined), false);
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

describe("A new token's public picture (the gate of 2026-11-18: Bia seen as \"B\")", () => {
  const files = new Map([
    ["Mundo/Bia.md", '---\ntoken-image: "[[Bia token.png]]"\n---\n# Bia\n'],
    ["Mundo/Goblin.md", '---\ntoken-image: "[[Goblin.png]]"\n---\n# Goblin\n'],
    ["Mundo/Caio.md", "# Caio\n"],
    ["Mundo/Bia token.png", ""],
    ["Mundo/Goblin.png", ""],
  ]);
  const host = {
    fileText: async (p) => files.get(p) ?? null,
    exists: (p) => files.has(p),
    tokens: { playerEdits: (n) => n !== "Mundo/Goblin.md", resolve: (t, from) => (files.has(`Mundo/${t}`) ? `Mundo/${t}` : null) },
  };
  test("a note a player edits: its name and its token-image as the public face", async () => {
    assert.deepEqual(await newTokenFor(host, "Mundo/Bia.md"), { size: 1, name: "Bia", image: "Mundo/Bia token.png", rest: {} });
  });
  test("no picture named, or no player edits it: no picture (a monster stays hidden)", async () => {
    assert.deepEqual(await newTokenFor(host, "Mundo/Caio.md"), { size: 1, name: "Caio", rest: {} });
    assert.deepEqual(await newTokenFor(host, "Mundo/Goblin.md"), { size: 1, rest: {} });
    assert.deepEqual(await newTokenFor({ ...host, tokens: undefined }, "Mundo/Bia.md"), { size: 1, rest: {} });
  });
});

// A table tool's own line goes when the tool closes (the real-app round of
// 2026-11-19: a teleport point's description and the walls' "Esse ponto não
// está numa cena." stood into Jogar).
describe("a tool's own line", () => {
  test("put away when the tool closes, if the bar still shows it", () => {
    let shown = "";
    done.sayTool((t) => (shown = t), "Esse ponto não está numa cena.");
    const b = { textContent: shown };
    done.toolClosed(b);
    assert.equal(b.textContent, "");
  });
  test("later words stay; a second close changes nothing", () => {
    done.sayTool(() => undefined, "Ponto de teleporte: ida e volta, visível aos jogadores");
    const b = { textContent: "Salvo." };
    done.toolClosed(b);
    assert.equal(b.textContent, "Salvo.");
    const c = { textContent: "Ponto de teleporte: ida e volta, visível aos jogadores" };
    done.toolClosed(c);
    assert.equal(c.textContent, "Ponto de teleporte: ida e volta, visível aos jogadores");
    done.toolClosed(null);
  });
});
