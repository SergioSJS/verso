// The line that says a player's token sees nothing in the dark
// (darkNotice.tsx, the review of 2026-12-22): when nothing is in sight but
// what lies under her tokens, and one square round them.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ stdin: { contents: 'export { inTheDark } from "./src/board/darkNotice"; export { visionStrings } from "./src/board/visionStrings";', resolveDir: ".", loader: "ts" }, bundle: true, format: "esm", platform: "node", external: ["react", "react/jsx-runtime"], outfile: "test/.bundles/darkNotice.test-bundle.mjs", logLevel: "error" });
const { inTheDark, visionStrings } = await import("./.bundles/darkNotice.test-bundle.mjs");

/** A scene of 20 × 10 squares of 8 units, its corner at (100, 50). */
const [cols, rows, step, at] = [20, 10, 8, { x: 100, y: 50 }];
const sight = (...squares) => {
  const b = new Uint8Array(cols * rows);
  for (const [c, r] of squares) b[r * cols + c] = 1;
  return b;
};
/** A token over the squares (4..7, 4..7). */
const token = [132, 82, 164, 114];
const own = [];
for (let c = 4; c < 8; c++) for (let r = 4; r < 8; r++) own.push([c, r]);

describe("a token in the dark", () => {
  test("nothing in sight, or only what lies under it and a square round it: in the dark", () => {
    assert.equal(inTheDark(null, cols, rows, step, at, [token]), true);
    assert.equal(inTheDark(sight(...own), cols, rows, step, at, [token]), true);
    assert.equal(inTheDark(sight(...own, [3, 5], [8, 6]), cols, rows, step, at, [token]), true);
  });
  test("a lit place far off, or the one beside it, is something seen", () => {
    assert.equal(inTheDark(sight(...own, [18, 1]), cols, rows, step, at, [token]), false);
    assert.equal(inTheDark(sight(...own, [10, 5]), cols, rows, step, at, [token]), false);
  });
  test("two tokens in the dark see only themselves; with no token there is nothing to say", () => {
    const two = [196, 58, 212, 74];
    assert.equal(inTheDark(sight(...own, [12, 1], [13, 2]), cols, rows, step, at, [token, two]), true);
    assert.equal(inTheDark(null, cols, rows, step, at, []), false);
  });
  test("the words name who, in both languages", () => {
    assert.match(visionStrings("pt-BR").inDark(["Bia"]), /^Está escuro: Bia não enxerga nada/);
    assert.match(visionStrings("pt-BR").inDark(["Ana", "Bia"]), /Ana e Bia não enxergam/);
    assert.match(visionStrings("en").inDark(["Bia"]), /^It is dark: Bia sees nothing/);
  });
});
