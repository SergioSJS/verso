// The tokens' plates never over a token, another plate or a pin
// (plateStack.ts; the real-server round of 2026-11-20, F9, and the
// maintainer's phone at the table, 2026-11-22: Bia's plate over Ana).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/board/plateStack.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/plateStack", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { placePlates, GAP_TOKEN } = await import("./.bundles/plateStack/plateStack.mjs");

const S = 40;
/** A token at cell (c, r) of S px, with a plate w × h (name alone nw × nh). */
const plate = (id, c, r, rank = 2, w = 91, h = 32, nw = 30, nh = 16) => ({ id, tok: { x: c * S, y: r * S, w: S, h: S }, w, h, nw, nh, rank });
const disc = (p) => ({ cx: p.tok.x + p.tok.w / 2, cy: p.tok.y + p.tok.h / 2, r: p.tok.w / 2 });
/** Each plate's box where it went (null: not shown). */
const boxes = (plates, where) =>
  plates.map((p) => {
    const at = where.get(p.id) ?? { dx: 0, dy: 0, fit: "full" };
    if (at.fit === "none") return null;
    const [w, h] = at.fit === "name" ? [p.nw, p.nh] : [p.w, p.h];
    return { id: p.id, fit: at.fit, x: p.tok.x + p.tok.w / 2 + at.dx - w / 2, y: p.tok.y + p.tok.h + GAP_TOKEN + at.dy, w, h };
  });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const onDisc = (b, d) => Math.hypot(Math.max(b.x - d.cx, 0, d.cx - (b.x + b.w)), Math.max(b.y - d.cy, 0, d.cy - (b.y + b.h))) < d.r - 0.5;
function assertClear(plates, where) {
  const placed = boxes(plates, where);
  for (const b of placed) {
    if (!b) continue;
    for (const p of plates) assert.ok(!onDisc(b, disc(p)), `${b.id}'s plate over ${p.id}'s token`);
    for (const o of placed) if (o && o !== b) assert.ok(!meets(b, o), `${b.id}'s plate over ${o.id}'s`);
  }
  return placed;
}

test("the maintainer's shot: Bia one cell above Ana, her plate goes above her, Ana's stays under Ana", () => {
  const ps = [plate("bia", 10, 7), plate("ana", 10, 8, 1)];
  const where = placePlates(ps, ps.map(disc));
  const [bia, ana] = assertClear(ps, where);
  assert.equal(where.get("ana"), undefined, "Ana's where it always was");
  assert.equal(bia.fit, "full");
  assert.ok(bia.y + bia.h <= 7 * S, "Bia's above her token");
});

test("apart, nothing moves", () => {
  const ps = [plate("bia", 10, 2), plate("ana", 10, 8)];
  assert.equal(placePlates(ps, ps.map(disc)).size, 0);
});

test("side by side: the first stays under its token, the other goes above its own", () => {
  const ps = [plate("ana", 10, 8), plate("bia", 11, 8)];
  const where = placePlates(ps, ps.map(disc));
  const [, bia] = assertClear(ps, where);
  assert.equal(where.get("ana"), undefined);
  assert.ok(bia.y + bia.h <= 8 * S);
});

test("the selected token's plate, then the viewer's own, win their usual place", () => {
  const ps = [plate("ana", 10, 8), plate("bia", 11, 8, 0)];
  const where = placePlates(ps, ps.map(disc));
  assertClear(ps, where);
  assert.equal(where.get("bia"), undefined, "the selected one under its token");
  assert.ok(where.get("ana"));
  const own = [plate("bia", 11, 8), plate("ana", 10, 8, 1)];
  assert.equal(placePlates([...own].reverse(), own.map(disc)).get("ana"), undefined, "her own under her token");
});

test("a plate goes off a pin it would cover", () => {
  const ps = [plate("a", 10, 8)];
  const pin = { x: 10 * S + 10, y: 9 * S + 10, w: 28, h: 28 };
  const where = placePlates(ps, ps.map(disc), [pin]);
  const [a] = assertClear(ps, where);
  assert.ok(!meets(a, pin));
});

test("a token on every side: no plate over a token or another plate; short of room the name alone, else nothing", () => {
  const ps = [plate("ana", 10, 8, 1)];
  for (const [c, r] of [[10, 7], [11, 7], [11, 8], [11, 9], [10, 9], [9, 9], [9, 8], [9, 7]]) ps.push(plate(`t${c}-${r}`, c, r));
  const where = placePlates(ps, ps.map(disc));
  const placed = assertClear(ps, where);
  assert.ok(placed.some((b) => b === null || b.fit !== "full"), "some plate shrank or went");
  assert.ok(placed.some((b) => b && b.fit === "full"), "the outer ones keep theirs");
});

test("a crowd stays clear, and light (measured)", () => {
  const ps = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 10; c++) ps.push(plate(`${r}-${c}`, c * 2, r * 2));
  const discs = ps.map(disc);
  const t0 = performance.now();
  let where;
  for (let i = 0; i < 100; i++) where = placePlates(ps, discs);
  const ms = (performance.now() - t0) / 100;
  assertClear(ps, where);
  console.log(`60 plates in a crowd: ${ms.toFixed(3)} ms a placement`);
  assert.ok(ms < 5, `${ms} ms`);
});
