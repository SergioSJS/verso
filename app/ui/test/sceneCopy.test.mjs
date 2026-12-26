// A scene copied whole, with no DOM (ADR 0121, the copy and paste of a
// scene, 2026-11-19): sceneCopy.ts — the pass Excalidraw's `onDuplicate`
// runs on a paste, a duplicate (⌘D) and an Alt-drag. The copy's grid names
// its own map card; its teleport points are fresh, pairs copied whole stay
// linked and the others are unlinked and counted; its fog comes along
// pointed at it (carried by the clipboard, or the original's on this
// board), or, when it cannot, the copy is covered whole; a fog item alone
// is refused and the original's fog never changes; a duplicate lands
// beside the original, a paste at the pointer; a map card pasted into another scene is offered as
// its map; and the clipboard carries the scenes' fog (`carryFog`).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/sceneCopy.ts", "src/board/sceneCopyStrings.ts", "src/board/fog.ts", "src/board/scene.ts", "src/board/teleports.ts", "src/board/freshIds.ts", "src/watabou/draw.ts", "src/uvtt/board.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sceneCopy",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sc = await import("./.bundles/sceneCopy/board/sceneCopy.mjs");
const words = await import("./.bundles/sceneCopy/board/sceneCopyStrings.mjs");
const tp = await import("./.bundles/sceneCopy/board/teleports.mjs");
const fi = await import("./.bundles/sceneCopy/board/freshIds.mjs");
const uv = await import("./.bundles/sceneCopy/uvtt/board.mjs");

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };

const frame = (id, x, scene, label = "Cripta", nodeId = id, extra = {}) => ({
  id,
  type: "frame",
  x,
  y: 0,
  width: 500,
  height: 500,
  name: label,
  version: 3,
  versionNonce: 11,
  customData: { canvas: { id: nodeId, type: "group", x, y: 0, width: 500, height: 500, label, verso: { scene } }, ...extra },
});
const card = (id, x, frameId, file, verso, nodeId = id) => ({
  id,
  type: "embeddable",
  x,
  y: 0,
  width: 500,
  height: 500,
  frameId,
  customData: { canvas: { id: nodeId, type: "file", file, x, y: 0, width: 500, height: 500, ...(verso ? { verso } : {}) } },
});
const fog = (id, of, n, op) => ({ id, type: "rectangle", x: 0, y: 0, width: 8, height: 8, locked: true, customData: { verso: { fog: { of, n, op } } } });

/** The Cripta at (0, 0): its map, a pair inside (tp-e ↔ tp-f), a stair to
 *  the Torre (tp-a → tp-b), painted; the Torre at (1000, 0) with tp-b. */
function board() {
  const cripta = {
    version: 1,
    grid: GRID,
    map: "wb-map",
    anchor: { size: [500, 500], box: [0, 0, 500, 500], hash: "ab".repeat(32) },
    walls: { version: 1, list: [{ id: "w1", line: [0, 250, 500, 250] }] },
    teleports: [
      { id: "tp-a", at: [25, 25], to: "tp-b" },
      { id: "tp-e", at: [75, 75], to: "tp-f", shown: true },
      { id: "tp-f", at: [425, 425], to: "tp-e", shown: true },
    ],
    fogged: true,
  };
  const torre = { version: 1, grid: GRID, teleports: [{ id: "tp-b", at: [25, 25], to: "tp-a" }] };
  return [
    frame("wb-scene", 0, cripta),
    card("wb-map", 0, "wb-scene", "Cripta.png", { map: true, locked: true }),
    frame("torre", 1000, torre, "Torre"),
    fog("f1", "wb-scene", 1, ["all", "cover"]),
    fog("f2", "wb-scene", 2, ["rect", "reveal", 0, 0, 250, 250]),
    fog("f3", "torre", 1, ["all", "cover"]),
  ];
}

/** Excalidraw's duplication of `ids` (the frame and its children): new ids,
 *  every customData verbatim, moved by (dx, dy). */
function duplicate(prev, ids, dx, dy, originals = prev, rename = (id) => `${id}-copy`) {
  const dupToOrig = new Map();
  const dups = originals
    .filter((e) => ids.includes(e.id))
    .map((e) => {
      const id = rename(e.id);
      dupToOrig.set(id, e.id);
      return { ...structuredClone(e), id, x: e.x + dx, y: e.y + dy, frameId: e.frameId ? rename(e.frameId) : e.frameId, version: 1, versionNonce: 99 };
    });
  return { next: [...prev, ...dups], prev, dupToOrig, originals: new Map(originals.map((e) => [e.id, e])) };
}

