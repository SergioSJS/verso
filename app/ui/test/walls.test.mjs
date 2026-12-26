// The walls and doors of a scene (ADR 0121 item 7, step T8; Status item 18
// (b)): the format `verso.scene.walls`, what is kept as read, the edits, and
// above all where a change goes — a door's open and locked state to the
// table's server (one tiny message), everything else to the file — so a door
// toggled never sends the scene's whole node (0.28 MB at the 4,000-segment
// cap). Also the words in both languages and what the editor draws.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/walls.ts", "src/board/wallsStrings.ts", "src/board/wallsDraw.ts", "src/board/scene.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/walls",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const w = await import("./.bundles/walls/walls.mjs");
const { wallStrings } = await import("./.bundles/walls/wallsStrings.mjs");
const { drawWalls, drawWallsSeen, DASH, NO_LOOK } = await import("./.bundles/walls/wallsDraw.mjs");
const sc = await import("./.bundles/walls/scene.mjs");

const FILE = {
  version: 1,
  segments: [
    { id: "a", line: [0, 0, 100, 0] },
    { id: "b", line: [100, 0, 200, 0], blocks: "move" },
    { id: "d", line: [200, 0, 300, 0], door: {} },
    { id: "l", line: [300, 0, 400, 0], door: { locked: true } },
    { id: "s", line: [400, 0, 500, 0], door: { secret: true, open: true } },
    { id: "z", line: [1, 2, 3], whatever: true },
  ],
  note: "kept",
};

describe("The format", () => {
  test("read as it is, written back as it was: unknown keys and segments kept", () => {
    const ws = w.wallsOf(FILE);
    assert.equal(ws.list.length, 5);
    assert.equal(ws.foreign.length, 1);
    assert.deepEqual(w.wallsData(ws), { ...FILE, segments: [...FILE.segments.slice(0, 5), FILE.segments[5]] });
    assert.ok(w.sameWalls(ws, w.wallsOf(w.wallsData(ws))));
  });

  test("a door's keys are written only when true", () => {
    const ws = w.wallsOf(FILE);
    const d = ws.list.find((x) => x.id === "d");
    assert.deepEqual(w.wallData(d), { id: "d", line: [200, 0, 300, 0], door: {} });
    assert.deepEqual(w.wallData(ws.list.find((x) => x.id === "s")).door, { open: true, secret: true });
    assert.deepEqual(w.wallData(ws.list.find((x) => x.id === "b")), { id: "b", line: [100, 0, 200, 0], blocks: "move" });
  });

  test("nothing there is nothing written; a later version or another shape is left alone", () => {
    assert.equal(w.wallsData(w.noWalls()), null);
    assert.deepEqual(w.restWith({ other: 1, walls: { version: 1, segments: [] } }, w.noWalls()), { other: 1 });
    assert.equal(w.readable(undefined), true);
    assert.equal(w.readable({ version: 1, segments: [] }), true);
    assert.equal(w.readable({ segments: [] }), true);
    assert.equal(w.readable({ version: 2, segments: [] }), false);
    assert.equal(w.readable([["zqwall"]]), false);
    assert.equal(w.readable("walls"), false);
  });

  test("the scene's other keys are kept when walls are written", () => {
    const rest = { fog: { outline: "x" }, lights: [1] };
    const out = w.restWith(rest, w.add(w.noWalls(), w.make("k", [0, 0], [50, 0], false)));
    assert.deepEqual(Object.keys(out).sort(), ["fog", "lights", "walls"]);
    assert.deepEqual(out.fog, rest.fog);
    // And through the scene's own writing and reading.
    const scene = sc.sceneOf({ type: "group", verso: { scene: { grid: { type: "square", size: 50 }, ...out } } }, "en");
    assert.deepEqual(w.wallsData(w.wallsOf(scene.rest.walls)).segments[0], { id: "k", line: [0, 0, 50, 0] });
  });
});

