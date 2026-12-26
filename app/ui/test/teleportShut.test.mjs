// A player's token on a teleport that does not take it (the play test of
// 2026-12-22), the parts with no DOM: which step is told the game master
// (onto a point leading to a hidden scene of this board, or of another), and
// which is not (a step taken by its point, an ordinary cell, a scene shown),
// and the line's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleportShutModel.ts", "src/board/teleportStrings.ts", "src/board/teleportFar.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportShut",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const { shutScene, farSceneHidden } = await import("./.bundles/teleportShut/teleportShutModel.mjs");
const { teleportStrings } = await import("./.bundles/teleportShut/teleportStrings.mjs");
const { scenesOfCanvas } = await import("./.bundles/teleportShut/teleportFar.mjs");

const GRID = { type: "square", size: 70 };
const scene = (id, x, teleports, more = {}) => ({ id, type: "group", label: id, x, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports }, ...more } });
const board = (secret) => ({
  nodes: [
    scene("cripta", 0, [{ id: "a", at: [245, 105], to: "b" }, { id: "c", at: [105, 385], to: "d" }]),
    scene("torre", 1000, [{ id: "b", at: [245, 245], to: "a" }], secret ? { secret: true } : {}),
    scene("poco", 2000, [{ id: "d", at: [105, 105] }]),
  ],
});
const at = (x, y) => [x, y, x + 70, y + 70];

describe("A step onto a teleport that does not take the token", () => {
  const scenes = scenesOfCanvas(board(true));
  const hidden = (id) => id === "torre";
  test("onto stairs to a hidden scene: that scene", () => {
    assert.equal(shutScene(scenes, hidden, at(140, 70), at(210, 70)), "torre");
  });
  test("onto stairs to a scene they see, onto an ordinary cell, off the stairs: nothing", () => {
    assert.equal(shutScene(scenes, hidden, at(140, 350), at(70, 350)), null);
    assert.equal(shutScene(scenes, hidden, at(70, 70), at(140, 70)), null);
    assert.equal(shutScene(scenes, hidden, at(210, 70), at(280, 70)), null);
  });
  test("a token a point took stands on the far end: nothing, though it leads back to a hidden scene", () => {
    assert.equal(shutScene(scenes, (id) => id === "cripta", at(140, 70), at(1210, 210)), null);
  });
  test("a hidden scene of another board, by its file", () => {
    assert.equal(farSceneHidden(JSON.stringify(board(true)), "b"), "torre");
    assert.equal(farSceneHidden(JSON.stringify(board(false)), "b"), null);
    assert.equal(farSceneHidden(JSON.stringify(board(true)), "zz"), null);
    assert.equal(farSceneHidden("{", "b"), null);
  });
  test("the words, in both languages", () => {
    const pt = teleportStrings("pt-BR");
    const en = teleportStrings("en");
    assert.equal(pt.shutScene("Ana", "Torre"), "Ana parou no teleporte para a cena Torre, que está escondida: para os jogadores é uma casa comum.");
    assert.equal(en.shutScene("Ana", "Torre"), "Ana stopped on the teleport to the scene Torre, which is hidden: to the players it is an ordinary cell.");
    assert.equal(pt.shutBoard("Ana", "Catacumba", ["Bia"]), "Ana parou no teleporte para Catacumba, que Bia não vê: ali é uma casa comum.");
    assert.equal(pt.shutBoard("Ana", "Catacumba", ["Bia", "Caio"]), "Ana parou no teleporte para Catacumba, que Bia e Caio não veem: ali é uma casa comum.");
    assert.equal(en.shutBoard("Ana", "Catacumba", ["Bia", "Caio"]), "Ana stopped on the teleport to Catacumba, which Bia and Caio do not see: there it is an ordinary cell.");
  });
});
