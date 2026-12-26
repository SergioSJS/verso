// Tokens smaller than one cell (the maintainer's decision of 2026-11-26):
// sizes ½ and ¼ beside 1 to 8, written as the number (0.5, 0.25); a token
// under one cell snaps on a finer grid inside the cell (½: the 4 quarters,
// ¼: 16 spots) wherever it lands — a drop, a drag's end, a key press, a
// teleport, a scene resized — and a key press moves it one whole cell,
// its place inside the cell kept. On a hex grid it only shrinks and sits
// at its hex's centre. A ¼ token writes no name (tokenName.ts).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/token.ts", "src/board/scene.ts", "src/board/tokenFit.ts", "src/board/tokenMove.ts", "src/board/tokenPlace.ts", "src/board/model.ts", "src/board/teleports.ts", "src/board/tokenName.ts", "src/board/tokenStrings.ts", "src/board/auras.ts", "src/board/tokenPanelStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/smallTokens",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const tk = await import("./.bundles/smallTokens/token.mjs");
const sc = await import("./.bundles/smallTokens/scene.mjs");
const fit = await import("./.bundles/smallTokens/tokenFit.mjs");
const mv = await import("./.bundles/smallTokens/tokenMove.mjs");
const tp = await import("./.bundles/smallTokens/teleports.mjs");
const nm = await import("./.bundles/smallTokens/tokenName.mjs");
const st = await import("./.bundles/smallTokens/tokenStrings.mjs");
const au = await import("./.bundles/smallTokens/auras.mjs");
const md = await import("./.bundles/smallTokens/model.mjs");