describe("The edits", () => {
  test("a wall of no length is no wall; a door starts shut; no cap holds", () => {
    assert.equal(w.make("x", [5, 5], [5, 5], false), null);
    assert.deepEqual(w.make("x", [0, 0], [5, 0], true).door, { open: false, locked: false, secret: false });
    let ws = w.noWalls();
    ws = { ...ws, list: Array.from({ length: w.WALLS_WARN }, (_, i) => w.make(`w${i}`, [0, i], [9, i], false)) };
    const more = w.add(ws, w.make("more", [0, 0], [1, 1], false));
    assert.equal(more.list.length, w.WALLS_WARN + 1);
    assert.equal(w.add(more, w.make("more2", [0, 1], [1, 2], false)).list.length, w.WALLS_WARN + 2);
  });

  test("a door put along a wall takes its place: the wall is cut to what is left on either side (2026-12-22)", () => {
    const walls = (...lines) => w.wallsOf({ version: 1, segments: lines.map((line, i) => ({ id: `w${i}`, line, ...(i === 0 ? { blocks: "sight" } : {}) })) });
    const put = (ws, a, b) => {
      const r = w.addDoor(ws, w.make("door", a, b, true));
      return { cut: r.cut, lines: r.walls.list.filter((x) => !x.door).map((x) => x.line), doors: r.walls.list.filter((x) => x.door).length, list: r.walls.list };
    };
    // In the middle: two pieces, of the wall's kind, each with an id of its own.
    const mid = put(walls([0, 0, 300, 0]), [100, 0], [150, 0]);
    assert.equal(mid.cut, true);
    assert.deepEqual(mid.lines, [[0, 0, 100, 0], [150, 0, 300, 0]]);
    assert.equal(mid.doors, 1);
    assert.equal(new Set(mid.list.map((x) => x.id)).size, 3);
    assert.ok(mid.list.filter((x) => !x.door).every((x) => x.blocks === "sight"));
    // Drawn the other way, and the wall too: the same gap.
    assert.deepEqual(put(walls([300, 0, 0, 0]), [100, 0], [150, 0]).lines, [[300, 0, 150, 0], [100, 0, 0, 0]]);
    // Over the whole of it (an imported map's own piece), or past its end.
    assert.deepEqual(put(walls([100, 0, 150, 0]), [100, 0], [150, 0]).lines, []);
    assert.deepEqual(put(walls([0, 0, 120, 0]), [100, 0], [150, 0]).lines, [[0, 0, 100, 0]]);
    // Two pieces of one wall, each cut where the door lies.
    assert.deepEqual(put(walls([0, 0, 120, 0], [120, 0, 300, 0]), [100, 0], [150, 0]).lines, [[0, 0, 100, 0], [150, 0, 300, 0]]);
    // A slanted wall, clicked by hand a little off it.
    const slant = put(walls([0, 0, 300, 300]), [101, 99], [149, 151]);
    assert.equal(slant.lines.length, 2);
    // Across a wall, beside it, or only touching its end: left whole.
    for (const [a, b] of [[[100, -50], [100, 50]], [[100, 20], [150, 20]], [[300, 0], [350, 0]], [[300, 0], [300, 50]]]) {
      const r = put(walls([0, 0, 300, 0]), a, b);
      assert.equal(r.cut, false, `${a} ${b}`);
      assert.deepEqual(r.lines, [[0, 0, 300, 0]]);
    }
    // A door set again where one stands: one door; a longer one is let be.
    const has = w.wallsOf({ version: 1, segments: [{ id: "d", line: [100, 0, 150, 0], door: { locked: true } }] });
    assert.equal(put(has, [100, 0], [150, 0]).doors, 1);
    assert.equal(put(has, [110, 0], [130, 0]).doors, 2);
  });

  test("opening a locked door unlocks it; a wall is no door", () => {
    const ws = w.wallsOf(FILE);
    const t = w.toggleDoor(ws, "l");
    assert.deepEqual(t.list.find((x) => x.id === "l").door, { open: true, locked: false, secret: false });
    assert.deepEqual(w.toggleDoor(ws, "a"), ws);
  });

  test("ends snap to the grid's half cells, or whole units with none; arrows step on the lattice", () => {
    const g = sc.defaultGrid("en", "square", 50);
    assert.deepEqual(w.snapWall(g, [26, 74]), [25, 75]);
    assert.deepEqual(w.snapWall(null, [3.6, 4.2]), [4, 4]);
    assert.deepEqual(w.stepWall(g, "ArrowRight", false, [25, 25]), [50, 25]);
    assert.deepEqual(w.stepWall(g, "ArrowDown", true, [25, 25]), [25, 75]);
    assert.equal(w.stepWall(g, "a", false, [0, 0]), null);
  });

  test("a wall is found near a point, a door winning a tie; an end near an end", () => {
    const ws = w.wallsOf({ version: 1, segments: [{ id: "a", line: [0, 0, 100, 0] }, { id: "d", line: [0, 0, 100, 0], door: {} }] });
    assert.equal(w.wallAt(ws.list, [50, 5], 14).id, "d");
    assert.equal(w.wallAt(ws.list, [50, 50], 14), null);
    assert.equal(w.endAt(ws.list[0], [3, 3], 14), 0);
    assert.equal(w.endAt(ws.list[0], [97, 3], 14), 1);
    assert.equal(w.endAt(ws.list[0], [50, 3], 14), null);
  });
});

