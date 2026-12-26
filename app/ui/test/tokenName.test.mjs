// A token is pure on the map (the maintainer's decision of 2026-11-24):
// its name, when shown, is written inside its own square, on a strip at
// its foot (tokenName.ts); nothing of it lies outside the square.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/tokenName.ts", "src/board/token.ts", "src/board/tokenDraw.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/tokenName", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const n = await import("./.bundles/tokenName/tokenName.mjs");
const tk = await import("./.bundles/tokenName/token.mjs");
const td = await import("./.bundles/tokenName/tokenDraw.mjs");

/** A monospaced measure: `k` units a character. */
const mono = (k) => (s) => Array.from(s).length * k;
const inside = (a, b) => a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.h <= b.y + b.h + 1e-9;

test("a token too small on the screen holds no name; from NAME_FROM it does", () => {
  assert.equal(n.nameStrip(n.NAME_FROM - 0.5), null);
  assert.equal(n.nameStrip(0), null);
  assert.equal(n.nameStrip(Number.NaN), null);
  assert.ok(n.nameStrip(n.NAME_FROM));
});

test("the name's size scales with the token, never under the floor", () => {
  assert.equal(n.nameStrip(30).font, n.NAME_FLOOR);
  assert.equal(n.nameStrip(140).font, 140 * n.NAME_SHARE);
  assert.ok(n.nameStrip(280).font > n.nameStrip(140).font, "twice the zoom, a larger name");
});

test("the strip lies inside the token's box at 50, 100 and 200 % and on any grid", () => {
  for (const cell of [50, 64, 70, 100]) {
    for (const z of [0.5, 1, 2]) {
      const side = cell * z;
      const s = n.nameStrip(side);
      if (!s) continue;
      const box = { x: 13, y: 7, w: side, h: side };
      for (const name of ["Ana", "Goblin Chefe da Cripta dos Sussurros"]) {
        const text = n.fitName(name, box.w - 2 * s.pad, mono(s.font * 0.6));
        const strip = n.stripBox(box, mono(s.font * 0.6)(text), s);
        assert.ok(inside(strip, box), `${name} at ${cell} × ${z}: ${JSON.stringify(strip)} inside ${JSON.stringify(box)}`);
        assert.ok(Math.abs(strip.y + strip.h - (box.y + box.h)) < 1e-9, "at the box's foot");
        assert.ok(Math.abs(strip.x + strip.w / 2 - (box.x + box.w / 2)) < 1e-9, "centred");
      }
    }
  }
});

test("a long name is cut with an ellipsis to the token's width; a short one is whole", () => {
  assert.equal(n.fitName("Ana", 100, mono(10)), "Ana");
  assert.equal(n.fitName("  Ana ", 100, mono(10)), "Ana");
  const cut = n.fitName("Goblin Chefe", 50, mono(10));
  assert.ok(cut.endsWith("…") && Array.from(cut).length * 10 <= 50, cut);
  assert.equal(cut, "Gobl…");
  assert.equal(n.fitName("Goblin", 15, mono(10)), "", "not even a letter and the ellipsis");
  assert.equal(n.fitName("", 100, mono(10)), "");
});

test("the name's switch is a token key a player is served (`label`), written only when on", () => {
  assert.ok(tk.TOKEN_KEYS.includes("label"));
  const node = (token) => ({ id: "t", type: "file", file: "Ana.md", x: 0, y: 0, width: 70, height: 70, verso: { token } });
  assert.equal(tk.tokenOf(node({ size: 1 })).label, undefined, "off by default");
  assert.equal(tk.tokenOf(node({ size: 1, label: true })).label, true);
  assert.equal(tk.tokenOf(node({ size: 1, label: "yes" })).label, undefined, "only a true");
  assert.deepEqual(tk.tokenData({ size: 1, label: true, rest: {} }), { size: 1, label: true });
  assert.deepEqual(tk.tokenData({ size: 1, label: false, rest: {} }), { size: 1 });
  assert.equal("label" in tk.tokenOf(node({ size: 1, label: true })).rest, false, "not kept as an unknown key");
});

test("a selected token's name stands inside its box: what of the box's 2.5 px lies in the token", () => {
  assert.equal(td.boxWidth(30), 2.5);
  assert.equal(td.boxWidth(16), 2.5);
  assert.equal(td.boxWidth(13), 1);
  assert.equal(td.boxWidth(8), 0);
});
