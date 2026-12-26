// A Watabou map imported into a board that is open (ADR 0120, "Into a board
// that is open"): intoBoard.ts lays the board an import would have made into
// the board in front, by a pasted scene's rules — every id its own (ending
// in a tag no id of the board ends in) and every reference changed with it,
// the drawing's groups renamed alike, placed to the right of the content
// with a gap and never over it, each scene covered whole by a fog item of
// its own, the scene's walls, grid and map kept, the import's top-level
// record left out. Two imports into one board coexist.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/intoBoard.ts", "src/board/model.ts", "src/board/scene.ts", "src/board/fog.ts", "src/watabou/draw.ts", "src/watabou/dungeon.ts", "src/watabou/dwelling.ts", "src/watabou/drawHouse.ts", "src/watabou/notes.ts", "src/watabou/words.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/intoBoard",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const ib = await import("./.bundles/intoBoard/board/intoBoard.mjs");
const model = await import("./.bundles/intoBoard/board/model.mjs");
const scene = await import("./.bundles/intoBoard/board/scene.mjs");
const fog = await import("./.bundles/intoBoard/board/fog.mjs");
const draw = await import("./.bundles/intoBoard/watabou/draw.mjs");
const dungeon = await import("./.bundles/intoBoard/watabou/dungeon.mjs");
const dw = await import("./.bundles/intoBoard/watabou/dwelling.mjs");
const dh = await import("./.bundles/intoBoard/watabou/drawHouse.mjs");
const notes = await import("./.bundles/intoBoard/watabou/notes.mjs");
const { wordsByLang } = await import("./.bundles/intoBoard/watabou/words.mjs");

const sample = (n) => readFileSync(new URL(`./watabou/${n}`, import.meta.url), "utf8");
const DUNGEON = dungeon.readDungeon(JSON.parse(sample("swamp_citadel_of_uadjed.json")));
const HOUSE = dw.readDwelling(JSON.parse(sample("castle_by_the_sea.json")));
const dungeonDoc = () => draw.dungeonBoard(DUNGEON, "Maps/Swamp/Swamp.md", null, "en");
const houseDoc = () => dh.houseBoard(HOUSE, "Castle By The Sea", wordsByLang.en.house, "Maps/Castle/Castle.md", new Map(), () => null, () => null, "en");
const cityDoc = () => notes.settlementBoard("Maps/Town/town.png", { name: "town.png", width: 1000, height: 500 }, "Maps/Town/Town.md", { lang: "en", title: "Town" });

/** A random that gives the digits of `tag` (six of base 36), then 0.5. */
const seq = (...tags) => {
  const digits = tags.flatMap((t) => [...t].map((c) => (parseInt(c, 36) + 0.5) / 36));
  let i = 0;
  return () => (i < digits.length ? digits[i++] : 0.5);
};

const drawnOf = (doc) => doc.verso?.drawing ?? [];
const idsOf = (doc) => [...(doc.nodes ?? []), ...(doc.edges ?? []), ...drawnOf(doc)].map((e) => e.id);
const groupsOf = (doc) => new Set([...drawnOf(doc).flatMap((e) => e.groupIds ?? []), ...(doc.nodes ?? []).flatMap((n) => n.verso?.groups ?? [])]);
const elementsOf = (doc) => model.toElements(doc);
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A board already holding a picture card and a drawn line. */
const BOARD = [
  { id: "card-1", type: "embeddable", x: -200, y: 100, width: 400, height: 300 },
  { id: "line-1", type: "line", x: 300, y: 50, width: 100, height: 100, points: [[0, 0], [100, -60], [260, 40]] },
  { id: "gone", type: "rectangle", x: 9000, y: 9000, width: 10, height: 10, isDeleted: true },
];

