// Several tokens of one note (the maintainer's test of 2026-11-18: two
// Goblins of Criaturas/Goblin.md, −2 on one showed on both), the parts with
// no DOM: the first token of a note in the board's order reads the note's
// tracker, each further one keeps its own hit points on itself
// (`verso.token.hp.current`, kept as read and written back), starting at the
// tracker's maximum and bounded by it; the panel's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/tokenPanelStrings.ts", "src/board/tokenSteps.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sharedHp",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const tk = await import("./.bundles/sharedHp/token.mjs");
const { tokenPanelStrings } = await import("./.bundles/sharedHp/tokenPanelStrings.mjs");
const { inTurn } = await import("./.bundles/sharedHp/tokenSteps.mjs");

const tokenEl = (id, file, token = { size: 1 }, deleted = false) => ({ id, type: "embeddable", x: 0, y: 0, width: 70, height: 70, isDeleted: deleted, customData: { canvas: { id, type: "file", file, x: 0, y: 0, width: 70, height: 70, verso: { token } } } });
const face = (id, name) => ({ id, type: "embeddable", x: 0, y: 0, width: 70, height: 70, isDeleted: false, customData: { canvas: { id, type: "text", text: name, x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1, name } } } } });

describe("Which tokens of a note keep their own hit points", () => {
  test("the first in the board's order reads the note; each further one is its own", () => {
    const l = tk.labelsOf([tokenEl("g1", "Criaturas/Goblin.md"), tokenEl("a", "Ana.md"), tokenEl("g2", "Criaturas/Goblin.md"), tokenEl("g3", "Criaturas/Goblin.md")]);
    assert.deepEqual([...l.shared].sort(), ["g2", "g3"]);
  });
  test("the first taken off the board: the next one is the first and reads the note", () => {
    const l = tk.labelsOf([tokenEl("g1", "Criaturas/Goblin.md", { size: 1 }, true), tokenEl("g2", "Criaturas/Goblin.md")]);
    assert.equal(l.shared.size, 0);
  });
  // The Atlas bug hunt of 2026-12-03: which token reads the note never
  // follows the board's order once hit points changed.
  test("a change of hit points gives every other bare token of the note its own", () => {
    const els = [tokenEl("g1", "Criaturas/Goblin.md"), tokenEl("a", "Ana.md"), tokenEl("g2", "Criaturas/Goblin.md"), tokenEl("g3", "Criaturas/Goblin.md")];
    assert.deepEqual(tk.settle(els, "g2"), ["g2", "g3"]);
    assert.deepEqual(tk.settle(els, "g1"), ["g2", "g3"]);
    assert.deepEqual(tk.settle(els, "a"), []);
    assert.deepEqual(tk.withHpHeld({ size: 1, rest: {} }).rest, { hp: {} });
    assert.deepEqual(tk.withHpHeld({ size: 1, rest: { hp: { current: 3 } } }).rest, { hp: { current: 3 } });
    assert.equal(tk.ownHp(tk.withHpHeld({ size: 1, rest: {} }), 7), 7);
  });
  const settled = (order, gone = []) => {
    const of = { g1: { size: 1 }, g2: { size: 1, hp: { current: 3 } }, g3: { size: 1, hp: {} } };
    return order.map((id) => tokenEl(id, "Criaturas/Goblin.md", of[id], gone.includes(id)));
  };
  test("the token that reads the note taken off: the others keep their own", () => {
    assert.deepEqual([...tk.labelsOf(settled(["g1", "g2", "g3"], ["g1"])).shared].sort(), ["g2", "g3"]);
    assert.deepEqual(tk.settle(settled(["g1", "g2", "g3"], ["g1"]), "g2"), []);
  });
  test("brought to the front or sent back: the same token reads the note", () => {
    for (const order of [["g1", "g2", "g3"], ["g2", "g3", "g1"], ["g3", "g1", "g2"]]) assert.deepEqual([...tk.labelsOf(settled(order)).shared].sort(), ["g2", "g3"]);
  });
  test("faces served to a player (no note) are never counted", () => {
    const l = tk.labelsOf([face("x", "Goblin"), face("y", "Goblin")]);
    assert.equal(l.shared.size, 0);
  });
});

