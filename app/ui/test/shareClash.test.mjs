// A grant by e-mail to an account whose display name another person at the
// table already has goes through, and the game master is told so where he
// granted it (ADR 0074, decided 2026-12-06): the share dialog's line and the
// web members' line add "there is already a <name> at this table" to what
// they say, in both languages.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: `export * as share from "./src/shareStrings"; export * as web from "./src/web/strings";`,
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/shareClash.test-bundle.mjs",
  logLevel: "error",
});
const { share, web } = await import("./.bundles/shareClash.test-bundle.mjs");

test("a grant with no clash says only what it did", () => {
  assert.equal(share.withClash("Saved.", null), "Saved.");
  assert.equal(share.withClash("Saved.", undefined), "Saved.");
  assert.equal(share.withClash("Saved.", ""), "Saved.");
});

test("a grant whose name another person at the table has says so, naming her", () => {
  const said = share.withClash("Shared with ana@casa.lan.", "Ana");
  assert.ok(said.startsWith("Shared with ana@casa.lan."), said);
  assert.ok(said.includes("Ana"), said);
  assert.ok(said.length > "Shared with ana@casa.lan.".length + "Ana".length, said);
});

test("both languages of both windows say the clash with the name in it", () => {
  for (const words of [share.shareWords.pt, share.shareWords.en, web.webWords.pt, web.webWords.en]) {
    const said = words.nameClash("Zq Ana");
    assert.ok(said.includes("Zq Ana"), said);
  }
  assert.notEqual(share.shareWords.pt.nameClash("A"), share.shareWords.en.nameClash("A"));
  assert.notEqual(web.webWords.pt.nameClash("A"), web.webWords.en.nameClash("A"));
});
