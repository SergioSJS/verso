// Character vision is per scene and OFF BY DEFAULT on every path that
// creates a scene (the maintainer's decision of 2026-11-20): a fresh scene
// has no `vision` key in its `verso.scene`, whichever way it was made —
// "Fazer uma cena" (from a picture, "Sem grade", from a drawn frame), the
// Watabou import, the Universal VTT import — and a copy (paste, ⌘D) keeps
// its source's setting, on or off. The demo vaults' boards carry no scene
// with vision either. Also: the scene's vision switch is never disabled
// for want of a picture (a drawn scene has vision as it has fog).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/scene.ts", "src/board/drawnMap.ts", "src/board/sceneCopy.ts", "src/board/vision.ts", "src/board/visionStrings.ts", "src/board/visionFields.tsx", "src/watabou/draw.ts", "src/watabou/notes.ts", "src/watabou/picture.ts", "src/watabou/scenes.ts", "src/uvtt/read.ts", "src/uvtt/board.ts", "src/watabou/dungeon.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sceneVisionOff",
  outExtension: { ".js": ".mjs" },
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "error",
});
const dir = "./.bundles/sceneVisionOff";
const sc = await import(`${dir}/board/scene.mjs`);
const dm = await import(`${dir}/board/drawnMap.mjs`);
const cp = await import(`${dir}/board/sceneCopy.mjs`);
const vi = await import(`${dir}/board/vision.mjs`);
const vw = await import(`${dir}/board/visionStrings.mjs`);
const vf = await import(`${dir}/board/visionFields.mjs`);
const draw = await import(`${dir}/watabou/draw.mjs`);
const notes = await import(`${dir}/watabou/notes.mjs`);
const pic = await import(`${dir}/watabou/picture.mjs`);
const scenes = await import(`${dir}/watabou/scenes.mjs`);
const rd = await import(`${dir}/uvtt/read.mjs`);
const uv = await import(`${dir}/uvtt/board.mjs`);
const dungeon = await import(`${dir}/watabou/dungeon.mjs`);

const noVision = (scene, why) => {
  assert.ok(scene && typeof scene === "object", `${why}: a scene`);
  assert.equal("vision" in scene, false, `${why}: no vision key`);
  assert.equal(vi.visionOf(sc.sceneOf({ type: "group", verso: { scene } }).rest), null, `${why}: the window reads it as off`);
};
const sceneOfNode = (nodes) => nodes.find((n) => n.verso?.scene).verso.scene;

