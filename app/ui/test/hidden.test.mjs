// Hiding things from the players (ADR 0121 step T5): the pure parts — the
// flag a drawn element, a card and an arrow keep, the count, and "new items
// hidden": what is placed while the mode is on goes out hidden in the very
// update that first carries it, and what the room brought in or the file
// held is never touched.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: 'export * from "./src/board/hidden"; export * from "./src/board/hiddenStrings";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/hidden.test-bundle.mjs",
  logLevel: "error",
});
const h = await import("./.bundles/hidden.test-bundle.mjs");

const drawn = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, version: 1, ...extra });
const card = (id, verso) => ({ id, type: "embeddable", x: 0, y: 0, width: 10, height: 10, customData: { canvas: { id, type: "text", text: "a", x: 0, y: 0, width: 10, height: 10, ...(verso ? { verso } : {}) } } });
const mark = (e) => h.withHidden(e, true);

describe("the flag", () => {
  test("a drawn element keeps it under customData.verso, and loses it cleanly", () => {
    const e = drawn("d", { customData: { keep: 1 } });
    const on = h.withHidden(e, true);
    assert.deepEqual(on.customData, { keep: 1, verso: { secret: true } });
    assert.equal(h.isHidden(on), true);
    const off = h.withHidden(on, false);
    assert.deepEqual(off.customData, { keep: 1 });
    assert.equal(h.isHidden(off), false);
    assert.equal(e.customData.verso, undefined, "the original is untouched");
  });
  test("an element with no customData gets none back when shown again", () => {
    const off = h.withHidden(h.withHidden(drawn("d"), true), false);
    assert.deepEqual(off.customData, {});
  });
  test("a card or an arrow keeps it on its canvas data, other verso keys kept", () => {
    const c = card("c", { pin: true });
    const on = h.withHidden(c, true);
    assert.deepEqual(on.customData.canvas.verso, { pin: true, secret: true });
    assert.equal(h.isHidden(on), true);
    assert.deepEqual(h.withHidden(on, false).customData.canvas.verso, { pin: true });
    const edge = { id: "e", type: "arrow", x: 0, y: 0, width: 1, height: 1, customData: { canvas: { id: "e", fromNode: "a", toNode: "b" } } };
    assert.equal(h.withHidden(edge, true).customData.canvas.verso.secret, true);
  });
  test("anything but false or null counts as set, as the core reads it", () => {
    assert.equal(h.isHidden(drawn("d", { customData: { verso: { secret: "yes" } } })), true);
    assert.equal(h.isHidden(drawn("d", { customData: { verso: { secret: false } } })), false);
    assert.equal(h.isHidden(drawn("d", { customData: { verso: { secret: null } } })), false);
  });
  test("a scene's frame and a deleted element cannot be hidden", () => {
    assert.equal(h.canHide({ id: "f", type: "frame", x: 0, y: 0, width: 1, height: 1 }), false);
    assert.equal(h.canHide(drawn("d", { isDeleted: true })), false);
    assert.equal(h.canHide(drawn("d")), true);
    // A fog item (ADR 0121 T11a′) is never served whatever it holds: no
    // flag, never counted, never born hidden.
    const fog = drawn("f", { customData: { verso: { fog: { of: "s", n: 1, op: ["all", "cover"] } } } });
    assert.equal(h.canHide(fog), false);
    assert.equal(h.hiddenCount([fog]), 0);
    const memory = h.newBorn([]);
    assert.equal(h.pass([fog], memory, true, mark).changed, false);
  });
  test("the count is of the ones marked", () => {
    assert.equal(h.hiddenCount([drawn("a"), mark(drawn("b")), mark(card("c")), mark(drawn("d", { isDeleted: true }))]), 2);
  });
});

describe("new items hidden", () => {
  test("off: nothing is touched, and nothing is born", () => {
    const m = h.newBorn([drawn("old")]);
    const r = h.pass([drawn("old"), drawn("new")], m, false, mark);
    assert.equal(r.changed, false);
    assert.equal(m.born.size, 0);
    assert.ok(m.seen.has("new"));
  });
  test("on: what is new goes out hidden at its first appearance; what was there is not touched", () => {
    const m = h.newBorn([drawn("old")]);
    const first = drawn("new");
    const r = h.pass([drawn("old"), first], m, true, mark);
    assert.equal(r.changed, true);
    assert.equal(h.isHidden(r.elements[0]), false);
    assert.equal(h.isHidden(r.elements[1]), true, "the first version out carries the flag");
    assert.equal(h.isHidden(first), false, "the board's own element is a copy away");
  });
  test("a new one every frame of its drawing goes out hidden, and so does its redo", () => {
    const m = h.newBorn([]);
    for (let v = 1; v < 5; v++) {
      const r = h.pass([drawn("s", { version: v, width: v })], m, true, mark);
      assert.equal(h.isHidden(r.elements[0]), true);
    }
    // The mode off again: the one born stays hidden, a newer one is not.
    const r = h.pass([drawn("s", { version: 9 }), drawn("t")], m, false, mark);
    assert.equal(h.isHidden(r.elements[0]), true);
    assert.equal(h.isHidden(r.elements[1]), false);
  });
  test("once the board holds the flag, nothing more is copied", () => {
    const m = h.newBorn([]);
    const hidden = mark(drawn("n"));
    h.pass([drawn("n")], m, true, mark);
    const r = h.pass([hidden], m, true, mark);
    assert.equal(r.changed, false);
    assert.equal(r.elements[0], hidden);
  });
  test("what the room brought in is never born, though the mode is on", () => {
    const m = h.newBorn([]);
    h.seenFromRoom(m, ["theirs"]);
    const r = h.pass([drawn("theirs"), drawn("mine")], m, true, mark);
    assert.equal(h.isHidden(r.elements[0]), false);
    assert.equal(h.isHidden(r.elements[1]), true);
  });
  test("a card or a pin born is hidden on its canvas data", () => {
    const m = h.newBorn([]);
    const r = h.pass([card("p", { pin: true })], m, true, mark);
    assert.equal(r.elements[0].customData.canvas.verso.secret, true);
    assert.equal(r.elements[0].customData.canvas.verso.pin, true);
  });
  test("a scene's frame is never hidden by it", () => {
    const m = h.newBorn([]);
    const r = h.pass([{ id: "f", type: "frame", x: 0, y: 0, width: 1, height: 1 }], m, true, mark);
    assert.equal(r.changed, false);
  });
  test("shown by the game master, it is no longer held hidden: the id leaves `born` at the caller", () => {
    const m = h.newBorn([]);
    h.pass([drawn("n")], m, true, mark);
    m.born.delete("n");
    const r = h.pass([drawn("n", { version: 3 })], m, false, mark);
    assert.equal(h.isHidden(r.elements[0]), false);
  });
});

describe("words", () => {
  test("both languages, with a count that agrees", () => {
    for (const lang of ["pt-BR", "en"]) {
      const s = h.hiddenStrings(lang);
      assert.ok(s.showAllAsk(1) !== s.showAllAsk(3));
      assert.ok(s.showAllAsk(3).includes("3"));
      assert.ok(s.newHidden && s.showAll && s.hide);
    }
    assert.equal(h.hiddenStrings("pt-BR").newHidden, "Novos itens escondidos");
    assert.equal(h.hiddenStrings("en").showAll, "Show everything hidden");
  });
});
