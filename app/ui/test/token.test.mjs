// Tokens on the board (ADR 0121 step T4): a note's card marked a token and
// back, its keys (each served by the core's `canvas_token`), its picture in
// the decided order (its own, the note's `token-image`, the initials), the
// coarse states of its bar, numbering per viewer over what that viewer was
// served (never a number that counts a hidden token), the note's first
// tracker read and written alone, the box drawn with nothing round the
// circle, the outline leaving tokens to their own list, the words in both
// languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/tokenBar.ts", "src/board/tokenStrings.ts", "src/board/model.ts", "src/board/tokenSelection.ts", "src/board/tokenNumbers.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/token",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const tk = await import("./.bundles/token/token.mjs");
const bar = await import("./.bundles/token/tokenBar.mjs");
const { tokenStrings } = await import("./.bundles/token/tokenStrings.mjs");
const model = await import("./.bundles/token/model.mjs");
const sel = await import("./.bundles/token/tokenSelection.mjs");
const nums = await import("./.bundles/token/tokenNumbers.mjs");

const card = (id, file, token, extra = {}) => ({ id, type: "file", file, x: 0, y: 0, width: 70, height: 70, ...(token ? { verso: { token } } : {}), ...extra });
const el = (node, i) => ({ id: node.id, type: "embeddable", x: node.x, y: node.y, width: node.width, height: node.height, index: `a${i}`, isDeleted: false, customData: { canvas: node } });

describe("A token's data", () => {
  test("made, read and taken back, other keys kept", () => {
    const n = card("t", "Goblin.md", null, { verso: { background: "#ffeeaa" } });
    assert.equal(tk.canBeToken(n), true);
    assert.equal(tk.canBeToken(card("p", "Mapa.png")), false);
    const t = tk.withToken(n, { size: 2, name: " Vulto ", image: "Rostos/v.webp", bar: true, state: "hurt", rest: { later: 1 } });
    assert.deepEqual(t.verso, { background: "#ffeeaa", token: { later: 1, size: 2, name: "Vulto", image: "Rostos/v.webp", bar: true, state: "hurt" } });
    const read = tk.tokenOf(t);
    assert.equal(read.size, 2);
    assert.equal(read.name, "Vulto");
    assert.deepEqual(read.rest, { later: 1 });
    assert.equal(tk.canBeToken(t), false);
    // The bar off: no state written.
    assert.equal("state" in tk.tokenData({ size: 1, state: "down", rest: {} }), false);
    const back = tk.withToken(t, null);
    assert.deepEqual(back.verso, { background: "#ffeeaa" });
    assert.equal("verso" in tk.withToken(card("x", "A.md", { size: 1 }), null), false);
    // Bounded and fails soft on odd values.
    assert.equal(tk.tokenOf(card("x", "A.md", { size: 99 })).size, tk.MAX_SIZE);
    assert.equal(tk.tokenOf(card("x", "A.md", { size: "big", state: "zq" })).state, undefined);
    assert.equal(tk.tokenOf(card("x", "A.md", null)), null);
  });

  test("every key the board writes under verso.token is one the core serves", () => {
    const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_token.rs", import.meta.url), "utf8");
    const m = /pub const PUBLIC_TOKEN_KEYS: \[&str; \d+\]\s*=\s*\[([^\]]*)\]/.exec(rust);
    const served = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    assert.deepEqual([...tk.TOKEN_KEYS].sort(), [...served].sort());
    const states = /pub const STATES: \[&str; \d+\]\s*=\s*\[([^\]]*)\]/.exec(rust);
    assert.deepEqual([...states[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]), [...tk.STATES]);
  });

  test("every other key it writes there is one the core classes as the game master's alone", () => {
    const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_token.rs", import.meta.url), "utf8");
    const listOf = (name) => [...new RegExp(`pub const ${name}: \\[&str; \\d+\\]\\s*=\\s*\\[([^\\]]*)\\]`).exec(rust)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const held = listOf("HELD_TOKEN_KEYS");
    assert.deepEqual([...tk.HELD_KEYS].sort(), [...held].sort());
    for (const k of held) assert.ok(!listOf("PUBLIC_TOKEN_KEYS").includes(k), `${k} both served and held`);
    // The number: served as the board says, never as written (decided 2026-12-06).
    assert.deepEqual([...tk.BOARD_KEYS].sort(), listOf("BOARD_TOKEN_KEYS").sort());
    // A token with every setting the board writes: each key classed.
    let t = { size: 2, name: "Vulto", image: "a.png", bar: true, state: "hurt", rest: { hp: { current: 3 }, vision: { range: 6 }, party: true, auras: [{ radius: 1, color: "#2f9e44", seen: "all" }] } };
    t = tk.withNumber(tk.withBarChoice(t, { main: "mana", second: "sanidade" }), 2);
    // The auras: served per viewer through their own allowlist (token_aura.rs).
    const classed = new Set([...listOf("PUBLIC_TOKEN_KEYS"), ...held, ...listOf("JUDGED_TOKEN_KEYS"), ...listOf("BOARD_TOKEN_KEYS")]);
    for (const k of Object.keys(tk.tokenData(t))) assert.ok(classed.has(k), `verso.token.${k} is not classed by the core`);
  });

  test("its box shows nothing round the circle, and keeps no colour of the box", () => {
    const n = card("t", "Goblin.md", { size: 1 }, { color: "4" });
    const e = model.nodeElement(n);
    assert.equal(e.strokeColor, "transparent");
    assert.equal(e.backgroundColor, "transparent");
    const doc = { nodes: [n], edges: [] };
    const els = model.toElements(doc).map((x) => ({ isDeleted: false, ...x }));
    const written = model.fromElements(els, doc);
    assert.equal(written.nodes[0].color, "4");
  });
});

