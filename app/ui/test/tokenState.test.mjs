// The states marked on a token and the number written in its bar (ADR 0121
// item 4, built 2026-12-22): the same list as the core serves, every mark
// drawn inside the token's square, and what -9, +3 and 12 say.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/tokenState.ts", "src/board/token.ts", "src/board/tokenStrings.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/tokenState", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const st = await import("./.bundles/tokenState/tokenState.mjs");
const tk = await import("./.bundles/tokenState/token.mjs");
const { tokenStrings } = await import("./.bundles/tokenState/tokenStrings.mjs");

describe("the states of a token", () => {
  test("the window's list is the one the core serves", () => {
    const rust = readFileSync("../../crates/verso-core/src/canvas_token.rs", "utf8");
    const list = /pub const MARKS: \[&str; \d+\]\s*=\s*\[([^\]]*)\]/.exec(rust)[1];
    assert.deepEqual([...st.MARKS], [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  });
  test("each has its words in both languages, its drawing and a disc a white line reads on", () => {
    const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const m of st.MARKS) {
      for (const lang of ["pt-BR", "en"]) assert.ok(tokenStrings(lang).marks[m], `${m} in ${lang}`);
      assert.ok(st.MARK_LOOK[m].d.length > 5);
      assert.ok(1.05 / (lum(st.MARK_LOOK[m].color) + 0.05) >= 4.5, `${m} on ${st.MARK_LOOK[m].color}`);
    }
  });
  test("written in one order, once each; a word of a newer version is kept", () => {
    const node = { id: "t", type: "file", file: "Goblin.md", verso: { token: { size: 1, marks: ["prone", "zz-later", "dead", "prone", 4] } } };
    const t = tk.tokenOf(node);
    assert.deepEqual(t.marks, ["dead", "prone", "zz-later"]);
    assert.deepEqual(tk.tokenData({ ...t, marks: st.withMark(t.marks, "dead") }).marks, ["prone", "zz-later"]);
    assert.equal("marks" in tk.tokenData({ ...t, marks: [] }), false);
  });
  test("the discs stay in the token's square, clear of its name, none over another", () => {
    for (const side of [26, 32, 50, 70, 140, 400]) {
      for (let n = 1; n <= 8; n++) {
        const { r, at, dot } = st.markSpots(n, side, side > 50 ? 12 : 0);
        assert.equal(dot, false);
        assert.ok(at.length === Math.min(n, 6) || at.length === Math.min(n, 4));
        for (const [x, y] of at) assert.ok(x - r >= -1e-9 && y - r >= -1e-9 && x + r <= side + 1e-9 && y + r <= side - (side > 50 ? 12 : 0) + 1e-9, `${side} ${n}`);
        at.forEach(([x, y], i) => at.slice(i + 1).forEach(([u, v]) => assert.ok(Math.hypot(x - u, y - v) >= 1.6 * r, `${side} ${n}`)));
      }
    }
    assert.equal(st.markSpots(3, 18, 0).dot, true);
    assert.deepEqual(st.markSpots(3, 8, 0).at, []);
  });
});

test("the number written in a bar", () => {
  assert.deepEqual(st.amountOf("-9"), { by: -9 });
  assert.deepEqual(st.amountOf(" − 9 "), { by: -9 });
  assert.deepEqual(st.amountOf("+3"), { by: 3 });
  assert.deepEqual(st.amountOf("12"), { to: 12 });
  // Half the damage, rounded down, and twice (2026-12-23).
  assert.deepEqual(st.amountOf("-9/2"), { by: -4 });
  assert.deepEqual(st.amountOf("− 9 / 2"), { by: -4 });
  assert.deepEqual(st.amountOf("-9*2"), { by: -18 });
  assert.deepEqual(st.amountOf("+7x2"), { by: 14 });
  assert.equal(st.amountOf("-1/2").by === 0, true, "half of one is none");
  for (const bad of ["", "-", "9-", "abc", "1.5", "12/20", "9999999", "-9/0", "-9/", "-999999*9", "12*2"]) assert.equal(st.amountOf(bad), null, bad);
});

test("the − and + beside the field take what is typed in it, a sum too", () => {
  for (const [typed, n] of [[null, 1], ["", 1], ["-", 1], ["9", 9], ["-9", 9], ["-9/2", 4], ["9/2", 4], ["-9*2", 18], ["+3", 3], ["0", 0]]) assert.equal(st.stepOf(typed), n, String(typed));
  for (const bad of ["abc", "9/0", "12/20/3", "-9/"]) assert.equal(st.stepOf(bad), null, bad);
});
