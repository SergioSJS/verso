// The points of another board a point can lead to (the play test of
// 2026-12-22), the parts with no DOM: each named by its cell, and one made in
// the middle of a scene, off its walls and its other points, the rest of the
// file as it was.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleportFarPoints.ts", "src/board/teleportStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportFarPoints",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const { farScenes, withMiddlePoint } = await import("./.bundles/teleportFarPoints/teleportFarPoints.mjs");
const { teleportStrings } = await import("./.bundles/teleportFarPoints/teleportStrings.mjs");

const GRID = { type: "square", size: 70, origin: [0, 0], snap: true };
const scene = (id, more = {}, x = 0) => ({ id, type: "group", label: id, x, y: 0, width: 1400, height: 700, color: "4", verso: { other: 1, scene: { version: 1, grid: GRID, odd: "kept", ...more } } });
const made = (doc, id) => {
  const r = withMiddlePoint(doc, id, () => 0.5);
  return r && { ...r, at: r.doc.nodes.find((n) => n.id === id).verso.scene.teleports.at(-1).at };
};

describe("The points of another board", () => {
  test("each by the column and row of its cell, from the scene's corner", () => {
    const list = farScenes({ nodes: [scene("sala", { teleports: [{ id: "a", at: [1155, 455] }, { id: "b", at: [35, 35] }] }, 5000), { id: "n", type: "text", text: "x" }] });
    assert.deepEqual(list, [{ scene: "sala", sceneName: "sala", points: [{ id: "a", cell: [17, 7] }, { id: "b", cell: [1, 1] }] }]);
  });
  test("a grid moved off the corner counts the cut cell as the first; a hex, a turned or no grid is not counted", () => {
    const one = (grid) => farScenes({ nodes: [scene("s", { grid, teleports: [{ id: "a", at: [100, 100] }] })] })[0].points[0].cell;
    assert.deepEqual(one({ ...GRID, origin: [20, 0] }), [3, 2]);
    assert.equal(one({ ...GRID, type: "hex-pointy" }), null);
    assert.equal(one({ ...GRID, angle: 10 }), null);
    assert.equal(one(undefined), null);
  });
  test("a point made in the middle: a cell's centre, an arrival, hidden, nothing else changed", () => {
    const doc = { nodes: [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 1, height: 1 }, scene("sala")], edges: [], verso: { version: 1 } };
    const before = structuredClone(doc);
    const r = made(doc, "sala");
    assert.match(r.id, /^tp-[0-9a-f]{8}$/);
    assert.equal(r.at[0] % 70, 35);
    assert.equal(r.at[1] % 70, 35);
    assert.ok(Math.abs(r.at[0] - 700) <= 35 && Math.abs(r.at[1] - 350) <= 35, `${r.at}`);
    assert.deepEqual(doc, before, "the file read is not changed in place");
    const want = structuredClone(before);
    want.nodes[1].verso.scene.teleports = [{ id: r.id, at: r.at }];
    assert.deepEqual(r.doc, want);
  });
  test("off a wall, another point and a scene that stands in the middle", () => {
    const walls = { version: 1, segments: [{ id: "w", line: [735, 0, 735, 700] }, { id: "v", line: [665, 0, 665, 700] }] };
    assert.ok(![735, 665].includes(made({ nodes: [scene("s", { walls })] }, "s").at[0]));
    const first = made({ nodes: [scene("s")] }, "s").at;
    assert.notDeepEqual(made({ nodes: [scene("s", { teleports: [{ id: "a", at: first }] })] }, "s").at, first);
    const inner = { ...scene("in"), x: 560, y: 210, width: 280, height: 280 };
    const [x, y] = made({ nodes: [scene("s"), inner] }, "s").at;
    assert.ok(x < 560 || x > 840 || y < 210 || y > 490, `${x},${y}`);
  });
  test("a scene full of points, or not there: none", () => {
    const teleports = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, at: [5 + (i % 20) * 70, 5 + Math.floor(i / 20) * 70] }));
    assert.equal(withMiddlePoint({ nodes: [scene("s", { teleports })] }, "s"), null);
    assert.equal(withMiddlePoint({ nodes: [scene("s")] }, "zz"), null);
    assert.equal(withMiddlePoint(null, "s"), null);
  });
  test("who does not see the board, in both languages", () => {
    const pt = teleportStrings("pt-BR");
    assert.equal(pt.farBlind([], "Catacumba"), "");
    assert.equal(pt.farBlind(["Bia"], "Catacumba"), "Bia não vê Catacumba: para o token de Bia este ponto é uma casa comum.");
    assert.equal(pt.farBlind(["Ana", "Bia"], "Catacumba"), "Ana e Bia não veem Catacumba: para os tokens de Ana e Bia este ponto é uma casa comum.");
    assert.equal(teleportStrings("en").farBlind(["Bia"], "Catacumba"), "Bia does not see Catacumba: to the token of Bia this point is an ordinary cell.");
  });
});
