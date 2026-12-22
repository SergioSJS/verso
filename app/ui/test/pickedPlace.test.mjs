// Where the menu of a picked thing stands (board/pickedPlace.ts, the round of
// 2026-12-22): beside it, over neither it nor a token where a side is free,
// always inside the room its editor leaves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LYING, around, placeBeside } from "../src/board/pickedPlace.ts";

const room = { lo: 8, hi: 792, left: 8, right: 992 };
const menu = { w: 200, h: 240 };
const at = { x: 484, y: 384, w: 32, h: 32 };
const over = (p, b) => p.x < b.x + b.w && p.x + menu.w > b.x && p.y < b.y + b.h && p.y + menu.h > b.y;

test("to its right, its middle on the thing's", () => {
  assert.deepEqual(placeBeside(menu, room, at, []), { x: 528, y: 280, side: "right" });
});

test("a token to the right: to its left; tokens on both sides: over them all", () => {
  const right = { x: 600, y: 380, w: 70, h: 70 };
  const left = { x: 380, y: 380, w: 70, h: 70 };
  assert.equal(placeBeside(menu, room, at, [right]).side, "left");
  const p = placeBeside(menu, room, at, [right, left]);
  assert.equal(p.side, "over");
  for (const b of [at, right, left]) assert.equal(over(p, b), false);
});

test("tokens on every side: over the fewest of them, never over the thing", () => {
  const all = [[600, 380], [380, 380], [480, 500], [480, 250], [600, 300]].map(([x, y]) => ({ x, y, w: 70, h: 70 }));
  const p = placeBeside(menu, room, at, all);
  assert.equal(p.side, "left");
  assert.equal(over(p, at), false);
});

test("at the room's edge the menu is inside it, and off the thing", () => {
  for (const [x, y] of [[8, 8], [960, 8], [8, 760], [960, 760]]) {
    const b = { x, y, w: 32, h: 32 };
    const p = placeBeside(menu, room, b, []);
    assert.ok(p.x >= room.left && p.x + menu.w <= room.right && p.y >= room.lo && p.y + menu.h <= room.hi);
    assert.equal(over(p, b), false);
  }
});

test("a lying wall: under it, and over it at the foot", () => {
  assert.equal(placeBeside(menu, room, { x: 300, y: 300, w: 300, h: 2 }, [], LYING).side, "under");
  assert.equal(placeBeside(menu, room, { x: 300, y: 700, w: 300, h: 2 }, [], LYING).side, "over");
});

test("a room smaller than the menu: at its top left, never before it", () => {
  assert.deepEqual((({ x, y }) => ({ x, y }))(placeBeside(menu, { lo: 8, hi: 100, left: 8, right: 120 }, { x: 50, y: 50, w: 10, h: 10 }, [])), { x: 8, y: 8 });
});

test("a token on the point counts with it", () => {
  assert.deepEqual(around({ x: 10, y: 10, w: 4, h: 4 }, { x: 0, y: 5, w: 20, h: 20 }), { x: 0, y: 5, w: 20, h: 20 });
});
