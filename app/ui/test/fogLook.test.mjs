// The game master's views draw no diagonal hatch (the maintainer,
// 2026-11-19: "essas linhas diagonais infernais, tira essa porra"): the fog
// and sight painters hold no pattern, no hatch value and no diagonal pixel
// rule, and the painted veil is a light tint the map reads through.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAINTERS = ["src/board/fogDraw.ts", "src/board/softMask.ts", "src/board/sightEdge.ts", "src/board/visionDraw.ts"];

test("no hatch in the fog and sight painters", () => {
  for (const f of PAINTERS) {
    const src = readFileSync(f, "utf8");
    assert.doesNotMatch(src, /createPattern/, `${f}: a pattern`);
    assert.doesNotMatch(src, /\bHATCH\b/, `${f}: a hatch value`);
    assert.doesNotMatch(src, /\(\s*[xX]\s*\+\s*[yY]\s*\)\s*%/, `${f}: a diagonal pixel rule`);
  }
});

test("the game master's painted veil is a light tint", () => {
  const src = readFileSync("src/board/fogDraw.ts", "utf8");
  const m = src.match(/export const (?:GM|PAINT)_ALPHA = ([0-9.]+);/);
  assert.ok(m, "the veil's alpha is named");
  const a = Number(m[1]);
  assert.ok(a > 0.15 && a <= 0.4, `veil alpha ${a}`);
});