describe("A token's own hit points", () => {
  test("the tracker's maximum while it has none; its own value bounded by the maximum", () => {
    assert.equal(tk.ownHp({ size: 1, rest: {} }, 12), 12);
    assert.equal(tk.ownHp({ size: 1, rest: { hp: { current: 7 } } }, 12), 7);
    assert.equal(tk.ownHp({ size: 1, rest: { hp: { current: 30 } } }, 12), 12);
    assert.equal(tk.ownHp({ size: 1, rest: { hp: { current: -3 } } }, 12), 0);
    assert.equal(tk.ownHp({ size: 1, rest: { hp: "x" } }, 12), 12);
  });
  test("set on the token, written as verso.token.hp, read back; other keys kept", () => {
    const t = tk.tokenOf({ id: "g2", type: "file", file: "Goblin.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Vulto", bar: true, state: "unhurt" } } });
    const less = tk.withOwnHp(t, tk.ownHp(t, 12) - 2, 12);
    const node = tk.withToken({ id: "g2", type: "file", file: "Goblin.md", x: 0, y: 0, width: 70, height: 70 }, less);
    assert.deepEqual(node.verso.token, { hp: { current: 10 }, size: 1, name: "Vulto", bar: true, state: "unhurt" });
    assert.equal(tk.ownHp(tk.tokenOf(node), 12), 10);
    assert.equal(tk.ownHp(tk.withOwnHp(less, 99, 12), 12), 12);
    assert.equal(tk.ownHp(tk.withOwnHp(less, -5, 12), 12), 0);
  });
  test("hp is not a key a player is served (the core's allowlist mirrors TOKEN_KEYS)", () => {
    assert.ok(!tk.TOKEN_KEYS.includes("hp"));
  });
});

describe("The panel says whose", () => {
  test("PV da ficha or PV deste token, and for another tracker its own label", () => {
    const pt = tokenPanelStrings("pt-BR");
    const en = tokenPanelStrings("en");
    assert.deepEqual([pt.hpSheet, pt.hpToken], ["PV da ficha", "PV deste token"]);
    assert.deepEqual([en.hpSheet, en.hpToken], ["HP (sheet)", "HP (this token)"]);
    assert.equal(pt.barToken("Estresse"), "Estresse deste token");
    assert.equal(en.barSheet("Stress"), "Stress (sheet)");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  });
});

// A token's − and + clicked quickly (Atlas bug hunt 2026-12-03): each step
// reads the note, changes its value and writes it over the revision it
// read (invariant 11, leaves/boardTokens.ts `write`). A second click read
// the same revision while the first write was on its way and was refused
// as changed: a hit lost. Steps of one note now go one after another.

const tick = () => new Promise((r) => setTimeout(r, 5));
/** A note on a slow disk: a read gives its revision, a write over another is "changed". */
const note = (hp) => {
  const s = { hp, revision: 1 };
  return {
    s,
    async write(edit) {
      await tick();
      const read = { hp: s.hp, revision: s.revision };
      const next = edit(read.hp);
      await tick();
      if (read.revision !== s.revision) return "changed";
      s.hp = next;
      s.revision += 1;
      return "ok";
    },
  };
};

describe("quick clicks on a token's hit points", () => {
  test("without waiting, the second click of two is refused as changed (the bug)", async () => {
    const n = note(7);
    const done = await Promise.all([n.write((hp) => hp - 1), n.write((hp) => hp - 1)]);
    assert.deepEqual(done, ["ok", "changed"]);
    assert.equal(n.s.hp, 6, "a hit lost");
  });
  test("one after another, every click counts", async () => {
    const n = note(7);
    const done = await Promise.all([1, 2, 3].map(() => inTurn("Goblin.md", () => n.write((hp) => hp - 1))));
    assert.deepEqual(done, ["ok", "ok", "ok"]);
    assert.equal(n.s.hp, 4);
  });
  test("a step that fails lets the next go; another note waits for nothing", async () => {
    const order = [];
    const a = inTurn("A.md", async () => {
      await tick();
      order.push("a1");
      throw new Error("refused");
    });
    const b = inTurn("B.md", async () => void order.push("b"));
    const a2 = inTurn("A.md", async () => void order.push("a2"));
    await assert.rejects(a);
    await Promise.all([b, a2]);
    assert.deepEqual(order, ["b", "a1", "a2"]);
  });
  test("the panel's step goes through it", () => {
    const src = readFileSync(new URL("../src/board/tokenPanel.tsx", import.meta.url), "utf8");
    assert.match(src, /await inTurn\(note, \(\) => tokens\.write\(note,/);
  });
});