describe("Its picture and name", () => {
  test("the note's token-image property, as a link or a path", () => {
    assert.equal(tk.notePicture('---\ntipo: criatura\ntoken-image: "[[Goblin.webp]]"\n---\n# Goblin'), "Goblin.webp");
    assert.equal(tk.notePicture("---\ntoken-image: ![[Rostos/g.png|rosto]]\n---\n"), "Rostos/g.png");
    assert.equal(tk.notePicture("---\ntoken-image: Rostos/g.png\n---\n"), "Rostos/g.png");
    assert.equal(tk.notePicture("---\ntoken: 3\n---\n"), null, "a game's token count is not a picture");
    assert.equal(tk.notePicture("# no frontmatter\ntoken-image: x.png"), null);
  });

  test("the order: the token's own, then the note's, then the initials", () => {
    assert.equal(tk.pictureOf({ size: 1, image: "own.png", rest: {} }, "note.png"), "own.png");
    assert.equal(tk.pictureOf({ size: 1, rest: {} }, "note.png"), "note.png");
    assert.equal(tk.pictureOf({ size: 1, rest: {} }, null), null);
    assert.equal(tk.initials("Goblin chefe"), "GC");
    assert.equal(tk.initials("ana"), "A");
    assert.equal(tk.initials("  "), "?");
  });

  test("a face-only token reads its face's name, never a note's", () => {
    const face = { id: "t", type: "text", text: "Vulto", x: 0, y: 0, width: 70, height: 70, verso: { locked: true, token: { size: 1, name: "Vulto" } } };
    assert.equal(tk.isFaceOnly(face), true);
    assert.equal(tk.shownName(face), "Vulto");
    assert.equal(tk.tokenNote(face), null);
    assert.equal(tk.shownName(card("t", "Monstros/Goblin.md", { size: 1, name: "Vulto" })), "Goblin");
  });
});

describe("Numbering per viewer", () => {
  test("counted over what the viewer was served, in the board's order", () => {
    const gm = [card("a", "Goblin.md", { size: 1, name: "Goblin" }), card("b", "Goblin.md", { size: 1 }, { verso: { token: { size: 1 }, secret: true } }), card("c", "Goblin.md", { size: 1, name: "Goblin" })].map(el);
    const labels = tk.labelsOf(gm);
    assert.equal(labels.own.get("a"), "Goblin 1");
    assert.equal(labels.own.get("c"), "Goblin 3");
    // The players read the face that says its note's name by the number
    // shown here, the hidden one's gap and all (decided 2026-12-06); the
    // hidden one and the faceless one are not theirs.
    assert.equal(labels.players.get("c"), "Goblin 3");
    assert.equal(labels.players.has("b"), false);
    // A player served the faces only: two, numbered 1 and 2 — no gap.
    const face = (id) => ({ id, type: "text", text: "Goblin", x: 0, y: 0, width: 70, height: 70, verso: { locked: true, token: { size: 1, name: "Goblin" } } });
    const player = tk.labelsOf([face("a"), face("c")].map(el));
    assert.deepEqual([...player.own.values()], ["Goblin 1", "Goblin 2"]);
    // A name held once is not numbered.
    assert.equal(tk.numbered([{ id: "x", name: "Ana" }]).get("x"), "Ana");
  });
});