let n = 0;
const newId = () => `new-${++n}`;
const seq = () => {
  let i = 0;
  return () => [0.1, 0.2, 0.3, 0.4, 0.5, 0.6][i++ % 6];
};
const byId = (els, id) => els.find((e) => e.id === id);
const sceneIn = (el) => el.customData.canvas.verso.scene;

describe("a scene duplicated on its board (⌘D)", () => {
  const prev = board();
  const d = duplicate(prev, ["wb-scene", "wb-map"], 10, 10);
  const r = sc.fixDuplicates({ ...d, newId, random: seq() });

  test("its grid names its own map card, the anchor kept", () => {
    const s = sceneIn(byId(r.elements, "wb-scene-copy"));
    assert.equal(s.map, "wb-map-copy");
    assert.deepEqual(s.anchor.box, [0, 0, 500, 500]);
    assert.deepEqual(s.walls, sceneIn(byId(prev, "wb-scene")).walls);
  });

  // The play test of 2026-12-22: two scenes named "Catacumba" could not be
  // told apart in the scene's menu.
  test("the copy has a name of its own, and is said duplicated by it", () => {
    const c = byId(r.elements, "wb-scene-copy");
    assert.equal(c.name, "Cripta 2");
    assert.equal(c.customData.canvas.label, "Cripta 2");
    assert.deepEqual([r.said.scenes, r.said.duplicated, r.said.hidden], [["Cripta 2"], true, undefined]);
    assert.equal(sc.freeName("Cripta", new Set(["Cripta", "Cripta 2"])), "Cripta 3");
    assert.equal(sc.freeName("Cripta 2", new Set(["Cripta", "Cripta 2"])), "Cripta 3");
    assert.equal(sc.freeName("Torre", new Set(["Cripta"])), "Torre");
    assert.equal(sc.freeName("", new Set([""])), "");
    const pt = words.sceneCopyStrings("pt-BR");
    assert.equal(pt.duplicated(["Cripta 2"], ["walls"], false), "Cena duplicada: “Cripta 2”, com paredes.");
    assert.equal(pt.duplicated(["Cripta 2"], [], true), "Cena duplicada: “Cripta 2”. Está escondida dos jogadores.");
  });

  test("from the scene's menu at a table it is made hidden, the original as it was", () => {
    const h = sc.fixDuplicates({ ...duplicate(prev, ["wb-scene", "wb-map"], 10, 10), newId, random: seq(), hide: true });
    assert.equal(byId(h.elements, "wb-scene-copy").customData.canvas.verso.secret, true);
    assert.equal(byId(h.elements, "wb-scene").customData.canvas.verso.secret, undefined);
    assert.equal(h.said.hidden, true);
  });

  // The play test of 2026-12-22: "Bia" read "Bia 1" on every screen, and her
  // second token kept hit points apart from her sheet's.
  test("a player's character stays where it stands; a creature is copied with the scene", () => {
    const token = (id, file, frameId, name) => card(id, 10, frameId, file, { token: { size: 1, ...(name ? { name } : {}) } });
    const all = [...prev, token("t-bia", "Personagens/Bia.md", "wb-scene", "Bia"), token("t-gob", "Criaturas/Goblin.md", "wb-scene")];
    const ids = ["wb-scene", "wb-map", "t-bia", "t-gob"];
    const character = (note) => note.startsWith("Personagens/");
    const c = sc.fixDuplicates({ ...duplicate(all, ids, 10, 10), newId, random: seq(), character });
    assert.equal(byId(c.elements, "t-bia-copy"), undefined);
    assert.ok(byId(c.elements, "t-gob-copy"));
    assert.ok(byId(c.elements, "t-bia"));
    assert.deepEqual(c.said.stayed, ["Bia"]);
    // Cut, or another board's: it is not on this one, and comes.
    const cut = all.map((e) => (ids.includes(e.id) ? { ...e, isDeleted: true } : e));
    const p = sc.fixDuplicates({ ...duplicate(cut, ids, 900, 0, all), newId, random: seq(), character });
    assert.ok(byId(p.elements, "t-bia-copy"));
    assert.deepEqual(p.said.stayed, []);
    // A window that cannot tell copies it all, as before.
    assert.ok(byId(sc.fixDuplicates({ ...duplicate(all, ids, 10, 10), newId, random: seq() }).elements, "t-bia-copy"));
    assert.equal(words.sceneCopyStrings("pt-BR").stayed(["Ana", "Bia"]), "Ana e Bia ficaram na cena de antes: o personagem de um jogador está no board uma vez só.");
    assert.equal(words.sceneCopyStrings("en").stayed(["Bia"]), "Bia stayed in the scene before: a player's character stands on the board once.");
  });

  test("what is said to have come with it is what came (2026-12-22: walls and teleports of a scene with none)", () => {
    assert.deepEqual(r.said.brought, ["fog", "teleports"]);
    const bare = [frame("nua", 0, { version: 1, grid: GRID, walls: { version: 1, segments: [] }, teleports: [] })];
    const b = sc.fixDuplicates({ ...duplicate(bare, ["nua"], 10, 10), newId, random: seq() });
    assert.deepEqual(b.said.brought, []);
    const walled = [frame("murada", 0, { version: 1, grid: GRID, walls: { version: 1, segments: [{ id: "w1", line: [0, 0, 10, 0] }] } })];
    assert.deepEqual(sc.fixDuplicates({ ...duplicate(walled, ["murada"], 10, 10), newId, random: seq() }).said.brought, ["walls"]);
    const pt = words.sceneCopyStrings("pt-BR");
    assert.equal(pt.copied(["Cripta"], []), "Cena colada: “Cripta”.");
    assert.equal(pt.copied(["Cripta"], ["teleports", "fog"]), "Cena colada: “Cripta”, com névoa e teleportes.");
    assert.equal(words.sceneCopyStrings("en").copied(["Crypt", ""], ["fog", "walls", "teleports"]), "Scenes pasted: “Crypt”, “Untitled”, with fog, walls and teleports.");
  });

  test("every copied node names itself", () => {
    assert.equal(byId(r.elements, "wb-scene-copy").customData.canvas.id, "wb-scene-copy");
    assert.equal(byId(r.elements, "wb-map-copy").customData.canvas.id, "wb-map-copy");
  });

  test("fresh teleport ids; the pair inside relinked, the stair unlinked and counted", () => {
    const pts = sceneIn(byId(r.elements, "wb-scene-copy")).teleports;
    const ids = pts.map((p) => p.id);
    for (const id of ids) assert.match(id, /^tp-[0-9a-f]{8}$/);
    for (const old of ["tp-a", "tp-b", "tp-e", "tp-f"]) assert.ok(!ids.includes(old), old);
    const [a, e, f] = pts;
    assert.equal(a.to, undefined);
    assert.equal(e.to, f.id);
    assert.equal(f.to, e.id);
    assert.equal(e.shown, true);
    assert.equal(r.said.unlinked, 1);
  });

  test("the original's links still land: no id is held twice", () => {
    const scenes = r.elements
      .filter((e) => e.type === "frame")
      .map((e) => ({ id: e.id, rect: [e.x, e.y, e.x + e.width, e.y + e.height], points: tp.pointsOf(sceneIn(e), e.x, e.y) }));
    const l = tp.landing(scenes, [50, 50, 100, 100]);
    assert.equal(l?.to, "tp-f", "the original's pair inside");
    const stair = tp.landing(scenes, [0, 0, 50, 50]);
    assert.equal(stair?.scene, "torre", "the original's stair");
  });

  test("its fog comes with it, pointed at the copy; the original's untouched", () => {
    const items = r.fresh.map((e) => e.customData.verso.fog);
    assert.deepEqual(items, [
      { of: "wb-scene-copy", n: 1, op: ["all", "cover"] },
      { of: "wb-scene-copy", n: 2, op: ["rect", "reveal", 0, 0, 250, 250] },
    ]);
    for (const id of ["f1", "f2", "f3"]) assert.equal(byId(r.elements, id), byId(prev, id), id);
    assert.equal(sceneIn(byId(r.elements, "wb-scene-copy")).fogged, true);
  });

  test("it lands beside the original, never over it", () => {
    const c = byId(r.elements, "wb-scene-copy");
    const m = byId(r.elements, "wb-map-copy");
    assert.ok(c.x >= 500, `x ${c.x}`);
    for (const f of prev.filter((e) => e.type === "frame")) {
      assert.ok(c.x >= f.x + f.width || c.x + c.width <= f.x, `over ${f.id}`);
    }
    assert.equal(m.x - c.x, 0, "its map moved with it");
    assert.equal(c.y, 0, "on the original's row, not Excalidraw's step off it");
    assert.equal(m.y, 0);
    for (const it of r.fresh) assert.ok(it.x >= c.x, "its fog items' boxes too");
  });

  test("the scenes copied are named", () => {
    assert.deepEqual(r.said.scenes, ["Cripta 2"]);
    assert.deepEqual(r.said.covered, []);
  });
});

