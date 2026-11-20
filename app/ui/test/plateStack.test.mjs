// The tokens' plates never over one another nor over a pin
// (plateStack.ts; the real-server round of 2026-11-20, F9).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/plateStack.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/plateStack", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { stackPlates } = await import("./.bundles/plateStack/plateStack.mjs");

const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const placedOf = (plates, down) => plates.map((p) => ({ ...p, y: p.y + (down.get(p.id) ?? 0) }));

test("two plates side by side: the second goes just below the first; apart, nothing moves", () => {
  const a = { id: "a", x: 0, y: 100, w: 91, h: 32, first: false };
  const b = { id: "b", x: 45, y: 100, w: 91, h: 32, first: false };
  const down = stackPlates([a, b]);
  assert.equal(down.get("a"), undefined);
  assert.equal(down.get("b"), 33);
  assert.equal(stackPlates([a, { ...b, x: 200 }]).size, 0);
});

test("the selected token's plate stays under its token; the other moves", () => {
  const a = { id: "a", x: 0, y: 100, w: 91, h: 32, first: false };
  const b = { id: "b", x: 45, y: 100, w: 91, h: 32, first: true };
  const down = stackPlates([a, b]);
  assert.equal(down.get("b"), undefined);
  assert.ok(down.get("a") > 0);
});

test("a plate goes below a pin it would cover", () => {
  const down = stackPlates([{ id: "a", x: 0, y: 100, w: 91, h: 32, first: false }], [{ x: 30, y: 110, w: 28, h: 28 }]);
  assert.equal(down.get("a"), 39);
});

test("a crowd: no two plates meet, and it stays light (measured)", () => {
  const plates = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 10; c++) plates.push({ id: `${r}-${c}`, x: c * 45, y: r * 45 + 50, w: 91, h: 32, first: false });
  const t0 = performance.now();
  let down;
  for (let i = 0; i < 100; i++) down = stackPlates(plates);
  const ms = (performance.now() - t0) / 100;
  const placed = placedOf(plates, down);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(!meets(placed[i], placed[j]) || placed[i].y + placed[i].h <= placed[j].y || placed[j].y + placed[j].h <= placed[i].y, `${placed[i].id} over ${placed[j].id}`);
  console.log(`60 plates in a crowd: ${ms.toFixed(3)} ms a placement`);
  assert.ok(ms < 5, `${ms} ms`);
});
