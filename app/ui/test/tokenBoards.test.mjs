// The boards named before a character's note goes to the bin
// (tokenBoardsLine.ts; the play test of 2026-12-22).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({ entryPoints: ["src/tokenBoardsLine.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/tokenBoards", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { holdsToken, tokenBoardsLine } = await import("./.bundles/tokenBoards/tokenBoardsLine.mjs");

const board = (file, verso) => JSON.stringify({ nodes: [{ id: "a", type: "text", text: "x" }, { id: "b", type: "file", file, ...(verso ? { verso } : {}) }] });

test("a token of the note, not its card, and not another's token", () => {
  const notes = new Set(["Bia.md"]);
  assert.equal(holdsToken(board("Bia.md", { token: { size: 1 } }), notes), true);
  assert.equal(holdsToken(board("Bia.md"), notes), false);
  assert.equal(holdsToken(board("Ana.md", { token: { size: 1 } }), notes), false);
  for (const broken of ["", "{", "[]", '{"nodes":[null]}', '{"nodes":3}']) assert.equal(holdsToken(broken, notes), false, broken);
});

test("the boards by name, three at most, in both languages; none, nothing said", () => {
  assert.equal(tokenBoardsLine([], false, "pt-BR"), "");
  assert.match(tokenBoardsLine(["Ponte"], false, "pt-BR"), /^É um token em 1 quadro \(Ponte\):/);
  assert.match(tokenBoardsLine(["A", "B", "C"], false, "pt-BR"), /em 3 quadros \(A, B e C\)/);
  assert.match(tokenBoardsLine(["A", "B", "C", "D", "E"], true, "pt-BR"), /^Há tokens destas notas em 5 quadros \(A, B, C e mais 2\)/);
  assert.match(tokenBoardsLine(["A", "B"], false, "en"), /^It is a token on 2 boards \(A and B\)/);
});