describe("a scene pasted on its own board (F7)", () => {
  test("lands at the pointer, where Excalidraw put it, never moved beside its source", () => {
    const prev = board();
    // The clipboard's copy of the board's own scene, centred at a pointer in empty space below it, its box over the source's corner.
    const d = duplicate(prev, ["wb-scene", "wb-map"], 300, 350);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.equal(byId(r.elements, "wb-scene-copy").x, 300);
    assert.equal(byId(r.elements, "wb-scene-copy").y, 350);
    for (const it of r.fresh) assert.ok(it.x >= 300, "its fog where it landed");
  });
});

describe("what stands in a scene goes with it (M2)", () => {
  const tok = (id, x, frameId) => ({ id, type: "embeddable", x, y: 100, width: 50, height: 50, frameId, customData: { canvas: { id, type: "file", file: "Heroina.md", x, y: 100, width: 50, height: 50, verso: { token: { size: 1 } } } } });
  test("a token in a scene's box but in no frame, or in another's, is set in it; one already in it is not", () => {
    const els = [...board(), tok("loose", 100, null), tok("left", 200, "torre"), tok("home", 300, "wb-scene"), tok("out", 2000, null)];
    assert.deepEqual(sc.strays(els, ["wb-scene"]), [
      { id: "loose", frameId: "wb-scene" },
      { id: "left", frameId: "wb-scene" },
    ]);
  });
  test("only for the scenes asked", () => {
    const els = [...board(), tok("loose", 100, null)];
    assert.deepEqual(sc.strays(els, ["torre"]), []);
    assert.deepEqual(sc.strays(els, []), []);
  });
});

