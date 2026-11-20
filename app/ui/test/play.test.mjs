// The play view and "Bring everyone here" (ADR 0121 item 13, steps T7a and
// T7b), the parts with no DOM: the scenes and tokens the play view reads from
// the board's elements, the camera, and the rectangle a bring tells — never an
// id, only finite numbers in range, so what a hostile window sends is dropped.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/play.ts", "src/board/playStrings.ts", "src/board/token.ts", "src/board/model.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/play",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const p = await import("./.bundles/play/play.mjs");
const { playStrings } = await import("./.bundles/play/playStrings.mjs");

const STR = { textCard: "Texto", linkCard: "Link", untitledGroup: "Sem nome" };
const SCENE = { version: 1, grid: { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5" } };
const frame = (id, label, x, y, w, h, scene = SCENE) => ({ id, type: "frame", name: label, x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, type: "group", label, x, y, width: w, height: h, verso: { scene } } } });
const card = (id, node, x, y, w, h) => ({ id, type: "embeddable", x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, x, y, width: w, height: h, ...node } } });

describe("The scenes the play view reads", () => {
  const els = [
    frame("a", "Cripta", 0, 0, 1000, 800),
    frame("b", "Torre", 2000, 0, 500, 500),
    card("m", { type: "file", file: "Mapas/cripta.png" }, 0, 0, 1000, 800),
    card("small", { type: "file", file: "Mapas/leve.png" }, 10, 10, 50, 50),
    card("g", { type: "file", file: "Goblin.md", verso: { token: { size: 1 } } }, 100, 100, 50, 50),
    card("out", { type: "file", file: "Orc.md", verso: { token: { size: 1 } } }, 2100, 100, 50, 50),
    { id: "x", type: "rectangle", x: 0, y: 0, width: 5, height: 5, isDeleted: false },
  ];
  test("a group with a scene, its largest picture the map, tokens by their centre", () => {
    const scenes = p.playScenes(els, "en", STR);
    assert.deepEqual(scenes.map((s) => [s.id, s.name, s.map?.file ?? null]), [["a", "Cripta", "Mapas/cripta.png"], ["b", "Torre", null]]);
    assert.equal(scenes[0].grid.size, 50);
    assert.deepEqual(p.tokensIn(els, scenes[0]).map((t) => t.el.id), ["g"]);
    assert.deepEqual(p.tokensIn(els, scenes[1]).map((t) => t.el.id), ["out"]);
  });
  test("the scene that names its map takes that card; a deleted frame is no scene", () => {
    const named = frame("n", "Nomeada", 0, 0, 1000, 800, { ...SCENE, map: "small" });
    const scenes = p.playScenes([named, ...els.slice(2), { ...frame("d", "Gone", 0, 0, 5, 5), isDeleted: true }], "en", STR);
    assert.equal(scenes.length, 1);
    assert.equal(scenes[0].map.file, "Mapas/leve.png");
  });
  test("the scene a view is looking at", () => {
    const scenes = p.playScenes(els, "en", STR);
    assert.equal(p.sceneNear(scenes, { x: 400, y: 300, width: 100, height: 100 }).id, "a");
    assert.equal(p.sceneNear(scenes, { x: 2200, y: 100, width: 100, height: 100 }).id, "b");
    assert.equal(p.sceneNear(scenes, { x: 1900, y: 100, width: 400, height: 400 }).id, "b");
    assert.equal(p.sceneNear([], null), null);
    assert.equal(p.sceneNear(scenes, null).id, "a");
  });
});

describe("The camera", () => {
  const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
  test("fit shows the rectangle whole and centred", () => {
    const c = p.fitRect({ x: 100, y: 50, width: 400, height: 200 }, 800, 600, 0);
    near(c.zoom, 2);
    const r = p.rectOf(c, 800, 600);
    near(r.x + r.width / 2, 300);
    near(r.y + r.height / 2, 150);
    assert.ok(r.width >= 400 - 1e-9 && r.height >= 200 - 1e-9);
  });
  test("zoom keeps the board point under the pointer; the range holds", () => {
    const c = { scrollX: 30, scrollY: -20, zoom: 1.5 };
    const z = p.zoomAt(c, 2, 200, 100);
    near(200 / z.zoom - z.scrollX, 200 / c.zoom - c.scrollX);
    near(100 / z.zoom - z.scrollY, 100 / c.zoom - c.scrollY);
    assert.equal(p.zoomAt({ ...c, zoom: p.ZOOM_MAX }, 3, 0, 0).zoom, p.ZOOM_MAX);
    assert.equal(p.zoomAt({ ...c, zoom: p.ZOOM_MIN }, 0.1, 0, 0).zoom, p.ZOOM_MIN);
  });
  // The gate of 2026-11-19: Jogar stopped at 1600 % where the board went on to 3000 %.
  test("Jogar zooms as far as the board, 1800 % and beyond", () => {
    assert.equal(p.ZOOM_MAX, 30);
    assert.equal(p.zoomAt({ scrollX: 0, scrollY: 0, zoom: 16 }, 18 / 16, 0, 0).zoom, 18);
  });
  test("a drag moves the board with the pointer", () => {
    const c = p.panBy({ scrollX: 0, scrollY: 0, zoom: 2 }, 40, -20);
    assert.deepEqual([c.scrollX, c.scrollY], [20, -10]);
  });
  test("keys move and zoom; others are none of its", () => {
    const c = { scrollX: 0, scrollY: 0, zoom: 1 };
    assert.ok(p.keyCam(c, "ArrowRight", false, 800, 600).scrollX < 0);
    assert.ok(p.keyCam(c, "ArrowLeft", true, 800, 600).scrollX > p.keyCam(c, "ArrowLeft", false, 800, 600).scrollX);
    assert.ok(p.keyCam(c, "+", false, 800, 600).zoom > 1);
    assert.ok(p.keyCam(c, "-", false, 800, 600).zoom < 1);
    assert.equal(p.keyCam(c, "a", false, 800, 600), null);
  });
  test("between runs from one camera to the other, eased, and stops at both ends", () => {
    const a = { scrollX: 0, scrollY: 0, zoom: 1 };
    const b = { scrollX: -100, scrollY: 40, zoom: 4 };
    assert.deepEqual(p.between(a, b, 0), a);
    assert.deepEqual(p.between(a, b, 1), b);
    assert.deepEqual(p.between(a, b, 5), b);
    near(p.between(a, b, 0.5).zoom, 2);
  });
});

