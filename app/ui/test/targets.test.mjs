// Targets (ADR 0124's T, built 2026-11-21), the parts with no DOM: T's
// toggle (plain T a target alone, Shift + T added, on a target let go), the
// key read only in Tokens mode, a presence's targets read as the server
// tells them (its bound the server's), each token's marks — only on the
// tokens shown, mine first —, their places, the window's store, and the
// strings in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/targets.ts", "src/board/targetStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/targets",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const t = await import("./.bundles/targets/targets.mjs");
const { targetStrings } = await import("./.bundles/targets/targetStrings.mjs");

const key = (k, over = {}) => ({ key: k, code: `Key${k.toUpperCase()}`, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...over });

describe("T", () => {
  test("plain T targets a token alone, Shift + T adds it, T on a target lets it go", () => {
    assert.deepEqual(t.retarget([], "a", false), ["a"]);
    assert.deepEqual(t.retarget(["a", "b"], "c", false), ["c"]);
    assert.deepEqual(t.retarget(["a", "b"], "c", true), ["a", "b", "c"]);
    assert.deepEqual(t.retarget(["a", "b"], "a", false), ["b"]);
    assert.deepEqual(t.retarget(["a", "b"], "b", true), ["a"]);
    const many = Array.from({ length: t.TARGETS_MOST }, (_, i) => `t${i}`);
    assert.equal(t.retarget(many, "x", true).length, t.TARGETS_MOST);
  });

  test("is a target only in Tokens mode, never with ⌘, Ctrl or Alt", () => {
    assert.equal(t.targetForKey(key("t"), "tokens"), "alone");
    assert.equal(t.targetForKey(key("T", { shiftKey: true }), "tokens"), "add");
    // Alt + T on a Mac types "†": read by its place on the keyboard.
    assert.equal(t.targetForKey(key("†", { code: "KeyT", altKey: true }), "tokens"), null);
    for (const m of ["draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"]) assert.equal(t.targetForKey(key("t"), m), null, m);
    assert.equal(t.targetForKey(key("t", { metaKey: true }), "tokens"), null);
    assert.equal(t.targetForKey(key("t", { ctrlKey: true }), "tokens"), null);
    assert.equal(t.targetForKey(key("k"), "tokens"), null);
  });
});

describe("a presence's targets", () => {
  test("are a list of ids, each once, bounded as the server bounds them", () => {
    const rust = readFileSync(new URL("../../../crates/verso-server/src/presence.rs", import.meta.url), "utf8");
    assert.match(rust, new RegExp(`pub const TARGETS_MOST: usize = ${t.TARGETS_MOST};`));
    assert.deepEqual(t.targetsOf(["a", "b", "a"]), ["a", "b"]);
    for (const bad of ["a", [1], [""], [["a"]], { a: true }, null, Array.from({ length: t.TARGETS_MOST + 1 }, (_, i) => `t${i}`)]) assert.equal(t.targetsOf(bad), null, JSON.stringify(bad));
  });
});

describe("the marks", () => {
  const me = { ids: ["orc", "gone"], name: "Mestre", color: "#aa0000" };
  const people = [
    { id: "7", name: "Ana", color: "#00aa00", targets: ["orc", "hidden"] },
    { id: "9", name: "Bia", color: "#0000aa", targets: ["elf"] },
  ];

  test("are drawn only on the tokens shown, mine first", () => {
    const shown = new Set(["orc", "elf"]);
    const marks = t.marksOn(me, people, shown);
    assert.deepEqual([...marks.keys()].sort(), ["elf", "orc"]);
    assert.deepEqual(marks.get("orc").map((m) => [m.name, m.mine]), [["Mestre", true], ["Ana", false]]);
    assert.deepEqual(marks.get("elf").map((m) => m.color), ["#0000aa"]);
    assert.equal(marks.has("hidden"), false);
    assert.equal(marks.has("gone"), false);
  });

  test("are drawn again only when who targets what changes", () => {
    const shown = new Set(["orc", "elf"]);
    const a = t.marksKey(t.marksOn(me, people, shown));
    assert.equal(t.marksKey(t.marksOn(me, people.map((p) => ({ ...p })), shown)), a);
    assert.notEqual(t.marksKey(t.marksOn({ ...me, ids: [] }, people, shown)), a);
  });

  test("stand along the token's top edge, at most a few", () => {
    const places = t.markPlaces(2, 50, 12);
    assert.equal(places.length, 2);
    assert.ok(places[0].x > places[1].x, "from the right corner leftwards");
    assert.ok(places.every((p) => p.x >= 0 && p.x <= 50));
    assert.equal(t.markPlaces(9, 50, 12).length, t.MARKS_SHOWN);
    assert.equal(t.markPlaces(0, 50, 12).length, 0);
  });
});