// Numbers that stay put mid-fight (Atlas bug hunt 2026-12-03): each window
// keeps the numbers it showed on a board; a newcomer takes the next, a
// number given is never given again, nobody is renumbered.
describe("Numbers stay put in a window", () => {
  const gob = (id) => ({ id, name: "Goblin" });
  const said = (m) => Object.fromEntries(m);
  test("a goblin taken off: the others keep theirs, the next one takes a new number", () => {
    const memo = new tk.Numbering();
    assert.deepEqual(said(tk.numbered([gob("g1"), gob("g2"), gob("g3")], memo)), { g1: "Goblin 1", g2: "Goblin 2", g3: "Goblin 3" });
    assert.deepEqual(said(tk.numbered([gob("g2"), gob("g3")], memo)), { g2: "Goblin 2", g3: "Goblin 3" });
    assert.deepEqual(said(tk.numbered([gob("g2"), gob("g3"), gob("g4")], memo)), { g2: "Goblin 2", g3: "Goblin 3", g4: "Goblin 4" });
  });
  test("a hidden goblin shown to a player: hers keep their numbers, it takes the next, no gap before", () => {
    const memo = new tk.Numbering();
    // Served a and c (b, earlier in the board's order, hidden): 1 and 2.
    assert.deepEqual(said(tk.numbered([gob("a"), gob("c")], memo)), { a: "Goblin 1", c: "Goblin 2" });
    assert.deepEqual(said(tk.numbered([gob("a"), gob("b"), gob("c")], memo)), { a: "Goblin 1", b: "Goblin 3", c: "Goblin 2" });
  });
  test("out of sight and back: the same number", () => {
    const memo = new tk.Numbering();
    tk.numbered([gob("a"), gob("b"), gob("c")], memo);
    assert.deepEqual(said(tk.numbered([gob("b"), gob("c")], memo)), { b: "Goblin 2", c: "Goblin 3" });
    assert.deepEqual(said(tk.numbered([gob("a"), gob("b"), gob("c")], memo)), { a: "Goblin 1", b: "Goblin 2", c: "Goblin 3" });
  });
  test("the board's labels, for this viewer and the players' guess, per board", () => {
    const n = tk.boardNumbering("Mesa/Cripta.canvas");
    assert.equal(tk.boardNumbering("Mesa/Cripta.canvas"), n);
    assert.notEqual(tk.boardNumbering("Mesa/Torre.canvas"), n);
    const face = (id, secret = false) => card(id, "Goblin.md", { size: 1, name: "Goblin" }, secret ? { verso: { token: { size: 1, name: "Goblin" }, secret: true } } : {});
    const gm = (b) => [face("a"), face("b", b), face("c")].map(el);
    const first = tk.labelsOf(gm(true), n);
    assert.deepEqual([first.players.get("a"), first.players.get("c")], ["Goblin 1", "Goblin 3"]);
    const shown = tk.labelsOf(gm(false), n);
    assert.deepEqual([shown.players.get("a"), shown.players.get("b"), shown.players.get("c")], ["Goblin 1", "Goblin 2", "Goblin 3"]);
    assert.deepEqual([shown.own.get("a"), shown.own.get("b"), shown.own.get("c")], ["Goblin 1", "Goblin 2", "Goblin 3"]);
  });
});

