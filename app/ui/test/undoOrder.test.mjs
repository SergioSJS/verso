// ⌘Z's one order on a board (the maintainer's decision of 2026-11-19,
// "ctrl+z deveria desfazer movimento de token também, mesmo no modo
// Jogar"): the board's steps and this window's own token moves taken back
// newest first, a move another person moved the token after dropped, and a
// token's drag on the board read as one move (undoOrder.ts, useUndo.ts).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/undoOrder.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/undoOrder",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { UndoOrder, samePt, draggedToken } = await import("./.bundles/undoOrder/undoOrder.mjs");

const move = (id, fx, tx, extra = {}) => ({ id, from: { x: fx, y: 0 }, to: { x: tx, y: 0 }, via: null, judged: false, ...extra });
const always = () => true;

describe("the one order of undo", () => {
  test("the newest step is taken back first, a board step or a move alike", () => {
    const o = new UndoOrder();
    o.sync(1, 0); // a wall drawn
    o.own(move("t1", 0, 70));
    o.sync(2, 0); // a fog stroke after the move
    assert.deepEqual(o.nextUndo(always), { kind: "x" });
    const m = o.nextUndo(always);
    assert.equal(m.kind, "m");
    assert.equal(m.move.id, "t1");
    assert.deepEqual(o.nextUndo(always), { kind: "x" });
    assert.equal(o.nextUndo(always), null);
  });

  test("a move whose token another person moved since is dropped, never taken back", () => {
    const o = new UndoOrder();
    o.own(move("t1", 0, 70));
    o.own(move("t2", 0, 140));
    const stands = (m) => m.id !== "t2"; // she moved t2 after him
    const m = o.nextUndo(stands);
    assert.equal(m.move.id, "t1");
    assert.equal(o.nextUndo(stands), null);
  });

  test("a move taken back is given again by redo; a new move ends the redo", () => {
    const o = new UndoOrder();
    o.own(move("t1", 0, 70));
    const m = o.nextUndo(always);
    o.undone(m);
    assert.equal(o.ownRedo(), true);
    const r = o.nextRedo(always);
    assert.equal(r.move.id, "t1");
    o.redone(r);
    assert.equal(o.ownUndo(), true);
    o.undone(o.nextUndo(always));
    o.own(move("t1", 0, 35));
    assert.equal(o.ownRedo(), false);
  });

  test("a refused undo stays this window's last move", () => {
    const o = new UndoOrder();
    o.own(move("t1", 0, 70));
    o.keptUndo(o.nextUndo(always));
    assert.equal(o.nextUndo(always).move.id, "t1");
  });

  test("a new board step ends the moves to redo, and the board's lost steps go", () => {
    const o = new UndoOrder();
    o.own(move("t1", 0, 70));
    o.undone(o.nextUndo(always));
    assert.equal(o.sync(1, 0), true);
    assert.equal(o.ownRedo(), false);
    // The board's history cleared (the file read again): its steps leave the order.
    o.sync(0, 0);
    assert.equal(o.nextUndo(always), null);
  });

  test("a teleport's landing ends the move there and its way back starts at the point", () => {
    const o = new UndoOrder();
    o.own(move("t1", 0, 70));
    assert.equal(o.landed("t1", { x: 70, y: 0 }, { x: 900, y: 40 }), true);
    const m = o.nextUndo(always).move;
    assert.deepEqual(m.to, { x: 900, y: 40 });
    assert.deepEqual(m.via, { x: 70, y: 0 });
    assert.equal(o.landed("t9", { x: 1, y: 1 }, { x: 2, y: 2 }), false);
  });

  test("places within a hundredth are one", () => {
    assert.equal(samePt({ x: 1, y: 1 }, { x: 1.004, y: 0.996 }), true);
    assert.equal(samePt({ x: 1, y: 1 }, { x: 1.5, y: 1 }), false);
  });
});