describe("Bring everyone here", () => {
  test("a bring is a rectangle and a number, nothing else", () => {
    assert.deepEqual(p.bringOf({ rect: [1, 2, 30, 40], n: 7, id: "zq" }), { rect: [1, 2, 30, 40], n: 7 });
    for (const bad of [null, "x", {}, { rect: [1, 2, 3], n: 1 }, { rect: [1, 2, 0, 3], n: 1 }, { rect: [1, 2, -1, 3], n: 1 }, { rect: [1e300, 2, 3, 3], n: 1 }, { rect: ["a", 2, 3, 3], n: 1 }, { rect: [1, 2, 3, 3] }, { rect: [1, 2, 3, 3], n: -1 }, { rect: [1, 2, 3, 3], n: 1.5 }, { rect: [1, 2, 3, NaN], n: 1 }]) {
      assert.equal(p.bringOf(bad), null, JSON.stringify(bad));
    }
  });
  test("the place is the view, or what is selected — never a hidden element", () => {
    const view = { x: 0, y: 0, width: 800, height: 600 };
    assert.deepEqual(p.bringTarget(view, null, false), view);
    assert.deepEqual(p.bringTarget(view, { x: 500, y: 500, width: 50, height: 50 }, true), view);
    const t = p.bringTarget(view, { x: 500, y: 500, width: 100, height: 40 }, false);
    assert.ok(t.x < 500 && t.y < 500 && t.x + t.width > 600 && t.y + t.height > 540);
  });
  test("a drag in progress is a busy view", () => {
    assert.equal(p.busy(null), false);
    assert.equal(p.busy({}), false);
    assert.equal(p.busy({ selectedElementsAreBeingDragged: true }), true);
    assert.equal(p.busy({ newElement: {} }), true);
    assert.equal(p.busy({ isResizing: true }), true);
  });
  test("the camera a viewer takes shows the rectangle", () => {
    const r = { x: 100, y: 100, width: 400, height: 300 };
    const c = p.cameraAt(r, 800, 600);
    const seen = p.rectOf(c, 800, 600);
    assert.ok(seen.x <= 100 + 1e-9 && seen.y <= 100 + 1e-9 && seen.x + seen.width >= 500 - 1e-9 && seen.y + seen.height >= 400 - 1e-9);
  });
});

describe("The words", () => {
  test("every word is in both languages, and the function ones answer alike", () => {
    const pt = playStrings("pt-BR");
    const en = playStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      assert.equal(typeof pt[k], typeof en[k], k);
      if (typeof en[k] === "string") assert.notEqual(en[k], "", k);
    }
    assert.equal(en.moved.includes("game master"), true);
    assert.equal(pt.moved.includes("mestre"), true);
    // Said politely, with no place named.
    assert.equal(/\d/.test(en.moved), false);
  });
});

describe("Which scene each token stands in (the UX review of 2026-11-19, I5)", () => {
  const tok = (id, x, y) => card(id, { type: "file", file: "Heroina.md", verso: { token: { size: 1, name: "Heroina" } } }, x, y, 70, 70);
  const els = (x, y) => [frame("cripta", "Cripta", 0, 0, 700, 700), frame("torre", "Torre", 1000, 0, 700, 700), tok("t1", x, y)];
  test("a step inside a scene changes nothing; a teleport to another does", () => {
    const a = p.tokenHomes(els(140, 70));
    assert.equal(a, "t1:cripta;");
    assert.equal(p.tokenHomes(els(210, 70)), a);
    assert.equal(p.tokenHomes(els(1210, 210)), "t1:torre;");
  });
  test("off every scene, and in the smallest of two", () => {
    assert.equal(p.tokenHomes(els(800, 70)), "t1:;");
    const inner = [frame("big", "Big", 0, 0, 2000, 2000), frame("room", "Room", 100, 100, 300, 300), tok("t1", 150, 150)];
    assert.equal(p.tokenHomes(inner), "t1:room;");
    assert.equal(p.tokenHomes([tok("t1", 0, 0)]), "");
  });
});

describe("the scene chip's names (QA of 2026-11-20, M5c)", () => {
  const box = (x, y) => ({ x, y, width: 100, height: 100 });
  test("a shared name is numbered in the board's reading order; a lone name is left as it is", () => {
    const got = p.distinctNames([
      { id: "c", name: "Cripta", box: box(0, 900) },
      { id: "t", name: "Torre", box: box(500, 0) },
      { id: "a", name: "Cripta", box: box(800, 0) },
      { id: "b", name: "cripta ", box: box(0, 0) },
    ]);
    assert.deepEqual(got, [
      { id: "c", name: "Cripta (3)" },
      { id: "t", name: "Torre" },
      { id: "a", name: "Cripta (2)" },
      { id: "b", name: "cripta (1)" },
    ]);
  });
  test("only the scenes given count: a player's served list never numbers a hidden one", () => {
    assert.deepEqual(p.distinctNames([{ id: "a", name: "Cripta", box: box(0, 500) }]), [{ id: "a", name: "Cripta" }]);
  });
});