// A token's number stored on it (decided 2026-12-06, the fix round's
// review: the board, two windows of the game master, a reload and the
// initiative list each numbered for themselves): `verso.token.number`,
// held from the players (the core's HELD_TOKEN_KEYS).
describe("A token's number stored on it", () => {
  const gob = (id, number) => card(id, "Criaturas/Goblin.md", number === undefined ? { size: 1 } : { size: 1, number });
  const own = (els, memo) => {
    const l = tk.labelsOf(els.map(el), memo);
    return Object.fromEntries(els.map((n) => [n.id, l.own.get(n.id)]));
  };
  test("read as stored, whatever the board's order, the window or a reload", () => {
    const els = [gob("g3", 3), gob("g1", 1), gob("g2", 2)];
    const want = { g3: "Goblin 3", g1: "Goblin 1", g2: "Goblin 2" };
    assert.deepEqual(own(els), want, "a window with no memory (a reload)");
    const memo = { own: new tk.Numbering(), players: new tk.Numbering() };
    assert.deepEqual(own(els, memo), want);
    assert.deepEqual(own([gob("g1", 1), gob("g2", 2), gob("g3", 3)], memo), want, "reordered: nobody renumbered");
    assert.deepEqual(own([gob("g3", 3), gob("g2", 2)], memo), { g3: "Goblin 3", g2: "Goblin 2" }, "one taken off: nobody renumbered");
  });
  test("an older token with none: the numbers no token holds, in the board's order, kept after", () => {
    const memo = { own: new tk.Numbering(), players: new tk.Numbering() };
    const els = [gob("a"), gob("b", 1), gob("c")];
    assert.deepEqual(own(els, memo), { a: "Goblin 2", b: "Goblin 1", c: "Goblin 3" });
    assert.deepEqual(own(els), { a: "Goblin 2", b: "Goblin 1", c: "Goblin 3" }, "the same in a window read afresh");
    // A newcomer in this window: past every number given.
    assert.deepEqual(own([...els, gob("d")], memo).d, "Goblin 4");
    // Another window stored on c the number this one had given a.
    assert.deepEqual(own([gob("a"), gob("b", 1), gob("c", 2), gob("d")], memo), { a: "Goblin 5", b: "Goblin 1", c: "Goblin 2", d: "Goblin 4" });
  });
  test("two tokens with one number (a copy not yet given its own): the one this window knew keeps it", () => {
    const memo = { own: new tk.Numbering(), players: new tk.Numbering() };
    own([gob("g1", 1), gob("g2", 2)], memo);
    assert.deepEqual(own([gob("copy", 2), gob("g1", 1), gob("g2", 2)], memo), { copy: "Goblin 3", g1: "Goblin 1", g2: "Goblin 2" });
  });
  test("the numbers by id, for what the window writes", () => {
    const l = tk.labelsOf([gob("a"), gob("b", 4), card("x", "Ana.md", { size: 1 })].map(el));
    assert.deepEqual(Object.fromEntries(l.numbers), { a: 1, b: 4, x: 1 });
  });
  test("read, written, never a number that is not a whole one from 1", () => {
    assert.equal(tk.storedNumber({ size: 1, rest: { number: 3 } }), 3);
    for (const odd of [0, -1, 2.5, "3", null, 10000, Number.NaN]) assert.equal(tk.storedNumber({ size: 1, rest: { number: odd } }), null, String(odd));
    const t = tk.withNumber({ size: 1, name: "Vulto", rest: { hp: {} } }, 7);
    assert.deepEqual(tk.tokenData(t), { hp: {}, number: 7, size: 1, name: "Vulto" });
    assert.ok(tk.BOARD_KEYS.includes("number"), "served as the board says");
    assert.ok(!tk.HELD_KEYS.includes("number") && !tk.TOKEN_KEYS.includes("number"));
  });
  test("faces served no number (another name than their note's) are numbered by the player herself", () => {
    const face = (id) => ({ id, type: "text", text: "Goblin", x: 0, y: 0, width: 70, height: 70, verso: { locked: true, token: { size: 1, name: "Goblin" } } });
    const l = tk.labelsOf([face("a"), face("c")].map(el), undefined, true);
    assert.deepEqual([...l.own.values()], ["Goblin 1", "Goblin 2"]);
  });
  // One number for everyone at the table (decided 2026-12-06): a player's
  // window reads the number the board serves on each token (the core's
  // token_number), the gap of a hidden goblin and all.
  test("a player reads the number she is served, a gap and all, alone or not", () => {
    const face = (id, number) => ({ id, type: "text", text: "Goblin", x: 0, y: 0, width: 70, height: 70, verso: { locked: true, token: { size: 1, name: "Goblin", number } } });
    const own = (els) => Object.fromEntries(tk.labelsOf(els.map(el), { own: new tk.Numbering(), players: new tk.Numbering() }, true).own);
    // Goblin 2 hidden: hers are 1 and 3, as the game master's board says.
    assert.deepEqual(own([face("a", 1), face("c", 3)]), { a: "Goblin 1", c: "Goblin 3" });
    // Two of the three hidden: the one she sees is still Goblin 3.
    assert.deepEqual(own([face("c", 3)]), { c: "Goblin 3" });
    // A note she sees: its card read by the note's name and its number.
    assert.deepEqual(own([gob("x", 2)]), { x: "Goblin 2" });
    // A token of a name held once is served none: no number.
    assert.deepEqual(own([card("ana", "Ana.md", { size: 1 })]), { ana: "Ana" });
    // The game master's window: a token alone of its name shows no number,
    // whatever is stored on it (the first goblin placed stores 1).
    const gm = Object.fromEntries(tk.labelsOf([gob("g", 1)].map(el)).own);
    assert.deepEqual(gm, { g: "Goblin" });
  });
  test("the window's rule and the server's give one number (the core's vectors)", () => {
    const v = JSON.parse(readFileSync(new URL("../../../crates/verso-core/src/token_number_vectors.json", import.meta.url), "utf8"));
    for (const c of v.cases) {
      const els = c.nodes.map(el);
      const numbers = tk.labelsOf(els).numbers;
      const held = new Map();
      for (const t of tk.tokensOf(els)) held.set(tk.nameKey(tk.shownName(t.node)), (held.get(tk.nameKey(tk.shownName(t.node))) ?? 0) + 1);
      const got = {};
      for (const t of tk.tokensOf(els)) if ((held.get(tk.nameKey(tk.shownName(t.node))) ?? 0) > 1) got[t.el.id] = numbers.get(t.el.id);
      assert.deepEqual(got, c.numbers, c.name);
    }
  });
});

