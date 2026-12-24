// A token's auras (ADR 0121 item 3's answer 8, built 2026-11-21), the parts
// with no DOM: an aura read as the core reads it (its keys, bounds and
// words the core's), written with the token, its disc round the token
// from its edge, the discs' styles for a view — and their cost: 50 tokens
// with two auras each, as Verso must be light — and the words in both
// languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import { cpuNow } from "./cpu.mjs";

await esbuild.build({
  entryPoints: ["src/board/auras.ts", "src/board/auraStrings.ts", "src/board/auraLayer.tsx", "src/board/token.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  jsx: "automatic",
  outdir: "test/.bundles/auras",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*", "react", "react/jsx-runtime"],
  logLevel: "error",
});
const a = await import("./.bundles/auras/auras.mjs");
const { auraStrings } = await import("./.bundles/auras/auraStrings.mjs");
const layer = await import("./.bundles/auras/auraLayer.mjs");
const tk = await import("./.bundles/auras/token.mjs");

const token = (rest = {}, size = 1) => ({ size, rest });
const aura = (over = {}) => ({ radius: 2, color: "#2f9e44", seen: "all", ...over });

describe("an aura as the board keeps it", () => {
  test("is read by the core's allowlist and bounds", () => {
    const rust = readFileSync(new URL("../../../crates/verso-core/src/token_aura.rs", import.meta.url), "utf8");
    const list = (name) => [...new RegExp(`pub const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(rust)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    assert.deepEqual(list("SEEN").sort(), [...a.SEENS].sort());
    assert.deepEqual(list("KEYS").sort(), ["color", "radius", "seen"]);
    assert.match(rust, new RegExp(`pub const KEY: &str = "${a.AURA_KEY}";`));
    assert.match(rust, new RegExp(`pub const MOST: usize = ${a.AURAS_MOST};`));
    assert.match(rust, new RegExp(`pub const RADIUS_MOST: f64 = ${a.RADIUS_MOST}\\.0;`));
    // Its key is one the core classes as served per viewer.
    const token = readFileSync(new URL("../../../crates/verso-core/src/canvas_token.rs", import.meta.url), "utf8");
    assert.match(token, new RegExp(`pub const JUDGED_TOKEN_KEYS: \\[&str; 1\\] = \\["${a.AURA_KEY}"\\];`));
    assert.ok(!tk.TOKEN_KEYS.includes(a.AURA_KEY) && !tk.HELD_KEYS.includes(a.AURA_KEY));
  });

  test("one the core would not read is never drawn", () => {
    assert.deepEqual(a.auraOf(aura()), aura());
    for (const bad of [aura({ radius: 0 }), aura({ radius: 61 }), aura({ radius: "2" }), aura({ color: "red" }), aura({ seen: "zq" }), { ...aura(), zq: 1 }, { radius: 2, color: "#2f9e44" }, null, [1]]) assert.equal(a.auraOf(bad), null, JSON.stringify(bad));
  });

  test("is written with the token, two at most, and its key goes with the last", () => {
    let t = a.withAuras(token({ vision: { range: 6 } }), [aura({ radius: 1.13 }), aura({ color: "#1971C2", seen: "gm" }), aura({ seen: "owner" })]);
    assert.equal(t.rest.auras.length, 2);
    assert.deepEqual(a.aurasOf(t), [aura({ radius: 1.25 }), aura({ color: "#1971c2", seen: "gm" })]);
    assert.deepEqual(t.rest.vision, { range: 6 }, "its other keys kept");
    t = a.withAuras(t, []);
    assert.equal("auras" in t.rest, false);
    assert.deepEqual(a.aurasOf(token({ auras: "zq" })), []);
  });
});

describe("its disc", () => {
  test("is measured in cells from the token's edge, the largest first", () => {
    // A 2-cell token of 100 units: a cell is 50.
    const discs = a.discsOf([{ id: "t", x: 0, y: 0, width: 100, height: 100, token: a.withAuras(token({}, 2), [aura({ radius: 1 }), aura({ radius: 3 })]) }]);
    assert.deepEqual(discs.map((d) => [d.cx, d.cy, d.r, d.n]), [[50, 50, 200, 1], [50, 50, 100, 0]]);
    assert.deepEqual(a.discsOf([{ id: "u", x: 0, y: 0, width: 50, height: 50, token: token() }]), []);
  });

  test("is placed for the view, in the plane's pixels, its colour see-through", () => {
    const [d] = layer.discStyles([{ id: "t", n: 0, cx: 50, cy: 50, r: 100, color: "#2f9e44", seen: "all" }], 10, 20, 2);
    assert.deepEqual([d.left, d.top, d.side], [(50 - 100 + 10) * 2, (50 - 100 + 20) * 2, 400]);
    assert.equal(d.fill, "rgba(47, 158, 68, 0.16)");
    assert.equal(layer.rgba("#0a0b0c", 1), "rgba(10, 11, 12, 1)");
  });

  test("costs nearly nothing: 50 tokens with two auras each", () => {
    const toks = Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, x: (i % 10) * 50, y: Math.floor(i / 10) * 50, width: 50, height: 50, token: a.withAuras(token(), [aura({ radius: 1 + (i % 3) }), aura({ radius: 4, seen: "gm" })]) }));
    const runs = 500;
    const t0 = cpuNow();
    let n = 0;
    for (let k = 0; k < runs; k++) n += layer.discStyles(a.discsOf(toks), k, k, 1).length;
    const each = (cpuNow() - t0) / runs;
    assert.equal(n, runs * 100);
    console.log(`# 50 tokens, 100 auras: ${(each * 1000).toFixed(1)} µs per layout`);
    // A frame is 16.7 ms; a layout is done only when the cards are laid out
    // again, never while a pan moves the plane.
    assert.ok(each < 1, `${each} ms`);
  });
});

describe("the words", () => {
  test("are said in both languages", () => {
    const pt = auraStrings("pt-BR");
    const en = auraStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.equal(pt.colorName.length, a.AURA_COLORS.length);
    assert.equal(en.colorName.length, a.AURA_COLORS.length);
    for (const s of a.SEENS) assert.ok(pt.seenName[s] && en.seenName[s], s);
    assert.equal(pt.title("Goblin"), "Auras de Goblin");
  });
});

describe("the dialog's radius and colours (Fable 2026-11-21 board-ui M8)", () => {
  test("a radius that does not read is null: the field says so and Aplicar waits", () => {
    assert.equal(a.radiusOf("2"), 2);
    assert.equal(a.radiusOf(" 1,5 "), 1.5);
    assert.equal(a.radiusOf("999"), a.RADIUS_MOST);
    for (const bad of ["", "0", "-1", "abc", "2 m"]) assert.equal(a.radiusOf(bad), null, JSON.stringify(bad));
    assert.ok(auraStrings("pt-BR").radiusBad && auraStrings("en").radiusBad);
  });
  test("the dialog marks the field, keeps Aplicar off, names only what is drawn, and the colours are one tab stop", () => {
    const src = readFileSync(new URL("../src/board/auraDialog.tsx", import.meta.url), "utf8");
    assert.match(src, /aria-invalid=\{bad\(i\) \|\| undefined\}/);
    assert.match(src, /disabled=\{anyBad\}/);
    assert.match(src, /grid && grid\.distance > 0 \? `aura-radius-\$\{i\}-is`/, "described by the line only when it is drawn");
    assert.match(src, /tabIndex=\{a\.color === c/, "a roving tab stop");
    assert.match(src, /colourKey\(i, k, e\.key\)/, "the arrows choose");
  });
});
