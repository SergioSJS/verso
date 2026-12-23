// What an embed of a block renders (spec Q3, Q21): the block's lines with
// the depth they had in the note taken off, so a nested item is a list and
// not an indented code block.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: `export { dedent, blockOfTarget, lineOfPart } from "./src/blockEmbed";`,
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/blockEmbed.test-bundle.mjs",
  logLevel: "error",
  // The bindings reach the host; nothing here calls them.
  external: ["@tauri-apps/*"],
});
const { dedent, blockOfTarget, lineOfPart } = await import("./.bundles/blockEmbed.test-bundle.mjs");

test("a nested item loses its depth, its children keep theirs", () => {
  // What is left of an indent is written as spaces: a tab was four columns.
  assert.equal(dedent(["\t- filho ^tab", "\t\t- neto"]), "- filho ^tab\n    - neto");
  assert.equal(dedent(["    - c ^c", "        - d"]), "- c ^c\n    - d");
});

test("a block at the margin, or a blank line in it, is left as it is", () => {
  assert.equal(dedent(["- um ^solto", "", "  - dentro"]), "- um ^solto\n\n  - dentro");
  assert.equal(dedent(["| a |", "| - |"]), "| a |\n| - |");
  assert.equal(dedent([]), "");
});

test("a line indented less than the first loses all of its indent", () => {
  assert.equal(dedent(["\t\t- neto ^n", "\t- fora"]), "- neto ^n\n- fora");
});

test("tabs and spaces are measured in columns, as the parser reads them", () => {
  // Two spaces, then a tab: the tab reaches column 4, two more than the
  // parent's indent, so the child stays a child.
  assert.equal(dedent(["  - b ^b", "\t- c"]), "- b ^b\n  - c");
  assert.equal(dedent(["\t- b ^b", "      - c"]), "- b ^b\n  - c");
  // A tab left after the cut is written as the columns it had.
  assert.equal(dedent(["  - b ^b", "  \t  - c"]), "- b ^b\n    - c");
});

test("the id of an embed's target", () => {
  assert.equal(blockOfTarget("Nota#^abc-1"), "abc-1");
  assert.equal(blockOfTarget("Nota#^abc|alias"), "abc");
  assert.equal(blockOfTarget("Nota#Título"), null);
});

test("the line where a part begins: a heading as it is read, a block by its id, never one inside code", () => {
  const text = ["# Castelo", "```", "## Cripta", "```", "## *Porão* ^p", "vento ^torre", "", "## A sala ##", "corujas ^torre"].join("\n");
  assert.equal(lineOfPart(text, "Porão"), 5);
  assert.equal(lineOfPart(text, "a sala"), 8);
  assert.equal(lineOfPart(text, "a-sala"), 8);
  assert.equal(lineOfPart(text, "Cripta"), null, "in a code block");
  assert.equal(lineOfPart(text, "^torre"), 9, "the last of two");
  assert.equal(lineOfPart(text, "^nada"), null);
  assert.equal(lineOfPart(text.replaceAll("\n", "\r\n"), "Porão"), 5);
});
