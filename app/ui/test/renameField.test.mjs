// The name field of a rename (the tree's, ADR 0057's boards and every other
// file): it shows the name without the file's own extension, and what is
// typed keeps it — typed with it or not, never twice (the scenario test of
// 2026-11-22: "X.canvas" typed gave "X.canvas.canvas").

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: 'export * from "./src/paths";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/renameField.test-bundle.mjs",
  logLevel: "error",
});
const p = await import("./.bundles/renameField.test-bundle.mjs");

test("the field shows a file's name without its own extension", () => {
  assert.equal(p.renameField("Mapas/Vila.canvas"), "Vila");
  assert.equal(p.renameField("Notas/Ana.md"), "Ana");
  assert.equal(p.renameField("Mapas/Vila de Pedravale.PNG"), "Vila de Pedravale");
  assert.equal(p.renameField("LEIAME"), "LEIAME");
});

test("what is typed keeps the file's own extension, typed or not, never twice", () => {
  assert.equal(p.renamedPath("Masmorra/Masmorra.canvas", "Cripta"), "Masmorra/Cripta.canvas");
  assert.equal(p.renamedPath("Masmorra/Masmorra.canvas", "Cripta.canvas"), "Masmorra/Cripta.canvas");
  assert.equal(p.renamedPath("Masmorra.canvas", "Cripta.CANVAS"), "Cripta.canvas");
  assert.equal(p.renamedPath("Mapas/Vila.PNG", "Aldeia.png"), "Mapas/Aldeia.PNG");
  // A note's path is named without its `.md`, as the core takes it.
  assert.equal(p.renamedPath("Notas/Ana.md", "Bia.md"), "Notas/Bia");
  assert.equal(p.renamedPath("Notas/Ana.md", "Bia"), "Notas/Bia");
  // Another extension typed is part of the name.
  assert.equal(p.renamedPath("Vila.canvas", "Vila.v2"), "Vila.v2.canvas");
  // Into another folder by a path typed.
  assert.equal(p.renamedPath("Vila.canvas", "Mapas/Vila"), "Mapas/Vila.canvas");
});

test("nothing typed, or the same name, renames nothing", () => {
  assert.equal(p.renamedPath("Vila.canvas", "Vila"), null);
  assert.equal(p.renamedPath("Vila.canvas", "Vila.canvas"), null);
  assert.equal(p.renamedPath("Vila.canvas", "  "), null);
  assert.equal(p.renamedPath("Notas/Ana.md", "Ana"), null);
});