describe("A map laid into a board that is open", () => {
  test("into an empty board: where the import put it, every id with the tag, groups renamed, the top-level record left out", () => {
    const made = dungeonDoc();
    const laid = ib.intoBoard(made, [], seq("k3x9qa"), "en");
    const ids = idsOf(laid.doc);
    for (const id of ids) assert.match(id, /-k3x9qa(-fog)?$/, id);
    assert.equal(new Set(ids).size, ids.length, "no id twice");
    for (const g of groupsOf(laid.doc)) assert.match(g, /-k3x9qa$/, g);
    // Nothing moved: the frame is where the import put it.
    const frame = laid.doc.nodes.find((n) => n.type === "group");
    const was = made.nodes.find((n) => n.type === "group");
    assert.deepEqual([frame.x, frame.y, frame.width, frame.height], [was.x, was.y, was.width, was.height]);
    // The board's own `verso` is never overwritten: only the drawing comes.
    assert.deepEqual(Object.keys(laid.doc.verso), ["drawing"]);
    assert.equal(laid.doc.verso.walls, undefined);
    assert.deepEqual(laid.scenes, [{ id: frame.id, name: "Swamp Citadel of Uadjed" }]);
  });

  test("each scene covered whole by a fog item of its own, its walls and grid kept", () => {
    const made = dungeonDoc();
    const laid = ib.intoBoard(made, BOARD, seq("aaaaaa"), "en");
    const frame = laid.doc.nodes.find((n) => n.type === "group");
    const s = scene.sceneOf(frame, "en");
    const before = scene.sceneOf(made.nodes.find((n) => n.type === "group"), "en");
    assert.equal(s.rest[fog.FOGGED], true);
    // The walls are relative to the scene's corner: they travel as they are.
    assert.deepEqual(s.rest.walls, before.rest.walls);
    assert.ok(s.rest.walls.segments.length > 20);
    assert.deepEqual(s.grid, before.grid);
    const items = drawnOf(laid.doc).filter((e) => fog.isFogItem(e)).map((e) => fog.itemOf(e));
    assert.deepEqual(items.map((i) => [i.of, i.n, i.op]), [[frame.id, 1, ["all", "cover"]]]);
    const item = drawnOf(laid.doc).find((e) => fog.isFogItem(e));
    assert.deepEqual([item.x, item.y, item.width, item.height, item.locked, item.opacity], [frame.x, frame.y, frame.width, frame.height, true, 0]);
  });

  test("beside the board's content: to its right with a gap, top edges level, over nothing", () => {
    const laid = ib.intoBoard(dungeonDoc(), BOARD, seq("bbbbbb"), "en");
    const here = ib.boundsOf(BOARD);
    // The line's points reach past its box; the deleted element counts for nothing.
    assert.deepEqual(here, { x: -200, y: -10, width: 760, height: 410 });
    // Moved by whole pixels: the gap at least GAP, the tops within half a pixel.
    assert.ok(laid.box.x >= here.x + here.width + ib.GAP && laid.box.x < here.x + here.width + ib.GAP + 1);
    assert.ok(Math.abs(laid.box.y - here.y) <= 0.5);
    for (const e of [...laid.doc.nodes, ...drawnOf(laid.doc)]) {
      const b = ib.boxOfLying(e);
      if (b) assert.ok(!meets(b, here), `${e.id} over the board's content`);
    }
  });

  test("two imports into one board: no id and no group shared, each scene naming its own map, the second right of the first", () => {
    let board = [...BOARD];
    const first = ib.intoBoard(cityDoc(), board, seq("aaaaaa"), "en");
    board = [...board, ...elementsOf(first.doc)];
    const second = ib.intoBoard(cityDoc(), board, seq("aaaaaa", "cccccc"), "en");
    // The same tag drawn again is drawn once more.
    for (const id of idsOf(second.doc)) assert.match(id, /-cccccc(-fog)?$/);
    const a = new Set(board.map((e) => e.id));
    for (const id of idsOf(second.doc)) assert.ok(!a.has(id), id);
    for (const g of groupsOf(second.doc)) assert.ok(!groupsOf(first.doc).has(g), g);
    for (const laid of [first, second]) {
      const frame = laid.doc.nodes.find((n) => n.type === "group");
      const s = scene.sceneOf(frame, "en");
      const card = laid.doc.nodes.find((n) => n.verso?.map === true);
      assert.equal(s.map, card.id);
    }
    assert.ok(second.box.x >= first.box.x + first.box.width + ib.GAP);
    // The two covers name each its own scene.
    const ofs = [first, second].flatMap((l) => drawnOf(l.doc).filter((e) => fog.isFogItem(e)).map((e) => fog.itemOf(e).of));
    assert.deepEqual(ofs, [first.scenes[0].id, second.scenes[0].id]);
  });

  test("a house: every floor a scene covered, every drawn element still in its own floor's frame", () => {
    const made = houseDoc();
    const laid = ib.intoBoard(made, BOARD, seq("dddddd"), "en");
    assert.equal(laid.scenes.length, HOUSE.floors.length);
    const frames = new Set(laid.scenes.map((s) => s.id));
    const covers = drawnOf(laid.doc).filter((e) => fog.isFogItem(e));
    assert.deepEqual(new Set(covers.map((e) => fog.itemOf(e).of)), frames);
    for (const e of drawnOf(laid.doc)) if (e.frameId) assert.ok(frames.has(e.frameId), `${e.id} in ${e.frameId}`);
    // The board's elements, read as the board reads them: every frame
    // reference resolves.
    const els = elementsOf(laid.doc);
    const byId = new Set(els.map((e) => e.id));
    for (const e of els) if (e.frameId) assert.ok(byId.has(e.frameId), e.id);
    // Moved as one: each element by the same step as the frames.
    const dx = laid.doc.nodes[0].x - made.nodes[0].x;
    const dy = laid.doc.nodes[0].y - made.nodes[0].y;
    made.verso.drawing.forEach((e, i) => {
      assert.ok(Math.abs(laid.doc.verso.drawing[i].x - e.x - dx) < 1e-9 && Math.abs(laid.doc.verso.drawing[i].y - e.y - dy) < 1e-9, e.id);
    });
  });

  test("a tag no id of the board ends in", () => {
    const taken = new Set(["wb-scene-aaaaaa", "x"]);
    assert.equal(ib.freeTag(taken, seq("aaaaaa", "bbbbbb")), "bbbbbb");
    assert.equal(ib.freeTag(new Set(), seq("zz00zz")), "zz00zz");
  });

  test("the same input gives the same board (a fixed random)", () => {
    assert.deepEqual(ib.intoBoard(dungeonDoc(), BOARD, seq("eeeeee"), "en"), ib.intoBoard(dungeonDoc(), BOARD, seq("eeeeee"), "en"));
  });
});

describe("what arrives is selected only in Desenho (ADR 0124 F14; Fable 2026-11-21 board-ui M4)", () => {
  test("the import laid into an open board selects its scenes by the rail's mode, as an add does", () => {
    const src = readFileSync(new URL("../src/board/importPlace.ts", import.meta.url), "utf8");
    assert.match(src, /selectedElementIds: newSelection\(.*, !drawing\) \} as never/, "tokenSelection.ts newSelection with the mode");
    assert.doesNotMatch(src, /Object\.fromEntries\(laid\.scenes/, "never the scenes whatever the mode");
    assert.match(src, /return m === undefined \|\| m === "draw";/, "Desenho, or no rail");
    const layer = readFileSync(new URL("../src/board/sceneLayer.tsx", import.meta.url), "utf8");
    assert.equal((layer.match(/importVerb\([^;]*, container\)/g) ?? []).length, 2, "both callers give the board's root");
  });
});