describe("this window's targets", () => {
  test("are kept per board, told to who watches, the same list while unchanged", () => {
    let told = 0;
    const off = t.myTargets.watch("A.canvas", () => told++);
    assert.equal(t.myTargets.get("A.canvas"), t.myTargets.get("A.canvas"), "a stable empty list");
    t.myTargets.set("A.canvas", ["x"]);
    t.myTargets.set("A.canvas", ["x"]);
    assert.equal(told, 1);
    assert.deepEqual(t.myTargets.get("A.canvas"), ["x"]);
    assert.equal(t.myTargets.get("A.canvas"), t.myTargets.get("A.canvas"));
    assert.deepEqual(t.myTargets.get("B.canvas"), []);
    t.myTargets.set("A.canvas", []);
    assert.equal(told, 2);
    off();
    t.myTargets.set("A.canvas", ["y"]);
    assert.equal(told, 2);
  });
});

describe("T, the keyboard's way and the board's path (Fable 2026-11-21 board-ui M1, M2, M3)", () => {
  test("T acts on the token under the pointer, else on the one selected, else lets all go", () => {
    assert.equal(t.targetOf("a", "b"), "a");
    assert.equal(t.targetOf(null, "b"), "b", "the pointer resting on the board over no token: the selection");
    assert.equal(t.targetOf(null, null), null, "nothing: every target let go");
  });
  test("a deleted token's id leaves the list the next time it is told", () => {
    assert.deepEqual(t.onBoard(["a", "gone", "b"], new Set(["a", "b", "c"])), ["a", "b"]);
  });
  test("kept by the board's path: two boards of one name in two folders share nothing; the point is read on the board when the key comes", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (f) => readFileSync(new URL(`../src/board/${f}`, import.meta.url), "utf8");
    for (const f of ["railLayer.tsx", "targetMarks.tsx"]) assert.doesNotMatch(read(f), /myTargets\.(get|set|watch)\(host\.name\(\)|remembere?d?Mode\(host\.name\(\)|const board = host\.name\(\)/, f);
    assert.match(read("types.ts"), /  path: \(\) => string;/);
    assert.match(read("teleportFarMove.ts"), /rememberMode\(board, "tokens"\)/);
    const rail = read("railLayer.tsx");
    assert.doesNotMatch(rail, /point\.current = \{ x: \(e\.clientX/, "never the board point of the last move");
    assert.match(rail, /const at = pointNow\(\);/);
  });
});

describe("the words", () => {
  test("are said in both languages", () => {
    const pt = targetStrings("pt-BR");
    const en = targetStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.equal(pt.targetOn, "Marcar como alvo");
    assert.equal(en.targetOn, "Target");
    assert.equal(pt.mark("Ana", "Goblin 2"), "Alvo de Ana: Goblin 2");
    assert.equal(en.markMine("Goblin 2"), "Your target: Goblin 2");
    // A name this person is not served leaves no hole in the sentence.
    assert.equal(pt.said(""), "Alvo: um token sem nome.");
    assert.equal(en.mark("Ana", ""), "Ana's target: a token with no name");
  });
});

describe("the marks read (real-app 2026-11-21 UX 8)", () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  test("each mark shows its marker's initial", () => {
    assert.equal(t.initialOf("ana"), "A");
    assert.equal(t.initialOf("  Érica"), "É");
    assert.equal(t.initialOf(""), "?");
  });
  test("the people's colours: a white initial reads on each, each ringed on the light paper, no two alike", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../src/collab.ts", import.meta.url), "utf8");
    const colours = JSON.parse(src.match(/const COLORS = (\[[^\]]+\]);/)[1]);
    assert.equal(colours.length, 8);
    for (const c of colours) {
      assert.ok(contrast(c, "#ffffff") >= 4.5, `${c}: the white initial`);
      assert.ok(contrast(c, "#f7f3ea") >= 3, `${c}: on the light paper`);
    }
    const tsx = readFileSync(new URL("../src/board/targetMarks.tsx", import.meta.url), "utf8");
    assert.match(tsx, /const SIZE = 18;/);
    assert.match(tsx, /\{initialOf\(m\.name\)\}/);
  });
});