describe("an Alt-drag", () => {
  test("lands where the pointer lets go", () => {
    const prev = board();
    const d = duplicate(prev, ["wb-scene", "wb-map"], 0, 0);
    const r = sc.fixDuplicates({ ...d, newId, dragging: true, random: seq() });
    assert.equal(byId(r.elements, "wb-scene-copy").x, 0);
    assert.equal(r.fresh.length, 2);
  });
});

describe("a scene pasted into another board (the maintainer's two Watabou boards)", () => {
  /** Board B: another import, the same fixed ids, revealed whole. */
  const other = () => [
    frame("wb-scene", 0, { version: 1, grid: GRID, map: "wb-map", teleports: [{ id: "tp-a", at: [5, 5] }] }, "Torre de B"),
    card("wb-map", 0, "wb-scene", "B.png", { map: true }),
    fog("g1", "wb-scene", 1, ["all", "reveal"]),
  ];
  /** A's clipboard as the copy writes it (carryFog). */
  const clipboard = () => {
    const a = board();
    const text = JSON.stringify({ type: sc.CLIPBOARD, elements: a.filter((e) => ["wb-scene", "wb-map"].includes(e.id)) });
    return JSON.parse(sc.carryFog(text, a)).elements;
  };

  test("the clipboard carries the scene's fog, its frame marked", () => {
    const els = clipboard();
    assert.deepEqual(els.map((e) => e.id), ["wb-scene", "wb-map", "f1", "f2"]);
    assert.equal(els[0].customData[sc.CARRIED], true);
  });

  test("its map is its own copy, never B's card of the same id", () => {
    const prev = other();
    const d = duplicate(prev, ["wb-scene", "wb-map", "f1", "f2"], 2000, 0, clipboard(), (id) => `p-${id}`);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    const s = sceneIn(byId(r.elements, "p-wb-scene"));
    assert.equal(s.map, "p-wb-map");
    assert.equal(byId(r.elements, "p-wb-scene").customData[sc.CARRIED], undefined, "the clipboard's key is not kept");
    // The fog it carried, pointed at the copy; B's own fog untouched.
    assert.equal(byId(r.elements, "p-f1").customData.verso.fog.of, "p-wb-scene");
    assert.equal(byId(r.elements, "p-f2").customData.verso.fog.of, "p-wb-scene");
    assert.equal(byId(r.elements, "g1"), byId(prev, "g1"));
    assert.equal(r.fresh.length, 0, "none made: they came");
    assert.deepEqual(r.said.covered, []);
    // Its stair's pair stayed in A: unlinked; ids never B's.
    const ids = s.teleports.map((p) => p.id);
    assert.ok(!ids.includes("tp-a"));
    assert.equal(r.said.unlinked, 1);
  });

  test("from a clipboard that did not carry the fog: covered whole, said", () => {
    const prev = other();
    const plain = board().filter((e) => ["wb-scene", "wb-map"].includes(e.id));
    const d = duplicate(prev, ["wb-scene", "wb-map"], 2000, 0, plain, (id) => `p-${id}`);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.deepEqual(
      r.fresh.map((e) => e.customData.verso.fog),
      [{ of: "p-wb-scene", n: 1, op: ["all", "cover"] }],
      "never B's reveal-all, though B's scene has the same id",
    );
    assert.deepEqual(r.said.covered, ["Cripta"]);
    assert.equal(sceneIn(byId(r.elements, "p-wb-scene")).fogged, true);
  });

  test("a paste lands at the pointer, where Excalidraw put it, even over B's scene (F7)", () => {
    const prev = other();
    const d = duplicate(prev, ["wb-scene", "wb-map", "f1", "f2"], 100, 40, clipboard(), (id) => `p-${id}`);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.equal(byId(r.elements, "p-wb-scene").x, 100);
    assert.equal(byId(r.elements, "p-wb-scene").y, 40);
    assert.equal(byId(r.elements, "p-wb-map").x, 100);
  });
  test("a paste laid where its originals were, over B's scene, moves aside all the same", () => {
    const prev = other();
    const d = duplicate(prev, ["wb-scene", "wb-map", "f1", "f2"], 0, 0, clipboard(), (id) => `p-${id}`);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.ok(byId(r.elements, "p-wb-scene").x >= 500);
  });
  test("a paste just a step off on another board is still a paste, never moved aside", () => {
    const prev = other();
    const d = duplicate(prev, ["wb-scene", "wb-map", "f1", "f2"], 10, 10, clipboard(), (id) => `p-${id}`);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.equal(byId(r.elements, "p-wb-scene").x, 10);
  });
});