describe("Where a change goes", () => {
  const file = w.wallsOf(FILE);
  const played = new Map([["l", { open: true, locked: false }]]);

  test("withPlay: a door the table keeps has the table's state, the rest the file's", () => {
    const eff = w.withPlay(file, played);
    assert.deepEqual(eff.list.find((x) => x.id === "l").door, { open: true, locked: false, secret: false });
    assert.deepEqual(eff.list.find((x) => x.id === "d").door, { open: false, locked: false, secret: false });
    assert.equal(w.withPlay(file, new Map()), file);
  });

  test("a toggle is the table's alone: the file is not touched", () => {
    const eff = w.withPlay(file, played);
    const { file: out, plays } = w.split(file, played, w.toggleDoor(eff, "d"));
    assert.ok(w.sameWalls(out, file), "the file's walls are as they were");
    assert.deepEqual(plays, [{ wall: "d", state: { open: true, locked: false } }]);
  });

  test("locking, unlocking and opening a played door are the table's too", () => {
    const eff = w.withPlay(file, played);
    const locked = { ...eff, list: eff.list.map((x) => (x.id === "l" ? { ...x, door: { ...x.door, locked: true, open: false } } : x)) };
    const r = w.split(file, played, locked);
    assert.ok(w.sameWalls(r.file, file));
    assert.deepEqual(r.plays, [{ wall: "l", state: { open: false, locked: true } }]);
  });

  test("a wall drawn or moved is the file's alone: no message to the table", () => {
    const eff = w.withPlay(file, played);
    const moved = w.moveWall(eff, "a", { line: [0, 50, 100, 50] });
    const r = w.split(file, played, moved);
    assert.deepEqual(r.plays, []);
    assert.deepEqual(r.file.list.find((x) => x.id === "a").line, [0, 50, 100, 50]);
    const added = w.add(eff, w.make("n", [0, 0], [9, 0], false));
    assert.deepEqual(w.split(file, played, added).plays, []);
  });

  test("the file keeps each door's own state; the secret mark is the file's", () => {
    const eff = w.withPlay(file, played);
    const flipped = { ...eff, list: eff.list.map((x) => (x.id === "d" ? { ...x, door: { open: true, locked: false, secret: true } } : x)) };
    const r = w.split(file, played, flipped);
    assert.deepEqual(r.file.list.find((x) => x.id === "d").door, { open: false, locked: false, secret: true });
    assert.deepEqual(r.plays, [{ wall: "d", state: { open: true, locked: false } }]);
    assert.deepEqual(r.file.list.find((x) => x.id === "l").door, { open: false, locked: true, secret: false }, "the file's own, not the table's");
  });

  test("a door made new starts shut in the file with nothing kept; one removed, or made a wall, is forgotten", () => {
    const eff = w.withPlay(file, played);
    const fresh = w.add(eff, w.make("n", [0, 0], [9, 0], true));
    const a = w.split(file, played, fresh);
    assert.deepEqual(a.plays, []);
    assert.deepEqual(a.file.list.find((x) => x.id === "n").door, { open: false, locked: false, secret: false });
    const gone = w.remove(eff, "l");
    assert.deepEqual(w.split(file, played, gone).plays, [{ wall: "l", state: null }]);
    const wall = w.asDoor(eff, "l", false);
    assert.deepEqual(w.split(file, played, wall).plays, [{ wall: "l", state: null }]);
  });

  test("the message of a toggle is tiny and the scene's node is not (the decision's point, at the cap)", () => {
    const big = { version: 1, segments: Array.from({ length: 4000 }, (_, i) => ({ id: `w${String(i).padStart(5, "0")}`, line: [i % 80 * 25 + 12.5, Math.floor(i / 80) * 25 + 0.5, i % 80 * 25 + 37.5, Math.floor(i / 80) * 25 + 0.5], ...(i % 10 === 0 ? { door: {} } : {}) })) };
    const node = JSON.stringify({ type: "group", verso: { scene: { walls: big } } });
    const ws = w.wallsOf(big);
    const { plays } = w.split(ws, new Map(), w.toggleDoor(ws, "w00010"));
    const message = JSON.stringify({ table: "", board: "Cripta.canvas", change: { kind: "set", scene: "k3f9ax", wall: plays[0].wall, ...plays[0].state } });
    assert.ok(node.length > 200_000, `the node is ${node.length} bytes`);
    assert.ok(message.length < 140, `the toggle is ${message.length} bytes`);
  });
});

