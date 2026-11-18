// A picture's bytes downloaded once for every use the window makes of them
// together (pictureBlob.ts; the real server's measure of 2026-11-18: each
// map downloaded three times per open, 22.8 MB): one download shared while
// held, a failed read not held, the bytes let go after a while and at
// sign-out.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/pictureBlob.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/pictureBlob",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});

globalThis.window = globalThis;
const asked = [];
let fail = false;
globalThis.fetch = async (src) => {
  asked.push(src);
  if (fail) return new Response("", { status: 404 });
  return new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200 });
};
const { pictureBlob, pictureBlobStats, dropPictureBlobs, HOLD_MS } = await import("./.bundles/pictureBlob/pictureBlob.mjs");

test("three uses of one picture make one download, the same bytes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  asked.length = 0;
  const [a, b, c] = await Promise.all([pictureBlob("/f/x/mapa.png"), pictureBlob("/f/x/mapa.png"), pictureBlob("/f/x/mapa.png")]);
  assert.equal(asked.length, 1);
  assert.equal(a, b);
  assert.equal(b, c);
  assert.equal(a.size, 3);
  // Another picture is its own download.
  await pictureBlob("/f/x/torre.png");
  assert.equal(asked.length, 2);
  // Let go a while after the last ask: asked again, downloaded again.
  t.mock.timers.tick(HOLD_MS + 1);
  assert.equal(pictureBlobStats().held, 0);
  await pictureBlob("/f/x/mapa.png");
  assert.equal(asked.length, 3);
  dropPictureBlobs();
  assert.equal(pictureBlobStats().held, 0);
});

test("a read that failed (a file not arrived yet) is not held", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  asked.length = 0;
  fail = true;
  assert.equal(await pictureBlob("/f/x/novo.png"), null);
  await Promise.resolve();
  fail = false;
  const got = await pictureBlob("/f/x/novo.png");
  assert.equal(asked.length, 2);
  assert.equal(got?.size, 3);
  dropPictureBlobs();
});