// What the game master's window writes of its tokens' numbers (decided
// 2026-12-06): only with a write of his that touches the token — placing
// it, a copy or a paste (its own next number, never its source's), a move,
// a change of its settings —, never on opening or looking (invariant 7).
describe("The numbers the game master's window stores", () => {
  const gob = (id, extra = {}) => card(id, "Criaturas/Goblin.md", { size: 1, ...extra });
  const at = (nodes, versions = {}) => nodes.map((n, i) => ({ ...el(n, i), version: versions[n.id] ?? 1 }));
  const stored = (e) => e.customData.canvas.verso.token.number;
  const of = (out, id) => stored(out.elements.find((e) => e.id === id));
  const setup = (nodes) => {
    const mem = nums.newNumberMemory();
    const memo = new tk.Numbering();
    const seen = new Set(nodes.map((n) => n.id));
    // The board as opened, then looked at: nothing written.
    const opened = nums.numberPass(at(nodes), seen, mem, memo, false);
    assert.equal(opened.changed, false);
    tk.labelsOf(at(nodes), { own: memo, players: new tk.Numbering() });
    return { mem, memo, seen };
  };
  test("opened and looked at: nothing stored, whatever is read", () => {
    const { mem, memo, seen } = setup([gob("g1"), gob("g2")]);
    const again = nums.numberPass(at([gob("g1"), gob("g2")]), seen, mem, memo, false);
    assert.equal(again.changed, false);
    // A change that is not his (the room's): nothing either.
    const moved = nums.numberPass(at([gob("g1"), gob("g2")], { g2: 2 }), seen, mem, memo, false);
    assert.equal(moved.changed, false);
  });
  test("a token he touches is given the number it shows, and only it", () => {
    const { mem, memo, seen } = setup([gob("g1"), gob("g2"), gob("g3")]);
    const out = nums.numberPass(at([gob("g1"), gob("g2"), gob("g3")], { g2: 2 }), seen, mem, memo, true);
    assert.equal(out.changed, true);
    assert.equal(of(out, "g2"), 2);
    assert.equal(of(out, "g1"), undefined);
    assert.equal(of(out, "g3"), undefined);
    // Until his own scene carries it, every scene going out does.
    const next = nums.numberPass(at([gob("g1"), gob("g2"), gob("g3")], { g2: 2 }), seen, mem, memo, false);
    assert.equal(of(next, "g2"), 2);
    // Carried: nothing more to lay on (g3 holds its own hit points since
    // g2 was touched: g1 reads the note, test/sharedHp.test.mjs).
    const carried = nums.numberPass(at([gob("g1"), gob("g2", { number: 2, hp: {} }), gob("g3", { hp: {} })], { g2: 3 }), seen, mem, memo, true);
    assert.equal(carried.changed, false);
    assert.equal(nums.owedOn(at([gob("g2", { number: 2 })])[0], mem), null);
  });
  test("a copy or a paste: the next number of its note, never its source's", () => {
    const { mem, memo, seen } = setup([gob("g1", { number: 1 }), gob("g2", { number: 2 })]);
    // ⌘D on g2: Excalidraw copies its data, the stored number with it.
    const out = nums.numberPass(at([gob("g1", { number: 1 }), gob("g2", { number: 2 }), gob("copy", { number: 2 })]), seen, mem, memo, true);
    assert.equal(of(out, "copy"), 3);
    assert.equal(of(out, "g2"), 2, "the source keeps its own");
    // Three pasted at once: 4, 5 and 6.
    seen.add("copy");
    const pasted = nums.numberPass(at([gob("g1", { number: 1 }), gob("g2", { number: 2 }), gob("copy", { number: 3 }), gob("p1", { number: 1 }), gob("p2", { number: 2 }), gob("p3")]), seen, mem, memo, true);
    assert.deepEqual(["p1", "p2", "p3"].map((id) => of(pasted, id)), [4, 5, 6]);
  });
  test("a goblin taken off: nobody renumbered, the next placed takes a new number", () => {
    const { mem, memo, seen } = setup([gob("g1", { number: 1 }), gob("g2", { number: 2 }), gob("g3", { number: 3 })]);
    const gone = at([gob("g1", { number: 1 }), gob("g2", { number: 2 }), gob("g3", { number: 3 })], { g3: 2 });
    gone[2].isDeleted = true;
    const out = nums.numberPass(gone, seen, mem, memo, true);
    assert.deepEqual(out.elements.map(stored), [1, 2, 3]);
    const placed = nums.numberPass([...gone, ...at([gob("g4")])], seen, mem, memo, true);
    assert.equal(of(placed, "g4"), 4);
  });
  test("the room's elements are seen, never numbered as his", () => {
    const { mem, memo, seen } = setup([gob("g1")]);
    seen.add("r1");
    nums.heardFromRoom(mem, ["r1", "g1"]);
    const out = nums.numberPass(at([gob("g1"), gob("r1")], { g1: 5 }), seen, mem, memo, true);
    assert.equal(out.changed, false);
  });
  test("a face served to a player is never numbered", () => {
    const face = { id: "f", type: "text", text: "Goblin", x: 0, y: 0, width: 70, height: 70, verso: { locked: true, token: { size: 1, name: "Goblin" } } };
    const mem = nums.newNumberMemory();
    const out = nums.numberPass(at([face]), new Set(), mem, new tk.Numbering(), true);
    assert.equal(out.changed, false);
  });
});

