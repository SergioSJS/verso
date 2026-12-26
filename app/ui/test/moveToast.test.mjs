// A move in the file tree said, with its Desfazer, and taken back by ⌘Z
// (the maintainer's test of 2026-11-18: a note moved by a drag in the tree,
// and Ctrl+Z did nothing), the parts with no DOM: the line's words in both
// languages — what moved, where to, and what did not, with why — and which
// keys ask for undo and redo on a Mac and off one; and the keys taken one
// at a time, a ⌘Z pressed while a redo still runs waiting for it.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/moveToastStrings.ts", "src/undoKey.ts", "src/tree/undoTurns.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/moveToast",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { moveToastStrings, moveLine } = await import("./.bundles/moveToast/moveToastStrings.mjs");
const { undoCommandOf } = await import("./.bundles/moveToast/undoKey.mjs");
const { undoTurns } = await import("./.bundles/moveToast/tree/undoTurns.mjs");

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

describe("Undo and redo one at a time (tree/undoTurns.ts)", () => {
  // A stack of one move as files.ts keeps it, each step ending when the
  // test says (`end`), and what ran, in order.
  const tree = () => {
    const st = { last: "move", undone: null, log: [], ends: [], running: 0, most: 0 };
    const turns = undoTurns((c) => {
      const step = c === "undo" ? st.last : st.undone;
      if (!step) return null;
      [st.last, st.undone] = c === "undo" ? [null, step] : [step, null];
      st.log.push(`${c} starts`);
      st.running += 1;
      st.most = Math.max(st.most, st.running);
      return new Promise((done) => st.ends.push((ok = true) => {
        st.running -= 1;
        st.log.push(`${c} ends`);
        if (!ok) [st.last, st.undone] = c === "undo" ? [step, null] : [null, step];
        done(ok);
      }));
    });
    const end = async (ok) => {
      st.ends.shift()(ok);
      await new Promise((r) => setTimeout(r, 0));
    };
    return { st, turns, end };
  };

  test("⌘Z pressed while a redo still runs is kept, and runs once the redo ends", async () => {
    const { st, turns, end } = tree();
    assert.equal(turns.ask("undo"), true);
    await end();
    assert.equal(turns.ask("redo"), true);
    // The redo is still moving the files: the ⌘Z is taken, not dropped…
    assert.equal(turns.ask("undo"), true);
    assert.deepEqual(st.log, ["undo starts", "undo ends", "redo starts"]);
    // …and runs after it, never beside it.
    await end();
    assert.deepEqual(st.log, ["undo starts", "undo ends", "redo starts", "redo ends", "undo starts"]);
    await end();
    assert.equal(st.most, 1);
    assert.equal(st.last, null);
    assert.equal(st.undone, "move");
    assert.equal(turns.busy(), false);
  });

  test("two ⌘Z in a row: one move back, the second finds nothing and moves nothing", async () => {
    const { st, turns, end } = tree();
    turns.ask("undo");
    turns.ask("undo");
    await end();
    assert.deepEqual(st.log, ["undo starts", "undo ends"]);
    assert.equal(turns.busy(), false);
    assert.equal(turns.ask("undo"), false);
  });

  test("a key with nothing to do, waiting, passes to the next one", async () => {
    const { st, turns, end } = tree();
    turns.ask("undo");
    turns.ask("undo");
    turns.ask("redo");
    await end();
    assert.deepEqual(st.log, ["undo starts", "undo ends", "redo starts"]);
    await end();
    assert.equal(st.last, "move");
  });

  test("a move back that fails forgets the keys waiting (its failure is said)", async () => {
    const { st, turns, end } = tree();
    turns.ask("undo");
    turns.ask("redo");
    await end(false);
    assert.deepEqual(st.log, ["undo starts", "undo ends"]);
    assert.equal(turns.busy(), false);
    assert.equal(st.last, "move");
  });

  test("another folder (or a press in an editor) forgets the keys waiting", async () => {
    const { st, turns, end } = tree();
    turns.ask("undo");
    turns.ask("redo");
    turns.clear();
    await end();
    assert.deepEqual(st.log, ["undo starts", "undo ends"]);
  });
});
