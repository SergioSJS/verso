// A token gone from a board by a teleport to another (the play test of
// 2026-12-22: "Ana saiu do board · Desfazer" put a second Ana back), the
// parts with no DOM: which of the tokens gone took the stairs, and where to,
// by the place they went from; and the line's words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/stairsTaken.ts", "src/board/dropAskStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/stairsTaken",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const { tookStairs, wentFar } = await import("./.bundles/stairsTaken/stairsTaken.mjs");
const { dropAskStrings } = await import("./.bundles/stairsTaken/dropAskStrings.mjs");

const el = (node, extra = {}) => ({ id: node.id, type: "embeddable", x: node.x, y: node.y, width: node.width, height: node.height, isDeleted: false, customData: { canvas: node }, ...extra });
const FAR = "Mundo/Catacumba.canvas";
const hall = el({ id: "s", type: "group", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: { type: "square", size: 70 }, teleports: [{ id: "a", at: [245, 105], to: "far", board: FAR }, { id: "b", at: [105, 385], to: "c" }, { id: "c", at: [525, 525] }] } } });
const token = (id, x, y, isDeleted = true) => el({ id, type: "file", file: `${id}.md`, x, y, width: 70, height: 70, verso: { token: { size: 1 } } }, { isDeleted });
const stood = (x, y) => new Map([["ana", [x, y, x + 70, y + 70]]]);

describe("A token gone from the board", () => {
  test("from the point that leads to another board, stepped onto then: it went there", () => {
    assert.deepEqual([...tookStairs(["ana"], stood(140, 70), [hall, token("ana", 210, 70)])], [["ana", FAR]]);
  });
  test("deleted where it stood — on that point too —, or from a point of this board: it left", () => {
    assert.equal(tookStairs(["ana"], stood(140, 70), [hall, token("ana", 140, 70)]).size, 0);
    assert.equal(tookStairs(["ana"], stood(210, 70), [hall, token("ana", 210, 70)]).size, 0);
    assert.equal(tookStairs(["ana"], stood(140, 350), [hall, token("ana", 70, 350)]).size, 0);
  });
  test("sent by this window's own move: where it said, once and for a moment", () => {
    const gone = [hall, token("ana", 140, 70)];
    wentFar("ana", FAR, 1000);
    assert.deepEqual([...tookStairs(["ana"], stood(140, 70), gone, 1500)], [["ana", FAR]]);
    assert.equal(tookStairs(["ana"], stood(140, 70), gone, 1600).size, 0);
    wentFar("ana", FAR, 1000);
    assert.equal(tookStairs(["ana"], stood(140, 70), gone, 9000).size, 0);
  });
  test("the words, in both languages", () => {
    assert.equal(dropAskStrings("pt-BR").went(["Ana"], "Catacumba"), "Ana foi para Catacumba");
    assert.equal(dropAskStrings("pt-BR").went(["Ana", "Bia"], "Catacumba"), "2 tokens foram para Catacumba");
    assert.equal(dropAskStrings("en").went(["Ana"], "Catacumba"), "Ana went to Catacumba");
    assert.equal(dropAskStrings("en").went(["Ana", "Bia"], "Catacumba"), "2 tokens went to Catacumba");
  });
});
