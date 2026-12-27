// Two people write one value of a shared note at the same moment
// (src/collabValue.ts; the review of 2026-12-22: "hp_current: 1515").
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import * as Y from "yjs";
import { settled, ValueWrites } from "../src/collabValue.ts";

// The clock is the test's own: with the real one, a busy computer ran the
// windows' waits after the test had looked (2026-12-26).
mock.timers.enable({ apis: ["setTimeout"] });
const later = (ms) => {
  for (let i = 0; i < ms; i++) mock.timers.tick(1);
};

test("what two values written at once make together", () => {
  assert.equal(settled("16", ["15", "15"]), "14", "both blows count");
  assert.equal(settled("16", ["15", "12"]), "11");
  assert.equal(settled("3", ["0", "1"]), "0", "never under zero");
  assert.equal(settled("3", ["-2", "2"]), "-3", "but where under zero is a value");
  assert.equal(settled("10", ["12", "11"]), "12", "never over the greatest written");
  assert.equal(settled("10", ["12", "8"]), "10", "a cure and a blow");
  assert.equal(settled('"16"', ['"15"', '"14"']), '"13"');
  assert.equal(settled("false", ["true", "true"]), "true");
  assert.equal(settled("", ["\nhp_current: 15", "\nhp_current: 12"]), "\nhp_current: 12");
  assert.equal(settled("16", ["15"]), null);
  assert.equal(settled("16", ["15", "abc"]), null);
});

/** Windows of one room, their updates held until `mix`. */
function room(text, ids, wait) {
  const first = new Y.Doc();
  first.clientID = 1000;
  first.getText("verso").insert(0, text);
  const wins = ids.map((id) => {
    const doc = new Y.Doc();
    doc.clientID = id;
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(first));
    const t = doc.getText("verso");
    const said = [];
    const win = { doc, t, said, out: [], values: new ValueWrites(t, (v) => said.push(v), wait) };
    doc.on("update", (u, origin) => origin !== "remote" && win.out.push(u));
    return win;
  });
  const mix = () => {
    const all = wins.map((w) => w.out.splice(0));
    wins.forEach((w, i) => all.forEach((us, j) => i !== j && us.forEach((u) => Y.applyUpdate(w.doc, u, "remote"))));
  };
  const write = (w, was, now) => {
    const at = w.t.toString().indexOf(was);
    w.doc.transact(() => {
      w.t.delete(at, was.length);
      w.t.insert(at, now);
    });
    w.values.wrote(at, was, now);
  };
  return { wins, mix, write, close: () => wins.forEach((w) => w.values.close()) };
}

test("two blows at the same moment: one number in every window, both counted, said once", () => {
  for (const ids of [[1, 2], [2, 1]]) {
    const r = room("hp: 16\nhp_current: 16\n", ids, 40);
    const [a, b] = r.wins;
    const cut = (w) => {
      const at = w.t.toString().lastIndexOf("16");
      w.doc.transact(() => {
        w.t.delete(at, 2);
        w.t.insert(at, "15");
      });
      w.values.wrote(at, "16", "15");
    };
    cut(a);
    cut(b);
    r.mix();
    assert.match(a.t.toString(), /hp_current: 1515/);
    later(10);
    r.mix();
    later(80);
    r.mix();
    for (const w of r.wins) assert.equal(w.t.toString(), "hp: 16\nhp_current: 14\n");
    assert.equal(a.said.length + b.said.length, 1);
    r.close();
  }
});

test("the first window gone, the other settles it", () => {
  const r = room("hp_current: 16\n", [1, 2], 40);
  const [a, b] = r.wins;
  r.write(a, "16", "15");
  r.write(b, "16", "13");
  a.values.close();
  r.mix();
  later(80);
  r.mix();
  for (const w of r.wins) assert.equal(w.t.toString(), "hp_current: 12\n");
  r.close();
});

test("one after the other, and a digit typed beside it, are no conflict", () => {
  const r = room("hp_current: 16\n", [1, 2], 20);
  const [a, b] = r.wins;
  r.write(a, "16", "15");
  r.mix();
  r.write(b, "15", "14");
  r.mix();
  later(50);
  r.mix();
  assert.equal(a.t.toString(), "hp_current: 14\n");
  b.t.insert("hp_current: 14".length, "0");
  r.mix();
  later(50);
  r.mix();
  for (const w of r.wins) assert.equal(w.t.toString(), "hp_current: 140\n");
  r.close();
});

// One person's −1 pressed twice before the other's −1 is heard: her second
// value stands where her first did, which stood where the other's does. It
// was taken for text of its own, and the sheet kept "1415" (2026-12-22).
test("two blows of one person against one of another: all three counted, whoever the room puts first", () => {
  for (const ids of [[1, 2], [2, 1]]) {
    const r = room("hp_current: 16\n", ids, 40);
    const [a, b] = r.wins;
    r.write(a, "16", "15");
    r.write(a, "15", "14");
    r.write(b, "16", "15");
    r.mix();
    later(10);
    r.mix();
    later(80);
    r.mix();
    for (const w of r.wins) assert.equal(w.t.toString(), "hp_current: 13\n", `ids ${ids}`);
    assert.equal(a.said.length + b.said.length, 1);
    r.close();
  }
});

test("three blows against two, and one over a value the other had seen", () => {
  for (const ids of [[1, 2], [2, 1]]) {
    const r = room("hp_current: 16\n", ids, 40);
    const [a, b] = r.wins;
    r.write(a, "16", "15");
    r.mix();
    r.write(a, "15", "14");
    r.write(a, "14", "13");
    r.write(a, "13", "12");
    r.write(b, "15", "14");
    r.write(b, "14", "13");
    r.mix();
    later(10);
    r.mix();
    later(80);
    r.mix();
    for (const w of r.wins) assert.equal(w.t.toString(), "hp_current: 10\n", `ids ${ids}`);
    r.close();
  }
});

test("the window that wrote twice is gone: the other settles it all the same", () => {
  const r = room("hp_current: 16\n", [1, 2], 40);
  const [a, b] = r.wins;
  r.write(a, "16", "15");
  r.write(a, "15", "14");
  r.write(b, "16", "15");
  a.values.close();
  r.mix();
  later(80);
  r.mix();
  for (const w of r.wins) assert.equal(w.t.toString(), "hp_current: 13\n");
  r.close();
});