describe("An import's walls as a scene's", () => {
  test("lines and doors relative to the scene's corner; stairs left out; types read as the generator's", () => {
    const raw = {
      lines: [[110, 120, 210, 120], "bad", [1, 2]],
      doors: [
        { line: [210, 120, 260, 120], type: 1 },
        { line: [10, 20, 60, 20], type: 2 },
        { line: [10, 20, 60, 20], type: 3 },
        { line: [10, 20, 60, 20], type: 6 },
        { line: [10, 20, 60, 20], type: 7 },
        { line: [10, 20, 60, 20], type: 4 },
      ],
    };
    const out = w.fromWatabou(raw, [10, 20]);
    assert.equal(out.length, 6);
    assert.deepEqual(out[0].line, [100, 100, 200, 100]);
    assert.deepEqual(out.slice(1).map((x) => x.door), [
      { open: false, locked: false, secret: false },
      { open: true, locked: false, secret: false },
      { open: false, locked: false, secret: true },
      { open: false, locked: true, secret: false },
      { open: false, locked: false, secret: false },
    ]);
    assert.equal(new Set(out.map((x) => x.id)).size, out.length);
  });

  test("no cap: every line of a big import is a wall", () => {
    const lines = Array.from({ length: w.WALLS_WARN + 50 }, (_, i) => [0, i, 9, i]);
    assert.equal(w.fromWatabou({ lines }, [0, 0]).length, w.WALLS_WARN + 50);
  });

  test("the many-walls warning, in both languages, names the count in the language's own format", () => {
    assert.equal(wallStrings("pt-BR").many(12000), "Este mapa tem 12.000 paredes; pode ficar lento no celular");
    assert.equal(wallStrings("en").many(12000), "This map has 12,000 walls; it may be slow on a phone");
    assert.equal(w.crossesWarn(9999, 10000), true);
    assert.equal(w.crossesWarn(10000, 10001), false);
    assert.equal(w.crossesWarn(9998, 9999), false);
  });
});