describe("Its bar", () => {
  test("four coarse states, never the number", () => {
    assert.equal(tk.coarseState(12, 12), "unhurt");
    assert.equal(tk.coarseState(7, 12), "hurt");
    assert.equal(tk.coarseState(6, 12), "badly");
    assert.equal(tk.coarseState(0, 12), "down");
    assert.equal(tk.coarseState(3, 0), "down");
  });

  const NOTE = "---\ntipo: criatura\n---\n# Goblin\n\n```statblock\nlayout: cairn-monster\nname: Goblin\nhp: 12\nhp_current: 7\n```\n\nFim.\n";

  test("the note's first tracker, read and written alone", () => {
    const b = bar.noteBar(NOTE);
    assert.ok(b, "a tracker is found in Cairn's monster");
    assert.deepEqual([b.current, b.max, b.key], [7, 12, "hp_current"]);
    const next = bar.withBar(NOTE, 6);
    // Only that value changed, nothing else of the note.
    assert.equal(next, NOTE.replace("hp_current: 7", "hp_current: 6"));
    assert.equal(bar.withBar(NOTE, 99), NOTE.replace("hp_current: 7", "hp_current: 12"), "bounded by the maximum");
    assert.equal(bar.withBar(NOTE, 7), null, "nothing to change");
    assert.equal(bar.noteBar("# sem ficha\n"), null);
    assert.equal(bar.withBar("# sem ficha\n", 3), null);
  });

  // The maintainer's decision of 2026-12-03 (Atlas bug hunt): hit points
  // with a maximum and no current value read full, nothing written until
  // someone changes them; no maximum, no bar.
  const sheet = (body) => "# Goblin\n\n```statblock\nlayout: d20-creature\nname: Goblin\n" + body + "```\n";
  test("a maximum and no current value: full, and the first − writes the value", () => {
    const fs = sheet("hp: 7 (2d6)\n");
    const b = bar.noteBar(fs);
    assert.deepEqual([b.current, b.max, b.key], [7, 7, "hp_current"]);
    assert.equal(tk.coarseState(b.current, b.max), "unhurt");
    assert.equal(bar.withBar(fs, 7), null, "full stays unwritten");
    assert.match(bar.withBar(fs, 6), /hp_current: 6/);
  });
  // Decided 2026-12-06 (the fix round's review of f31709a56): a tracker
  // with a current value and no maximum keeps its bar and the game
  // master's − and +, as before; the players are served no coarse state
  // against a maximum nobody wrote, and the maximum reads "—" as the
  // statblock's own tracker says it.
  test("a current value and no maximum: the bar and its steps, no state for the players", () => {
    const s = sheet("hp_current: 7\n");
    const b = bar.noteBar(s);
    assert.ok(b, "a bar");
    assert.deepEqual([b.current, b.key, b.noMax], [7, "hp_current", true]);
    assert.match(bar.withBar(s, 6), /hp_current: 6/);
    assert.match(bar.withBar(s, 8), /hp_current: 8/);
    assert.equal(tk.barState(b), null, "no coarse state against no maximum");
    assert.equal(tk.barMax(b), "—");
  });
  test("no maximum and no current value: no bar", () => {
    assert.equal(bar.noteBar(sheet("")), null);
  });
  test("a maximum: the coarse state and the maximum as written", () => {
    const b = bar.noteBar(sheet("hp: 7 (2d6)\nhp_current: 3\n"));
    assert.equal(b.noMax, false);
    assert.equal(tk.barState(b), "badly");
    assert.equal(tk.barMax(b), "7");
    assert.equal(tk.barState(null), null);
  });
  test("a tracker that is not hit points still starts empty", () => {
    const s = "# F\n\n```statblock\nlayout: facts-trackers\nname: F\nhealth_max: 8\nstress_max: 6\n```\n";
    assert.deepEqual(bar.noteBars(s).map((b) => [b.key, b.current, b.max]), [["health", 8, 8], ["stress", 0, 6]]);
  });
});

