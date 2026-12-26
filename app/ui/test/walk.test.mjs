// A token moved by a finger, the window's half (ADR 0121 item 5a): the
// arrows round it as the grid lies, how far a way is as the grid counts it,
// and the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/walk.ts", "src/board/moveStrings.ts", "src/board/turned.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/walk",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { padSteps, cellsOfWay } = await import("./.bundles/walk/walk.mjs");
const { Turning, turnedBy } = await import("./.bundles/walk/turned.mjs");
const { moveStrings, isRefusedMoveLine } = await import("./.bundles/walk/moveStrings.mjs");

const grid = (type, more = {}) => ({ type, size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 1, width: 1, ...more });
const winds = (g) => padSteps(g).map((s) => s.wind).join(" ");

describe("the arrows round a token", () => {
  test("eight on a square grid and with none, a cell each way", () => {
    assert.equal(winds(grid("square")), "e se s sw w nw n ne");
    assert.deepEqual(padSteps(grid("square")).find((s) => s.wind === "ne").d, [50, -50]);
    assert.equal(winds(null), "e se s sw w nw n ne");
    assert.deepEqual(padSteps(null)[0].d, [70, 0]);
  });
  test("six on a hex grid, each to a neighbour", () => {
    assert.equal(winds(grid("hex-pointy")), "e se sw w nw ne");
    assert.equal(winds(grid("hex-flat")), "se s sw nw n ne");
    for (const type of ["hex-pointy", "hex-flat"]) for (const s of padSteps(grid(type))) assert.ok(Math.abs(Math.hypot(...s.d) - 50) < 1e-9);
  });
  test("a grid of two cell sizes steps by each", () => {
    const g = grid("square", { sizeY: 60 });
    assert.deepEqual(padSteps(g).find((s) => s.wind === "s").d.map((v) => Math.round(v)), [0, 60]);
  });
});

describe("how far a way is", () => {
  const way = (...cells) => cells.map(([x, y]) => [x * 50 + 25, y * 50 + 25]);
  test("5-10-5 alternates over the whole way", () => {
    const four = way([0, 0], [1, 1], [2, 2], [3, 3], [4, 4]);
    assert.equal(cellsOfWay(grid("square"), four), 6);
    assert.equal(cellsOfWay(grid("square"), way([0, 0], [1, 1], [2, 1], [3, 2])), 4);
    assert.equal(cellsOfWay(grid("square", { diagonals: "equal" }), four), 4);
    assert.ok(Math.abs(cellsOfWay(grid("square", { diagonals: "euclid" }), four) - 4 * Math.SQRT2) < 1e-9);
  });
  test("a hex way is its steps", () => {
    const [a] = padSteps(grid("hex-pointy")).filter((s) => s.wind === "se");
    assert.equal(cellsOfWay(grid("hex-pointy"), [[0, 0], a.d, [a.d[0] * 2, a.d[1] * 2]]), 2);
  });
});

test("the words, in both languages", () => {
  for (const lang of ["pt-BR", "en"]) {
    const s = moveStrings(lang);
    assert.ok(s.walkAsk("9 m").includes("9 m") && s.walkAsk(null).endsWith("?"));
    assert.equal(Object.keys(s.winds).length, 8);
    assert.ok(isRefusedMoveLine(s.noWay));
  }
});

// A phone turned over the map: the middle stays the middle, and nothing but a
// turn moves the view.
describe("the board of a phone turned", () => {
  test("half of what each side gained or lost", () => {
    assert.deepEqual(turnedBy({ w: 421, h: 786 }, { w: 890, h: 300 }), { x: 234.5, y: -243 });
    assert.deepEqual(turnedBy({ w: 890, h: 300 }, { w: 421, h: 786 }), { x: -234.5, y: 243 });
  });
  test("a panel opened, a bar gone, or a board out of sight: not turned", () => {
    assert.equal(turnedBy({ w: 1500, h: 900 }, { w: 1100, h: 900 }), null);
    assert.equal(turnedBy({ w: 421, h: 786 }, { w: 421, h: 740 }), null);
    // Wider than tall now, yet only one side changed.
    assert.equal(turnedBy({ w: 421, h: 786 }, { w: 421, h: 300 }), null);
    assert.equal(turnedBy({ w: 1000, h: 900 }, { w: 700, h: 900 }), null);
    assert.equal(turnedBy({ w: 0, h: 0 }, { w: 421, h: 786 }), null);
    assert.equal(turnedBy({ w: 421, h: 786 }, { w: 0, h: 0 }), null);
  });
  // The sizes the board of a real phone went through, 2026-12-23.
  test("a turn in steps ends where one in a single step does", () => {
    const t = new Turning({ w: 421, h: 806 });
    const sum = (sizes) => sizes.map((s) => t.to(s)).reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }));
    assert.deepEqual(sum([{ w: 385, h: 813 }, { w: 901, h: 297 }]), { x: 240, y: -254.5 });
    t.rest({ w: 901, h: 297 });
    assert.deepEqual(sum([{ w: 450, h: 72 }, { w: 203, h: 319 }, { w: 421, h: 806 }]), { x: -240, y: 254.5 });
    // Turned back before it came to rest: as if it had not been turned.
    t.rest({ w: 421, h: 806 });
    assert.deepEqual(sum([{ w: 901, h: 297 }, { w: 421, h: 806 }]), { x: 0, y: 0 });
  });
});