describe("The words and the drawing", () => {
  test("every word in both languages, the same ones", () => {
    const pt = wallStrings("pt-BR");
    const en = wallStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      if (typeof en[k] === "string") assert.ok(en[k].length > 0 && pt[k].length > 0, k);
    }
    assert.notEqual(pt.walls, en.walls);
    // The bar's plain count (walls and doors apart) and its line, by the moment and the pointer.
    assert.equal(pt.count(1, 2), "1 parede, 2 portas");
    assert.equal(en.count(0, 1), "0 walls, 1 door");
    for (const k of ["draw", "drawMore", "half", "halfMore", "door", "doorMore", "select", "picked", "many", "toggle"]) {
      assert.ok(pt.hint(k, true).length > 0 && en.hint(k, false).length > 0, k);
    }
    assert.match(pt.hint("draw", false), /^Clique para pôr o primeiro ponto, ou arraste de um canto a outro\. Esc termina a linha\.$/);
    assert.match(en.hint("draw", true), /^Tap /);
    // A phone has no Esc key: a tap is what it says.
    for (const k of ["draw", "drawMore", "half", "halfMore", "door", "doorMore", "select", "picked", "many", "toggle"]) {
      for (const words of [pt, en]) assert.doesNotMatch(words.hint(k, true), /\bEsc\b/, k);
    }
    assert.match(pt.hint("drawMore", true), /^Toque no próximo ponto para continuar a linha, ou no último para terminar\.$/);
    assert.match(en.hint("halfMore", false), /half wall\. Esc ends the line\.$/);
    assert.equal(w.describe(w.wallsOf(FILE).list[3], { wall: "wall", door: "door", open: "open", shut: "shut", locked: "locked", secret: "secret", blocks: en.blocks }, (n) => `${n / 50} cells`), "door, shut, locked, 2 cells", "no coordinates: the kind, the state and the length");
  });

  test("a half wall's words: the tool says it blocks movement, not sight or light; several picked are counted", () => {
    const pt = wallStrings("pt-BR");
    const en = wallStrings("en");
    assert.equal(pt.modeHalfShort, "Meia parede");
    assert.equal(en.modeHalfShort, "Half wall");
    assert.match(pt.modeHalf, /bloqueia o movimento, não a visão nem a luz/);
    assert.match(en.modeHalf, /blocks movement, not sight or light/);
    assert.equal(pt.pickedMany(12), "12 escolhidas");
    assert.equal(en.pickedMany(12), "12 selected");
    assert.match(pt.blocks.move, /meia parede/);
  });

  test("each kind of wall has its own line, drawn the same in the editor and outside it", () => {
    const kinds = ["sight+light", "sight", "light", "move"];
    const seen = new Set(kinds.map((k) => JSON.stringify(DASH[k])));
    assert.equal(seen.size, 4, "four patterns, one per kind");
    assert.deepEqual(DASH["sight+light"], [], "a full wall is solid");
    const dashes = (draw) => {
      const out = [];
      let cur = [];
      const ctx = new Proxy({ canvas: { dataset: {} } }, { get: (t, k) => (k in t ? t[k] : k === "setLineDash" ? (d) => (cur = d) : k === "stroke" ? () => out.push(JSON.stringify(cur)) : () => undefined), set: () => true });
      draw(ctx);
      return out;
    };
    const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 1000, height: 800 };
    for (const k of kinds) {
      const list = [{ id: "x", line: [10, 10, 200, 10], blocks: k, door: null }];
      const ed = dashes((ctx) => drawWalls(ctx, [{ id: "s", box: { x: 0, y: 0, width: 1000, height: 1000 }, list }], NO_LOOK, v, 1));
      assert.ok(ed.includes(JSON.stringify(DASH[k])), `the editor draws ${k} in its pattern`);
      const out = dashes((ctx) => drawWallsSeen(ctx, [{ box: { x: 0, y: 0, width: 1000, height: 1000 }, list }], v, 1));
      assert.ok(out.includes(JSON.stringify(DASH[k])), `outside the editor ${k} in its pattern`);
    }
  });

  // The review of 2026-12-22: a secret door was the same violet dashes with a
  // ring open, shut or locked, and a picked door one blue line.
  test("a door's state is told whatever its kind: dashed only when open, the ring and the lock's bar both, the picked one too", () => {
    const seen = (door, picked) => {
      const out = { dashed: false, ring: 0, bar: 0 };
      let cur = [];
      const calls = { setLineDash: (d) => (cur = d), stroke: () => (out.dashed ||= cur.length > 0), arc: () => out.ring++, rect: () => out.bar++ };
      const ctx = new Proxy({ canvas: { dataset: {} } }, { get: (t, k) => (k in t ? t[k] : (calls[k] ?? (() => undefined))), set: () => true });
      const list = [{ id: "x", line: [10, 10, 200, 10], blocks: "sight+light", door: { open: false, locked: false, secret: false, ...door } }];
      // Picked with others: no handles on its ends, which are rings too.
      const look = picked ? { ...NO_LOOK, scene: "s", many: new Set(["x"]) } : NO_LOOK;
      drawWalls(ctx, [{ id: "s", box: { x: 0, y: 0, width: 1000, height: 1000 }, list }], look, { scrollX: 0, scrollY: 0, zoom: 1, width: 1000, height: 800 }, 1);
      return out;
    };
    for (const picked of [false, true]) {
      assert.deepEqual(seen({}, picked), { dashed: false, ring: 0, bar: 0 });
      assert.deepEqual(seen({ open: true }, picked), { dashed: true, ring: 0, bar: 0 });
      assert.deepEqual(seen({ locked: true }, picked), { dashed: false, ring: 0, bar: 1 });
      assert.deepEqual(seen({ secret: true }, picked), { dashed: false, ring: 1, bar: 0 });
      assert.deepEqual(seen({ secret: true, open: true }, picked), { dashed: true, ring: 1, bar: 0 });
      assert.deepEqual(seen({ secret: true, locked: true }, picked), { dashed: false, ring: 1, bar: 1 });
    }
  });

  test("the box drawn to pick several and the several picked are drawn", () => {
    let rects = 0;
    let strokes = 0;
    const ctx = new Proxy({ canvas: { dataset: {} } }, { get: (t, k) => (k in t ? t[k] : k === "strokeRect" ? () => rects++ : k === "stroke" ? () => strokes++ : () => undefined), set: () => true });
    const scenes = [{ id: "s", box: { x: 0, y: 0, width: 1000, height: 1000 }, list: w.wallsOf(FILE).list }];
    drawWalls(ctx, scenes, { ...NO_LOOK, scene: "s", many: new Set(["a", "b"]), band: [0, -10, 250, 10] }, { scrollX: 0, scrollY: 0, zoom: 1, width: 1000, height: 800 }, 1);
    assert.equal(rects, 2, "the box: its light edge and its dashed blue line");
    assert.ok(strokes >= scenes[0].list.length * 2);
  });

  test("it draws only what is in view, and says how long it took", () => {
    let strokes = 0;
    const ctx = new Proxy({ canvas: { dataset: {} } }, { get: (t, k) => (k in t ? t[k] : k === "stroke" ? () => strokes++ : () => undefined), set: () => true });
    const scenes = [{ id: "s", box: { x: 0, y: 0, width: 10000, height: 10000 }, list: w.wallsOf(FILE).list }];
    const look = { scene: null, picked: null, end: null, cursor: null, preview: [], ghost: null };
    const ms = drawWalls(ctx, scenes, look, { scrollX: 0, scrollY: 0, zoom: 1, width: 1000, height: 800 }, 1);
    assert.ok(ms >= 0);
    const inView = strokes;
    assert.ok(inView > 0);
    strokes = 0;
    drawWalls(ctx, scenes, look, { scrollX: -5000, scrollY: -5000, zoom: 1, width: 1000, height: 800 }, 1);
    assert.equal(strokes, 0, "walls out of view are not drawn");
  });
});