describe("a fresh scene has no vision", () => {
  test("Fazer uma cena: from a picture, with a grid, with no grid (Sem grade), from a drawn frame", () => {
    // sceneLayer.tsx `makeOf` starts from `{ grid, map: null, anchor: null, rest: {} }`,
    // aligns it on the picture's card and marks it drawn when there is none.
    const src = readFileSync(new URL("../src/board/sceneLayer.tsx", import.meta.url), "utf8");
    assert.match(src, /const first: Scene = \{ grid: plain \? gridless\(host\.lang\) : defaultGrid\(host\.lang\), map: null, anchor: null, rest: \{\} \};/, "makeOf's first scene has an empty rest");
    const box = { x: 0, y: 0, width: 800, height: 600 };
    for (const [name, grid, map, picture] of [
      ["picture + grid", sc.defaultGrid("en"), { id: "m", box }, true],
      ["picture, Sem grade", sc.gridless("pt-BR"), { id: "m", box }, true],
      ["drawn frame", sc.defaultGrid("en"), null, false],
      ["drawn frame, Sem grade", sc.gridless("en"), null, false],
    ]) {
      const first = { grid, map: null, anchor: null, rest: {} };
      const made = dm.withDrawn(sc.aligned(first, box, map, picture ? "ab".repeat(32) : null), picture);
      noVision(sc.withScene({ type: "group" }, made).verso.scene, name);
    }
  });

  test("the Watabou import: a dungeon (with and with no picture), a settlement, the scene helper", () => {
    const d = dungeon.readDungeon({ title: "S", rects: [{ x: 0, y: 0, w: 3, h: 1 }], doors: [{ x: 1, y: 0, dir: { x: 1, y: 0 }, type: 1 }] });
    noVision(sceneOfNode(draw.dungeonBoard(d, null).nodes), "dungeon, drawn");
    const fit = { box: { x: 0, y: 0, width: 900, height: 700 }, cells: [50, 0, 0, 50, 0, 0] };
    noVision(sceneOfNode(draw.dungeonBoard(d, "D/D.md", { path: "D/s.png", fit, hash: "ab".repeat(32) }, "pt-BR").nodes), "dungeon with its picture");
    noVision(scenes.sceneFor("en", fit.box, 50, [0, 0], { id: "m", box: fit.box }, null), "sceneFor");
    noVision(scenes.sceneFor("en", fit.box, 50, null, null, null), "sceneFor, no grid");
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, 4846);
    new DataView(b.buffer).setUint32(20, 3461);
    const png = pic.pngInfo("g.png", b);
    noVision(sceneOfNode(notes.settlementBoard("G/g.png", png, "G/G.md", { lang: "pt-BR", title: "G" }).nodes), "settlement");
  });

  test("the Universal VTT import", () => {
    const pt = (x, y) => ({ x, y });
    const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("not a real picture")]);
    const u = rd.readUvtt(
      JSON.stringify({
        format: 0.3,
        resolution: { map_origin: pt(0, 0), map_size: pt(20, 10), pixels_per_grid: 50 },
        line_of_sight: [[pt(1, 1), pt(3, 1)]],
        portals: [{ position: pt(2, 1), bounds: [pt(2, 0.5), pt(2, 1.5)], rotation: 0, closed: true, freestanding: false }],
        image: PNG.toString("base64"),
      }),
    );
    assert.equal(u.ok, true);
    noVision(sceneOfNode(uv.uvttBoard(u, "Mapa", "M/m.png", "ab".repeat(32), "en").nodes), "dd2vtt");
  });
});

describe("a copy of a scene keeps its source's vision (paste, ⌘D)", () => {
  const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };
  const frame = (id, scene) => ({ id, type: "frame", x: 0, y: 0, width: 500, height: 500, name: id, version: 3, versionNonce: 11, customData: { canvas: { id, type: "group", x: 0, y: 0, width: 500, height: 500, verso: { scene } } } });
  const copyOf = (scene) => {
    const prev = [frame("s", scene)];
    const dups = [{ ...structuredClone(prev[0]), id: "s-copy", x: 10, y: 10, version: 1, versionNonce: 99 }];
    const r = cp.fixDuplicates({ next: [...prev, ...dups], prev, dupToOrig: new Map([["s-copy", "s"]]), originals: new Map([["s", prev[0]]]), newId: () => "n1", random: () => 0.5 });
    return r.elements.find((e) => e.id === "s-copy").customData.canvas.verso.scene;
  };
  test("off stays off", () => noVision(copyOf({ version: 1, grid: GRID }), "copy of a scene with no vision"));
  test("on stays on, with its settings", () => {
    const s = copyOf({ version: 1, grid: GRID, vision: { scope: "party", live: true } });
    assert.deepEqual(s.vision, { scope: "party", live: true });
  });
});

describe("the demo vaults' boards", () => {
  test("no scene in a .canvas of demo-vault or demo-vault-en has vision", () => {
    const root = new URL("../../../", import.meta.url).pathname;
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith(".canvas") ? [`${d}/${e.name}`] : []));
    for (const v of ["demo-vault", "demo-vault-en"]) {
      for (const f of walk(root + v)) {
        const j = JSON.parse(readFileSync(f, "utf8"));
        for (const n of j.nodes ?? []) if (n.verso?.scene) assert.equal("vision" in n.verso.scene, false, `${f}: ${n.id}`);
      }
    }
  });
});

describe("the switch is never disabled for want of a map", () => {
  test("no scene kind lacks the prerequisite: the word is gone and the field takes no hasMap", async () => {
    for (const lang of ["pt-BR", "en"]) assert.equal("needsMap" in vw.visionStrings(lang), false, lang);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const html = renderToStaticMarkup(createElement(vf.SceneVisionFields, { vs: vw.visionStrings("en"), value: null, onChange: () => {} }));
    assert.doesNotMatch(html, /disabled/);
    assert.ok(html.includes(vw.visionStrings("en").visionHint));
  });
});