describe("two scenes copied together", () => {
  test("their stairs stay linked to each other, under fresh ids", () => {
    const prev = board();
    const d = duplicate(prev, ["wb-scene", "wb-map", "torre"], 0, 600);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    const a = sceneIn(byId(r.elements, "wb-scene-copy")).teleports[0];
    const b = sceneIn(byId(r.elements, "torre-copy")).teleports[0];
    assert.equal(a.to, b.id);
    assert.equal(b.to, a.id);
    assert.equal(r.said.unlinked, 0);
    assert.equal(r.fresh.filter((e) => e.customData.verso.fog.of === "torre-copy").length, 1);
  });
});

describe("a fog item alone", () => {
  test("is refused, and the original's fog never changes", () => {
    const prev = board();
    const d = duplicate(prev, ["f2"], 1000, 0);
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.equal(byId(r.elements, "f2-copy"), undefined);
    assert.equal(r.said.refused, 1);
    assert.deepEqual(r.fresh, []);
    for (const id of ["f1", "f2", "f3"]) assert.equal(byId(r.elements, id), byId(prev, id));
  });
});

describe("a map card pasted alone into another scene", () => {
  test("is offered as that scene's map", () => {
    const prev = board();
    const d = duplicate(prev, ["wb-map"], 1000, 0, prev, (id) => `${id}-copy`);
    // Excalidraw puts a paste inside the frame under it.
    d.next = d.next.map((e) => (e.id === "wb-map-copy" ? { ...e, frameId: "torre" } : e));
    const r = sc.fixDuplicates({ ...d, newId, random: seq() });
    assert.deepEqual(r.said.offers, [{ card: "wb-map-copy", scene: "torre", name: "Torre" }]);
    const made = sc.asMapOf(byId(prev, "torre"), byId(r.elements, "wb-map-copy"));
    const s = made.canvas.verso.scene;
    assert.equal(s.map, "wb-map-copy");
    assert.deepEqual(s.anchor, { size: [500, 500], box: [0, 0, 500, 500] });
    assert.deepEqual(s.teleports, sceneIn(byId(prev, "torre")).teleports);
  });
});