describe("Several picked (Selecionar's box, Shift and a click)", () => {
  const box = (x0, y0, x1, y1) => [x0, y0, x1, y1];
  test("a box picks every segment it touches: an end inside, or the line across it", () => {
    assert.equal(w.lineTouches([0, 0, 10, 0], box(5, -5, 20, 5)), true, "an end inside");
    assert.equal(w.lineTouches([-50, 0, 50, 0], box(-5, -5, 5, 5)), true, "across, both ends outside");
    assert.equal(w.lineTouches([-50, -50, 50, 50], box(-5, -5, 5, 5)), true, "a diagonal through it");
    assert.equal(w.lineTouches([-3, 0, 3, -20], box(0, 0, 10, 10)), false, "its own box over the box's corner, the line beside it");
    assert.equal(w.lineTouches([0, 20, 10, 20], box(0, 0, 10, 10)), false, "below it");
    assert.equal(w.lineTouches([0, 10, 10, 10], box(10, 10, 0, 0)), true, "on its side, the box drawn from any corner");
    const list = w.wallsOf(FILE).list;
    assert.deepEqual(w.wallsIn(list, box(50, -5, 250, 5)).map((x) => x.id), ["a", "b", "d"]);
    assert.deepEqual(w.wallsIn(list, box(0, 10, 500, 20)), []);
  });

  test("one kind for all the walls of a set, the doors keeping theirs; deleted together", () => {
    const ws = w.wallsOf(FILE);
    const ids = new Set(["a", "b", "d"]);
    assert.equal(w.kindOf(ws.list.filter((x) => ids.has(x.id))), "mixed");
    const next = w.blocksMany(ws, ids, "move");
    assert.deepEqual(next.list.filter((x) => ids.has(x.id)).map((x) => [x.id, x.blocks, x.door !== null]), [["a", "move", false], ["b", "move", false], ["d", "sight+light", true]]);
    assert.equal(w.kindOf(next.list.filter((x) => ids.has(x.id))), "move", "the door does not count");
    assert.equal(w.kindOf(ws.list.filter((x) => x.door)), null, "doors only: no kind to set");
    assert.deepEqual(w.removeMany(ws, ids).list.map((x) => x.id), ["l", "s"]);
    assert.deepEqual(next.foreign, ws.foreign, "what this build cannot read is kept");
  });
});