describe("Which bars it shows (the maintainer's request of 2026-11-18)", () => {
  // A sheet of three trackers: Vida (health), Estresse (stress), Relógio (clock).
  const SHEET = "# Feiticeira\n\n```statblock\nlayout: facts-trackers\nname: Feiticeira\nhealth: 5\nhealth_max: 8\nstress: 2\nstress_max: 6\nclock: 1\nclock_size: 4\n```\n";
  const t0 = { size: 1, rest: {} };

  test("the choice is written in the token, the first tracker by leaving it out", () => {
    assert.deepEqual(tk.barChoice(t0), {});
    const mana = tk.withBarChoice(t0, { main: "stress", second: "clock" });
    assert.deepEqual(tk.tokenData(mana), { size: 1, tracker: "stress", tracker2: "clock" });
    assert.deepEqual(tk.barChoice(tk.tokenOf(card("x", "F.md", tk.tokenData(mana)))), { main: "stress", second: "clock" });
    // None: `false`, and no second bar with it.
    const none = tk.withBarChoice(mana, { main: null, second: "clock" });
    assert.deepEqual(tk.tokenData(none), { size: 1, tracker: false });
    assert.deepEqual(tk.barChoice(none), { main: null });
    // Back to the first: both keys gone; a second bar equal to the main one is none.
    assert.deepEqual(tk.tokenData(tk.withBarChoice(none, {})), { size: 1 });
    assert.deepEqual(tk.tokenData(tk.withBarChoice(t0, { main: "stress", second: "stress" })), { size: 1, tracker: "stress" });
    // Odd values read as the first tracker, never a throw.
    for (const odd of [true, 3, "", "  ", "x".repeat(201), { k: 1 }]) assert.deepEqual(tk.barChoice({ size: 1, rest: { tracker: odd, tracker2: odd } }), {});
  });

  test("every tracker of the sheet, in its order, each with its own name", () => {
    const all = bar.noteBars(SHEET);
    assert.deepEqual(all.map((b) => [b.key, b.current, b.max]), [["health", 5, 8], ["stress", 2, 6], ["clock", 1, 4]]);
    for (const b of all) assert.ok(b.label.trim() !== "" && b.label !== b.key, `${b.key} has its sheet's name`);
    assert.deepEqual(bar.noteBars("# sem ficha\n"), []);
  });

  test("the bar shown: the chosen one, none, the first when absent, none for a key the sheet lost", () => {
    assert.equal(bar.noteBar(SHEET).key, "health");
    assert.equal(bar.noteBar(SHEET, "stress").key, "stress");
    assert.equal(bar.noteBar(SHEET, null), null);
    assert.equal(bar.noteBar(SHEET, "zqgone"), null);
  });

  test("a step writes the chosen tracker alone", () => {
    assert.equal(bar.withBar(SHEET, 3, "stress"), SHEET.replace("stress: 2", "stress: 3"));
    assert.equal(bar.withBar(SHEET, 99, "clock"), SHEET.replace("clock: 1", "clock: 4"), "bounded by its own maximum");
    assert.equal(bar.withBar(SHEET, 4), SHEET.replace("health: 5", "health: 4"), "the first, with no key");
    assert.equal(bar.withBar(SHEET, 3, "zqgone"), null);
  });
});

test("the outline leaves tokens to their own list", () => {
  const els = [card("t", "Goblin.md", { size: 1 }), card("c", "Livre.md", null)].map(el);
  const o = model.outlineOf(els, { textCard: "t", linkCard: "l", untitledGroup: "g", edge: () => "" });
  assert.deepEqual(o.loose.map((i) => i.id), ["c"]);
});

test("the words, in both languages", () => {
  const keys = (o) => Object.keys(o).sort();
  const pt = tokenStrings("pt-BR");
  const en = tokenStrings("en");
  assert.deepEqual(keys(pt), keys(en));
  assert.deepEqual(keys(pt.state), keys(en.state));
  assert.notEqual(pt.makeToken, en.makeToken);
});