const grid = (size, more = {}) => ({ type: "square", size, sizeY: size, angle: 0, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1, ...more });
const node = (size) => ({ id: "t", type: "file", file: "Ana.md", x: 0, y: 0, width: 70, height: 70, verso: { token: { size } } });
const near = (a, b, msg) => {
  for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${msg ?? ""} ${k}: ${a[k]} ≠ ${b[k]}`);
};

describe("the sizes a token takes", () => {
  test("¼ and ½ are read as written; another fraction under a cell is the nearest of ¼, ½ and 1", () => {
    const read = (v) => tk.tokenOf(node(v)).size;
    assert.equal(read(0.5), 0.5);
    assert.equal(read(0.25), 0.25);
    assert.equal(read(0.3), 0.25);
    assert.equal(read(0.375), 0.5, "halfway goes up");
    assert.equal(read(0.6), 0.5);
    assert.equal(read(0.75), 1, "halfway goes up");
    assert.equal(read(0.01), 0.25);
    // As before: whole numbers rounded and held to 8; nothing, zero or below, 1.
    assert.equal(read(2.4), 2);
    assert.equal(read(99), 8);
    assert.equal(read(0), 1);
    assert.equal(read(-3), 1);
    assert.equal(read("0.5"), 1);
    assert.equal(tk.tokenOf({ ...node(1), verso: { token: {} } }).size, 1);
  });
  test("the window reads a size as the core does (token_cells)", () => {
    for (const v of [0.5, 0.25, 0.3, 0.375, 0.6, 0.75, 1, 1.4, 2.5, 8, 99, 0, -1, "x", null]) assert.equal(tp.tokenCells(node(v)), tk.sizeOf(v), String(v));
  });
  test("a small token's size is written as the number, never rewritten", () => {
    const t = tk.tokenOf(node(0.5));
    assert.equal(tk.tokenData(t).size, 0.5);
    assert.equal(tk.withToken(node(0.25), tk.tokenOf(node(0.25))).verso.token.size, 0.25);
  });
  test("the − and + step through ¼, ½, 1, 2 … 8, held at the ends", () => {
    assert.deepEqual(tk.SIZES, [0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(tk.sizeStep(1, -1), 0.5);
    assert.equal(tk.sizeStep(0.5, -1), 0.25);
    assert.equal(tk.sizeStep(0.25, -1), 0.25);
    assert.equal(tk.sizeStep(0.25, 1), 0.5);
    assert.equal(tk.sizeStep(0.5, 1), 1);
    assert.equal(tk.sizeStep(1, 1), 2);
    assert.equal(tk.sizeStep(8, 1), 8);
    assert.equal(tk.MIN_SIZE, 0.25);
  });
  test("½ and ¼ are shown as such and said in words, in both languages", () => {
    assert.equal(tk.sizeText(0.5), "½");
    assert.equal(tk.sizeText(0.25), "¼");
    assert.equal(tk.sizeText(3), "3");
    const pt = st.tokenStrings("pt-BR");
    const en = st.tokenStrings("en");
    assert.equal(pt.cells(0.5), "½ célula");
    assert.equal(pt.cells(0.25), "¼ de célula");
    assert.equal(pt.cellsSaid(0.5), "meia célula");
    assert.equal(pt.cellsSaid(0.25), "um quarto de célula");
    assert.equal(en.cells(0.5), "½ cell");
    assert.equal(en.cellsSaid(0.5), "half a cell");
    assert.equal(en.cellsSaid(0.25), "a quarter cell");
    assert.equal(pt.cellsSaid(2), "2 células");
    assert.ok(!pt.cells(0.5).includes("0.5") && !en.cells(0.25).includes("0.25"));
  });
  test("its box is its share of the cell, a stretched cell's across and down", () => {
    assert.deepEqual(tk.tokenDims(0.5, grid(70)), { width: 35, height: 35 });
    assert.deepEqual(tk.tokenDims(0.25, grid(100, { sizeY: 60 })), { width: 25, height: 15 });
    assert.deepEqual(tk.tokenDims(0.5, null), { width: 35, height: 35 });
  });
});

describe("a token under one cell snaps on a finer grid inside the cell", () => {
  const g = grid(70);
  test("½: four fit side by side in one cell, one in each quarter", () => {
    const spots = new Set();
    for (const [x, y] of [[2, 3], [33, 1], [4, 36], [38, 33]]) {
      const to = sc.snapBox(g, { x, y, width: 35, height: 35 }, 0.5);
      spots.add(`${to.x},${to.y}`);
    }
    assert.deepEqual([...spots].sort(), ["0,0", "0,35", "35,0", "35,35"]);
  });
  test("¼: sixteen spots in one cell", () => {
    const spots = new Set();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const to = sc.snapBox(g, { x: i * 17.5 + 3, y: j * 17.5 - 2, width: 17.5, height: 17.5 }, 0.25);
      spots.add(`${to.x},${to.y}`);
    }
    assert.equal(spots.size, 16);
    for (const s of spots) for (const v of s.split(",").map(Number)) assert.ok(v >= 0 && v < 70 && Math.abs(v / 17.5 - Math.round(v / 17.5)) < 1e-9, s);
  });
  test("a card or a token of a whole cell snaps to the cells as before", () => {
    assert.deepEqual(sc.snapBox(g, { x: 33, y: 1, width: 35, height: 35 }), { x: 0, y: 0 });
    assert.deepEqual(sc.snapBox(g, { x: 36, y: 1, width: 35, height: 35 }), { x: 70, y: 0 });
    assert.deepEqual(sc.snapBox(g, { x: 36, y: 1, width: 70, height: 70 }, 1), { x: 70, y: 0 });
  });
  test("a turned square grid: its centre to the centre of its quarter", () => {
    const t = grid(100, { angle: 90 });
    // Turned a quarter: the cell holding (30, 60) is 0..100 × 0..100; its quarters' centres at 25 and 75.
    const to = sc.snapBox(t, { x: 30 - 25, y: 60 - 25, width: 50, height: 50 }, 0.5);
    near({ x: to.x + 25, y: to.y + 25 }, { x: 25, y: 75 });
  });
  test("a hex grid: no parts of a hex, a small token sits at its hex's centre", () => {
    const hx = grid(80, { type: "hex-pointy" });
    const whole = sc.snapBox(hx, { x: 100, y: 70, width: 40, height: 40 });
    const half = sc.snapBox(hx, { x: 100, y: 70, width: 40, height: 40 }, 0.5);
    assert.deepEqual(half, whole);
    assert.equal(sc.snapGrid(hx, 0.5), hx);
  });
  test("the same snapping wherever it lands: a drop, a drag's end, Tornar token, a scene resized", () => {
    const scene = { box: { x: 1000, y: 500, width: 700, height: 700 }, grid: g };
    // A drag let go (tokensMode.tsx `dropAt`).
    assert.deepEqual(mv.dropAt({ x: 1036, y: 502, width: 35, height: 35 }, scene, 0.5), { x: 1035, y: 500 });
    // Set down or sized in a scene (tokenFit.ts `boxAt`, the scene resized, sceneFollow.ts).
    assert.deepEqual(fit.boxAt(scene, { x: 1060, y: 520 }, 0.5), { x: 1035, y: 500, width: 35, height: 35 });
    // A token of one cell made ½ in another scene: ½ of that one's cell.
    const big = { box: { x: 0, y: 0, width: 1050, height: 1050 }, grid: grid(210) };
    assert.deepEqual(fit.fitToken([big], { x: 100, y: 100, width: 70, height: 70 }, 0.5, "centre"), { x: 105, y: 105, width: 105, height: 105 });
    assert.equal(fit.fitToken([big], { x: 105, y: 105, width: 105, height: 105 }, 0.5, "centre"), null, "already its size there");
  });
});

describe("a token of an even size on a turned square grid: its centre on a corner its cells share", () => {
  // As the upright grid's corner-on-a-corner puts it; the centre of a cell
  // put a 2-cell token half a cell off its cells (review of 2026-12-06).
  const g = grid(100, { angle: 30, origin: [300, 300] });
  const onCorner = (p) => {
    const q = sc.toGridSpace(g, [p.x, p.y]);
    // Within the hundredth a box is rounded to.
    return q.every((v) => Math.abs(v / 100 - Math.round(v / 100)) < 1e-4);
  };
  const onCentre = (p) => {
    const q = sc.toGridSpace(g, [p.x, p.y]);
    return q.every((v) => Math.abs(v / 100 - 0.5 - Math.round(v / 100 - 0.5)) < 1e-6);
  };
  const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  test("2, 4, 6 and 8 cells on a corner, the nearest; 1, 3 and 5 on a cell's centre, as before", () => {
    for (const n of [2, 4, 6, 8]) {
      const to = sc.snapBox(g, { x: 330 - n * 50, y: 360 - n * 50, width: n * 100, height: n * 100 }, n);
      const c = { x: to.x + n * 50, y: to.y + n * 50 };
      assert.ok(onCorner(c), `${n}: ${JSON.stringify(c)}`);
      // The nearest corner: under half a cell's diagonal from the point.
      assert.ok(Math.hypot(c.x - 330, c.y - 360) <= 50 * Math.SQRT2 + 1e-6, `${n} near`);
    }
    for (const n of [1, 3, 5]) {
      const to = sc.snapBox(g, { x: 330 - n * 50, y: 360 - n * 50, width: n * 100, height: n * 100 }, n);
      assert.ok(onCentre({ x: to.x + n * 50, y: to.y + n * 50 }), `${n}`);
    }
  });
  test("the same wherever it lands: a drop, a key press, set down in a scene, a teleport", () => {
    const scene = { box: { x: 0, y: 0, width: 2000, height: 2000 }, grid: g };
    const at = fit.boxAt(scene, { x: 330, y: 360 }, 2);
    assert.ok(onCorner(mid(at)), "boxAt");
    const d = mv.stepOf(g, "d");
    const stepped = mv.dropAt({ ...at, x: at.x + d[0], y: at.y + d[1] }, scene, 2);
    assert.ok(onCorner({ x: stepped.x + 100, y: stepped.y + 100 }), "a key press");
    assert.ok(Math.abs(Math.hypot(stepped.x - at.x, stepped.y - at.y) - 100) < 0.02, "one cell");
    // The core's mirror (teleports.ts `boxIn`, `board_teleport::box_in`): to the hundredth.
    const r = tp.boxIn({ size: 100, sizeY: 100, angle: 30, square: [300, 300] }, [330, 360], 2);
    assert.ok(Math.abs(r[0] - at.x) <= 0.01 && Math.abs(r[1] - at.y) <= 0.01, `${r} vs ${JSON.stringify(at)}`);
  });
});

describe("a key press moves a small token one whole cell, its place inside the cell kept", () => {
  test("arrows and W A S D: one cell of 70, the quarter kept", () => {
    const g = grid(70);
    const scene = { box: { x: 0, y: 0, width: 700, height: 700 }, grid: g };
    const at = { x: 105, y: 140, width: 35, height: 35 };
    for (const [key, want] of [["ArrowRight", { x: 175, y: 140 }], ["a", { x: 35, y: 140 }], ["w", { x: 105, y: 70 }], ["ArrowDown", { x: 105, y: 210 }]]) {
      const d = mv.stepOf(g, key);
      assert.deepEqual(mv.dropAt({ ...at, x: at.x + d[0], y: at.y + d[1] }, scene, 0.5), want, key);
    }
  });
  test("¼ on a turned grid: one of its cells along its axis, the spot kept", () => {
    const g = grid(100, { angle: 30, origin: [300, 300] });
    const scene = { box: { x: 0, y: 0, width: 2000, height: 2000 }, grid: g };
    const at = fit.boxAt(scene, { x: 330, y: 360 }, 0.25);
    const d = mv.stepOf(g, "d");
    const to = mv.dropAt({ ...at, x: at.x + d[0], y: at.y + d[1] }, scene, 0.25);
    near(to, { x: Math.round((at.x + d[0]) * 100) / 100, y: Math.round((at.y + d[1]) * 100) / 100 });
  });
});

describe("a teleport lands a small token at its share of the far cell", () => {
  const cell = { size: 210, sizeY: 210, angle: 0, square: [1000, 0] };
  test("½ of 210 on a corner of one of the far cell's quarters", () => {
    assert.deepEqual(tp.boxIn(cell, [1315, 315], 0.5), [1315, 315, 1420, 420]);
  });
  test("¼ of 210 on one of its sixteen spots", () => {
    assert.deepEqual(tp.boxIn(cell, [1315, 315], 0.25), [1315, 315, 1367.5, 367.5]);
  });
  test("a hex: centred on the point", () => {
    assert.deepEqual(tp.boxIn({ size: 80, sizeY: 80, angle: 0, square: null }, [200, 200], 0.5), [180, 180, 220, 220]);
  });
});

describe("a small token stays legible and pure", () => {
  test("a ¼ token writes no name, at any zoom; a ½ one as any token, by its size on the screen", () => {
    assert.equal(nm.namesInside(0.25, 400), false);
    assert.equal(nm.namesInside(0.5, nm.NAME_FROM), true);
    assert.equal(nm.namesInside(0.5, nm.NAME_FROM - 1), false);
    assert.equal(nm.namesInside(1, 70), true);
  });
  test("its auras count the scene's cells, not its own box", () => {
    const t = { id: "t", x: 0, y: 0, width: 35, height: 35, token: { ...tk.tokenOf(node(0.5)), rest: { auras: [{ radius: 1, color: "#ff0000", seen: "all" }] } } };
    const [d] = au.discsOf([t]);
    assert.equal(d.r, 17.5 + 70);
  });
});

describe("a small token is read at its exact spot and size, the file untouched (decided 2026-11-26, corrected on read)", () => {
  const frame = { id: "cena", type: "group", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: grid(70) } } };
  const tokenAt = (size, x, y, w) => ({ id: "t", type: "file", file: "Ana.md", x, y, width: w, height: w, verso: { token: { size } } });
  const read = (n, g = frame) => md.toElements({ nodes: [g, n], edges: [] }).find((e) => e.id === "t");
  const shown = (e) => [e.x, e.y, e.width, e.height];

  test("¼ written 18 across at 193 reads back 17.5 across on its multiple of 17.5", () => {
    const n = tokenAt(0.25, 193, 473, 18);
    const e = read(n);
    assert.deepEqual(shown(e), [192.5, 472.5, 17.5, 17.5]);
    assert.equal(192.5 / 17.5, Math.round(192.5 / 17.5));
    assert.deepEqual(e.customData.shownAt, { x: 192.5, y: 472.5, width: 17.5, height: 17.5 });
  });
  test("½ likewise: 36 across at 71 reads 35 across at 70", () => {
    assert.deepEqual(shown(read(tokenAt(0.5, 71, 105, 36))), [70, 105, 35, 35]);
  });
  test("a token of one cell, or a ¼ already at its exact box, is untouched", () => {
    assert.deepEqual(shown(read(tokenAt(1, 71, 105, 70))), [71, 105, 70, 70]);
    const exact = read(tokenAt(0.25, 192.5, 472.5, 17.5));
    assert.deepEqual(shown(exact), [192.5, 472.5, 17.5, 17.5]);
    assert.equal(exact.customData.shownAt, undefined);
    assert.deepEqual(shown(read(tokenAt(undefined, 71, 105, 70))), [71, 105, 70, 70]);
  });
  test("a box that is not a rounding of the exact one is left where the file put it", () => {
    assert.deepEqual(shown(read(tokenAt(0.25, 190, 473, 18))), [190, 473, 18, 18]);
    assert.deepEqual(shown(read(tokenAt(0.25, 193, 473, 30))), [193, 473, 30, 30]);
  });
  test("a hex grid, a scene that does not snap, no scene: as the file has it", () => {
    const hex = { ...frame, verso: { scene: { version: 1, grid: grid(70, { type: "hex-pointy" }) } } };
    const free = { ...frame, verso: { scene: { version: 1, grid: grid(70, { snap: false }) } } };
    assert.deepEqual(shown(read(tokenAt(0.25, 193, 473, 18), hex)), [193, 473, 18, 18]);
    assert.deepEqual(shown(read(tokenAt(0.25, 193, 473, 18), free)), [193, 473, 18, 18]);
    assert.deepEqual(shown(read(tokenAt(0.25, 193, 473, 18), { id: "g", type: "group", x: 0, y: 0, width: 700, height: 700 })), [193, 473, 18, 18]);
  });
  test("a scene with an origin and its own corner: the spots count from the scene", () => {
    const f = { ...frame, x: 1000, y: 500, verso: { scene: { version: 1, grid: grid(70, { origin: [0, 0] }) } } };
    assert.deepEqual(shown(read(tokenAt(0.25, 1193, 973, 18), f)), [1192.5, 972.5, 17.5, 17.5]);
  });
  test("nothing is written: the node is as it was, an unmoved token writes no box, a moved one writes whole numbers", () => {
    const n = tokenAt(0.25, 193, 473, 18);
    const doc = { nodes: [frame, n], edges: [] };
    const before = JSON.stringify(doc);
    const els = md.toElements(doc);
    assert.equal(JSON.stringify(doc), before, "reading does not touch the file's data");
    const back = md.fromElements(els, doc);
    assert.equal(JSON.stringify(back.nodes.find((x) => x.id === "t")), JSON.stringify(n), "an unmoved token is written as it was");
    const moved = els.map((e) => (e.id === "t" ? { ...e, x: e.x + 70, y: e.y } : e));
    const w = md.fromElements(moved, doc).nodes.find((x) => x.id === "t");
    assert.deepEqual([w.x, w.y, w.width, w.height], [263, 473, 18, 18], "a move writes whole numbers, the size as the file has it");
  });
});

test("a token with no name served is said so, never by a name it has not (2026-12-22: Token token)", () => {
  assert.equal(st.tokenStrings("pt-BR").token(""), "Token sem nome");
  assert.equal(st.tokenStrings("en").token(""), "Token with no name");
  assert.equal(st.tokenStrings("pt-BR").token("Ogro 1"), "Token Ogro 1");
});
