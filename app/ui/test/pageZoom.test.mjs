// The page's own zoom held at 1 in the app on an iPad or iPhone
// (screen/viewport.ts, heldZoom): left and come back to, the web view kept
// the zoom of the picture iPadOS takes of the app sideways, and drew no tab,
// no scene button and no rail of tools (the maintainer's iPad, 2026-12-23).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window = { addEventListener() {} };
globalThis.document = { body: null };
const { heldZoom, iosApp } = await import("../src/screen/viewport.ts");

const line = /<meta name="viewport" content="([^"]+)">/.exec(readFileSync(new URL("../index.html", import.meta.url), "utf8"))[1];

test("the page's own line, held: the rest of it is kept, and twice is once", () => {
  assert.equal(line, "width=device-width, initial-scale=1, viewport-fit=cover");
  const held = heldZoom(line);
  assert.equal(held, "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover");
  assert.equal(heldZoom(held), held);
});

test("in the app on an iPad or iPhone, and nowhere else", () => {
  assert.equal(iosApp(true, "MacIntel", 5), true, "an iPad's web view says Mac");
  assert.equal(iosApp(true, "iPhone", 5), true);
  assert.equal(iosApp(true, "MacIntel", 0), false, "the Mac's app");
  assert.equal(iosApp(true, "Linux aarch64", 5), false, "Android");
  assert.equal(iosApp(false, "MacIntel", 5), false, "a browser on an iPad: the reader's own pinch");
});
