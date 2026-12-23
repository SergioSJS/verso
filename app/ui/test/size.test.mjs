// The size of the window's letters and icons (src/screen/size.ts): a
// tablet's an eighth larger than the desktop's — "everything so tiny" on the
// maintainer's iPad, "gigantic" a quarter larger (2026-12-23) — and the
// person's own zoom over either.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: 'export * from "./src/screen/size";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/size.test-bundle.mjs",
  logLevel: "error",
});
const { sizes, TABLET_MEDIA } = await import("./.bundles/size.test-bundle.mjs");

test("the desktop and the phone keep their size, a tablet's is larger, and the zoom is over either", () => {
  assert.deepEqual(sizes(false, 1), { rem: 15, icon: 1 });
  assert.deepEqual(sizes(true, 1), { rem: 17, icon: 1.15 });
  assert.deepEqual(sizes(false, 1.2), { rem: 18, icon: 1.2 });
  assert.deepEqual(sizes(true, 0.8), { rem: 13.6, icon: 0.92 });
});

test("the style sheet's tablet is the same one", () => {
  const css = readFileSync(new URL("../css/touch.css", import.meta.url), "utf8");
  assert.ok(css.includes(`@media ${TABLET_MEDIA} {`));
});