describe("nothing of a scene", () => {
  test("a drawn stroke copied: nothing to change", () => {
    const prev = [...board(), { id: "pen", type: "freedraw", x: 0, y: 0, width: 5, height: 5 }];
    const d = duplicate(prev, ["pen"], 10, 10);
    assert.equal(sc.fixDuplicates({ ...d, newId }), null);
  });

  test("carryFog leaves any other text as it is", () => {
    assert.equal(sc.carryFog("hello", board()), "hello");
    const plain = JSON.stringify({ type: sc.CLIPBOARD, elements: [{ id: "pen", type: "freedraw" }] });
    assert.equal(sc.carryFog(plain, board()), plain);
  });
});

describe("an import's ids are its own", () => {
  test("every id ends in the import's tag, every reference with it", () => {
    const u = { squares: [4, 3], cell: 50, segments: [[0, 0, 4, 0]], portals: [], lights: [], image: "", imageKind: "png" };
    const doc = { ...uv.uvttBoard(u, "Gruta", "gruta/gruta.png", null, "pt"), verso: { drawing: [{ id: "uv-1", type: "line", frameId: "uv-scene" }] } };
    const a = fi.freshIds(doc, fi.importTag(seq()));
    const b = fi.freshIds(doc, "zz9zz9");
    const [scene, map] = a.nodes;
    assert.match(scene.id, /^uv-scene-[0-9a-z]{6}$/);
    assert.equal(map.id, scene.id.replace("scene", "map"));
    assert.equal(scene.verso.scene.map, map.id);
    assert.equal(a.verso.drawing[0].frameId, scene.id);
    assert.equal(map.file, "gruta/gruta.png");
    assert.equal(scene.label, "Gruta");
    assert.notEqual(b.nodes[0].id, scene.id, "two imports, two ids");
    assert.deepEqual(scene.verso.scene.walls, doc.nodes[0].verso.scene.walls, "the walls' own ids kept");
  });
});

describe("a scene's areas go with it (ADR 0121 item 3)", () => {
  const area = (id, of, who) => ({ id, type: "rectangle", x: 50, y: 50, width: 100, height: 100, locked: true, opacity: 0, frameId: of, customData: { verso: { by: "acc-ana", area: { of, shape: "circle", at: [100, 100], size: 1, who } } } });

  test("a duplicate on its board: each area of the original made again, pointed at the copy, no author carried", () => {
    const prev = [...board(), area("ar1", "wb-scene", "Ana")];
    const r = sc.fixDuplicates({ ...duplicate(prev, ["wb-scene", "wb-map"], 10, 10), newId, random: seq() });
    const areas = r.fresh.filter((e) => e.customData.verso.area);
    assert.equal(areas.length, 1);
    const a = areas[0];
    assert.equal(a.customData.verso.area.of, "wb-scene-copy");
    assert.deepEqual(a.customData.verso.area.at, [100, 100]);
    assert.equal(a.frameId, "wb-scene-copy");
    assert.equal(a.customData.verso.by, undefined);
    assert.equal(a.customData.verso.area.who, undefined);
    assert.equal(byId(r.elements, "ar1"), byId(prev, "ar1"), "the original's untouched");
  });

  test("pasted with its scene: pointed at the copy; alone: refused", () => {
    const prev = [...board(), area("ar1", "wb-scene", "Ana")];
    const withIt = sc.fixDuplicates({ ...duplicate(prev, ["wb-scene", "wb-map", "ar1"], 10, 10), newId, random: seq() });
    const copied = byId(withIt.elements, "ar1-copy");
    assert.equal(copied.customData.verso.area.of, "wb-scene-copy");
    assert.equal(copied.customData.verso.by, undefined);
    assert.equal(withIt.fresh.filter((e) => e.customData.verso.area).length, 0, "not made twice");
    const alone = sc.fixDuplicates({ ...duplicate(prev, ["ar1"], 10, 10), newId, random: seq() });
    assert.equal(byId(alone.elements, "ar1-copy"), undefined);
    assert.equal(alone.said.refused, 1);
  });

  test("the clipboard carries a copied scene's areas", () => {
    const b = [...board(), area("ar1", "wb-scene", "Ana"), area("ar2", "torre", "Bia")];
    const json = JSON.stringify({ type: sc.CLIPBOARD, elements: [byId(b, "wb-scene")] });
    const ids = JSON.parse(sc.carryFog(json, b)).elements.map((e) => e.id);
    assert.ok(ids.includes("ar1") && !ids.includes("ar2"));
  });
});