// A selection of tokens alone is marked by their square boxes; Excalidraw's
// own box is hidden only then (tokenSelection.ts, 2026-11-19).
describe("Excalidraw's box for a selection of tokens alone", () => {
  const card = (id, node) => ({ id, type: "embeddable", x: 0, y: 0, width: 70, height: 70, customData: { canvas: { id, x: 0, y: 0, width: 70, height: 70, ...node } } });
  const byId = new Map([
    ["t1", card("t1", { type: "file", file: "A.md", verso: { token: { size: 1 } } })],
    ["t2", card("t2", { type: "file", file: "B.md", verso: { token: { size: 1 } } })],
    ["n", card("n", { type: "text", text: "nota" })],
  ]);
  test("tokens alone, not with a card, not nothing", () => {
    assert.equal(sel.tokensAlone(["t1"], byId), true);
    assert.equal(sel.tokensAlone(["t1", "t2"], byId), true);
    assert.equal(sel.tokensAlone(["t1", "n"], byId), false);
    assert.equal(sel.tokensAlone(["shape"], byId), false);
    assert.equal(sel.tokensAlone([], byId), false);
  });
  // Desenho, Atlas bug hunt 2026-12-03: two tokens selected kept handles
  // that were not drawn (a press near a corner resized them), and a token
  // selected with a drawing went with it when the drawing was dragged.
  test("several selected, one of them a token: Excalidraw is told it crops (no handle resizes or turns them)", () => {
    const takesNone = (e) => tk.isToken(e.customData.canvas);
    assert.equal(sel.cropOf(["t1"], byId, takesNone), "t1");
    assert.equal(sel.cropOf(["t1", "t2"], byId, takesNone), "t1");
    assert.equal(sel.cropOf(["n", "t2"], byId, takesNone), "t2");
    assert.equal(sel.cropOf(["n"], byId, takesNone), null);
    assert.equal(sel.cropOf([], byId, takesNone), null);
    const guard = readFileSync(new URL("../src/board/tokenGuard.ts", import.meta.url), "utf8");
    assert.match(guard, /const want = cropIn\(ids, /);
  });
  // The fix round of 2026-12-06: the Desenho guard built a Map of the whole
  // board and walked every element for each selected picture on every
  // onChange (each pointer move of a drag). The board's index is now kept
  // per list of elements (Excalidraw hands the same list while it drags).
  test("the crop is found in work that follows the selection, not the board of 2,000 elements", () => {
    const frame = (id, x, y = 0) => ({ id, type: "frame", x, y, width: 700, height: 700, isDeleted: false, customData: { canvas: { id, type: "group", x, y, width: 700, height: 700, verso: { scene: { version: 1 } } } } });
    const pic = (id) => ({ id, type: "embeddable", x: -5000, y: -5000, width: 70, height: 70, isDeleted: false, customData: { canvas: { id, type: "file", file: `${id}.png`, x: 0, y: 0, width: 70, height: 70 } } });
    const all = Array.from({ length: 2000 }, (_, i) => (i % 100 === 0 ? frame(`f${i}`, i * 10) : pic(`p${i}`)));
    let reads = 0;
    const counted = new Proxy(all, {
      get(t, k, r) {
        if (typeof k === "string" && /^\d+$/.test(k)) reads += 1;
        return Reflect.get(t, k, r);
      },
    });
    const ids = all.filter((e) => e.type === "embeddable").slice(0, 50).map((e) => e.id);
    const inside = (e, f) => e.x >= f.x && e.y >= f.y && e.x <= f.x + f.width && e.y <= f.y + f.height;
    // A picture outside every scene takes its handles (as tokenGuard's guardOf).
    const takesNone = (e, frames) => frames.some((f) => inside(e, f));
    assert.equal(sel.cropIn(ids, counted, takesNone), null);
    reads = 0;
    for (let i = 0; i < 10; i += 1) assert.equal(sel.cropIn(ids, counted, takesNone), null);
    assert.equal(reads, 0, "the same list is never walked again");
    assert.equal(sel.cropIn([], counted, takesNone), null);
    // A new list (an element added or replaced): indexed once again.
    const more = [...all, frame("fz", -5100, -5100)];
    more[1999] = { ...more[1999] };
    assert.equal(sel.cropIn(ids, more, takesNone), ids[0]);
    const guard = readFileSync(new URL("../src/board/tokenGuard.ts", import.meta.url), "utf8");
    assert.match(guard, /const want = cropIn\(ids, all, /);
    assert.doesNotMatch(guard, /cropOf\(ids, new Map\(all/);
  });
  test("a token with other things: left behind when the rest is dragged or nudged", () => {
    assert.deepEqual(sel.withoutTokens(["t1", "n"], byId), ["n"]);
    assert.deepEqual(sel.withoutTokens(["n", "shape"], byId), null);
    assert.equal(sel.withoutTokens(["t1", "t2"], byId), null, "tokens alone move together");
    const guard = readFileSync(new URL("../src/board/tokenGuard.ts", import.meta.url), "utf8");
    assert.match(guard, /const kept = withoutTokens\(noMaps \?\? ids, /);
    assert.match(guard, /const kept = withoutTokens\(noMaps, byId\) \?\? noMaps;/);
  });
  test("its colour set transparent and given back", () => {
    const props = new Map();
    const root = { style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) } };
    sel.markTokenSelection(root, ["t1"], byId);
    assert.equal(props.get("--color-selection"), "transparent");
    sel.markTokenSelection(root, ["t1", "n"], byId);
    assert.equal(props.has("--color-selection"), false);
  });
  // The gate of 2026-11-19 (d): a token dragged across a wall was drawn
  // under it; the card layer draws the held ones again above (cards.tsx).
  test("the tokens held while they are dragged, told to who hears", () => {
    const root = { style: { setProperty() {}, removeProperty() {} } };
    let told = 0;
    const off = sel.hearHeld(root, () => told++);
    sel.markTokenSelection(root, ["t1", "t2"], byId, false);
    assert.deepEqual(sel.heldTokens(root), []);
    sel.markTokenSelection(root, ["t1", "t2"], byId, true);
    assert.deepEqual(sel.heldTokens(root), ["t1", "t2"]);
    sel.markTokenSelection(root, ["t1", "t2"], byId, true);
    assert.equal(told, 1, "told once, not at every frame of the drag");
    sel.markTokenSelection(root, ["t1", "n"], byId, true);
    assert.deepEqual(sel.heldTokens(root), [], "a card held with it: not tokens alone");
    off();
    sel.markTokenSelection(root, ["t1"], byId, true);
    assert.equal(told, 2);
  });
});