describe("a token's drag read from the board's step", () => {
  const step = (updated, more = {}) => ({ type: "durable", delta: { elements: { added: {}, removed: {}, updated, ...more } } });
  test("one token moved, snap and its scene included: a move", () => {
    const d = draggedToken(step({ t1: { deleted: { x: 0, y: 10, frameId: null }, inserted: { x: 70, y: 10, frameId: "s" } } }), { x: 70, y: 10 });
    assert.deepEqual(d, { id: "t1", from: { x: 0, y: 10 }, to: { x: 70, y: 10 } });
  });
  test("the card's record handed again the same (as a drag does) is no change", () => {
    const canvas = { canvas: { id: "t1", x: 140, verso: { token: { size: 1 } } } };
    const d = draggedToken(step({ t1: { deleted: { customData: canvas, x: 140, version: 3 }, inserted: { customData: structuredClone(canvas), x: 210, version: 12 } } }), { x: 210, y: 140 });
    assert.deepEqual(d, { id: "t1", from: { x: 140, y: 140 }, to: { x: 210, y: 140 } });
    const other = { canvas: { id: "t1", x: 140, verso: { token: { size: 2 } } } };
    assert.equal(draggedToken(step({ t1: { deleted: { customData: canvas, x: 140 }, inserted: { customData: other, x: 210 } } }), { x: 210, y: 140 }), null);
  });
  test("a move sent and refused leaves the order", () => {
    const o = new UndoOrder();
    o.own({ ...{ id: "t1", from: { x: 0, y: 0 }, to: { x: 70, y: 0 }, via: null, judged: true }, seq: 1 });
    o.own({ id: "t1", from: { x: 70, y: 0 }, to: { x: 140, y: 0 }, via: null, judged: true, seq: 2 });
    o.drop(2);
    assert.equal(o.nextUndo(() => true).move.seq, 1);
  });
  test("a move along one axis keeps the other", () => {
    assert.deepEqual(draggedToken(step({ t1: { deleted: { y: 0 }, inserted: { y: 70 } } }), { x: 35, y: 70 }), { id: "t1", from: { x: 35, y: 0 }, to: { x: 35, y: 70 } });
  });
  test("anything else changed, two elements, or one added: not a move", () => {
    assert.equal(draggedToken(step({ t1: { deleted: { x: 0, width: 70 }, inserted: { x: 70, width: 140 } } }), { x: 0, y: 0 }), null);
    const at = { x: 0, y: 0 };
    assert.equal(draggedToken(step({ t1: { deleted: { x: 0 }, inserted: { x: 70 } }, t2: { deleted: { x: 0 }, inserted: { x: 70 } } }), at), null);
    assert.equal(draggedToken(step({ t1: { deleted: { x: 0 }, inserted: { x: 70 } } }, { added: { n: {} } }), at), null);
    assert.equal(draggedToken(step({ t1: { deleted: { frameId: null }, inserted: { frameId: "s" } } }), at), null);
  });
});

describe("a group stepped by the arrows (the triage of 2026-11-19)", () => {
  test("one press's moves of several tokens are one step back, and one step again", () => {
    const o = new UndoOrder();
    o.own(move("solo", 0, 70));
    o.own(move("ana", 0, 50, { group: 1 }));
    o.own(move("bia", 0, 50, { group: 1 }));
    o.own(move("ana", 50, 100, { group: 2 }));
    o.own(move("bia", 50, 100, { group: 2 }));
    const back = o.nextUndoGroup(always);
    assert.deepEqual(back.map((m) => `${m.move.id}@${m.move.group}`), ["bia@2", "ana@2"]);
    for (let i = back.length - 1; i >= 0; i--) o.undone(back[i]);
    const again = o.nextRedoGroup(always);
    assert.deepEqual(again.map((m) => `${m.move.id}@${m.move.group}`).sort(), ["ana@2", "bia@2"]);
    for (let i = again.length - 1; i >= 0; i--) o.redone(again[i]);
    // Then the press before it, then the lone move.
    for (const want of [["bia@2", "ana@2"], ["bia@1", "ana@1"], ["solo@undefined"]]) {
      const got = o.nextUndoGroup(always).map((m) => `${m.move.id}@${m.move.group}`);
      assert.deepEqual(got.sort(), [...want].sort());
    }
    assert.deepEqual(o.nextUndoGroup(always), []);
  });

  test("a token of the group another person moved since is dropped, the rest taken back", () => {
    const o = new UndoOrder();
    o.own(move("ana", 0, 50, { group: 1 }));
    o.own(move("bia", 0, 50, { group: 1 }));
    const back = o.nextUndoGroup((m) => m.id !== "ana");
    assert.deepEqual(back.map((m) => m.move.id), ["bia"]);
    assert.equal(o.ownUndo(), false);
  });

  test("a board step between two groups is its own step", () => {
    const o = new UndoOrder();
    o.own(move("ana", 0, 50, { group: 1 }));
    o.sync(1, 0);
    o.own(move("bia", 0, 50, { group: 2 }));
    assert.deepEqual(o.nextUndoGroup(always).map((m) => m.move.id), ["bia"]);
    assert.deepEqual(o.nextUndoGroup(always).map((m) => m.kind), ["x"]);
    assert.deepEqual(o.nextUndoGroup(always).map((m) => m.move.id), ["ana"]);
  });
});
