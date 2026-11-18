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

// A board's maps asked for as its file is read (mapsEarly.ts; the real
// server's measure of 2026-11-18: 2.7 s of a first open before a map's first
// byte was asked for): the core asked once per map, its answer kept for the
// card's first ask; the pictures asked for only once the board's module has
// come, the smallest first, downloaded by the copy's worker one at a time;
// never a map the core cuts into tiles, nor a file this window may not read.
globalThis.location = new URL("http://mesa.test/board");
const posted = [];
let worker = null;
globalThis.Worker = class {
  constructor() {
    worker = this;
  }
  postMessage(m) {
    posted.push(m);
  }
  addEventListener(type, fn) {
    if (type === "message") this.said = fn;
  }
  terminate() {}
};
await esbuild.build({
  entryPoints: ["src/board/mapsEarly.ts", "src/board/pictureCopy.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/mapsEarly",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { askMapsEarly, takeEarlyMap, mapFiles } = await import("./.bundles/mapsEarly/mapsEarly.mjs");
const { copyWorkerCode } = await import("./.bundles/mapsEarly/pictureCopy.mjs");

const board = JSON.stringify({
  nodes: [
    { id: "a", type: "file", file: "Mapas/Grande.png", x: 0, y: 0, width: 10, height: 10, verso: { map: true } },
    { id: "b", type: "file", file: "Mapas/Pequeno.png", x: 0, y: 0, width: 10, height: 10, verso: { map: true } },
    { id: "c", type: "file", file: "Mapas/Cortado.png", x: 0, y: 0, width: 10, height: 10, verso: { map: true } },
    { id: "d", type: "file", file: "Mapas/Escondido.png", x: 0, y: 0, width: 10, height: 10, verso: { map: true } },
    { id: "e", type: "file", file: "Notas/Retrato.png", x: 0, y: 0, width: 10, height: 10 },
    { id: "f", type: "file", file: "Mapas/Pequeno.png", x: 0, y: 0, width: 10, height: 10, verso: { map: true } },
  ],
  edges: [],
});
const info = (state) => ({ state, width: 2048, height: 1536, tile: 256, levels: 4, done: 0, total: 0, message: "" });
const settle = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r));
};

test("only the pictures marked as maps, once each", () => {
  assert.deepEqual(mapFiles(board), ["Mapas/Grande.png", "Mapas/Pequeno.png", "Mapas/Cortado.png", "Mapas/Escondido.png"]);
  assert.deepEqual(mapFiles("not a board"), []);
});

test("a board's maps: asked of the core at once, their pictures after the module, smallest first, by the copy's worker", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  asked.length = 0;
  const opened = [];
  let moduleCame;
  const after = new Promise((r) => (moduleCame = r));
  const sizes = { "Mapas/Grande.png": 4_800_000, "Mapas/Pequeno.png": 2_800_000, "Mapas/Cortado.png": 90_000_000 };
  askMapsEarly(board, {
    open: async (p) => {
      opened.push(p);
      return info(p === "Mapas/Cortado.png" ? "ready" : "whole");
    },
    // A player's map she does not see is not listed for her window.
    exists: (p) => p !== "Mapas/Escondido.png",
    src: (p) => `/f/x/${p}`,
    size: (p) => sizes[p] ?? null,
    after,
  });
  // The core is asked at once, for every map this window may read.
  assert.deepEqual(opened, ["Mapas/Pequeno.png", "Mapas/Grande.png", "Mapas/Cortado.png"]);
  // Nothing downloaded while the board's module is on its way.
  await settle();
  assert.deepEqual(posted, []);
  moduleCame();
  await settle();
  // Smallest first, by its whole address, for the worker to download; the
  // map the core cuts into tiles never whole; nothing by the window.
  assert.deepEqual(
    posted.map((m) => m.url),
    ["http://mesa.test/f/x/Mapas/Pequeno.png", "http://mesa.test/f/x/Mapas/Grande.png"],
  );
  assert.deepEqual(asked, []);
  // The card's first ask takes the core's answer; a later one asks again.
  const got = takeEarlyMap("Mapas/Grande.png");
  assert.equal((await got).state, "whole");
  assert.equal(takeEarlyMap("Mapas/Grande.png"), undefined);
  assert.equal(takeEarlyMap("Mapas/Escondido.png"), undefined);
  // A download the worker could not make is made by the window.
  worker.said({ data: { id: posted[0].id, blob: null } });
  await settle();
  assert.deepEqual(asked, ["/f/x/Mapas/Pequeno.png"]);
  dropPictureBlobs();
});

test("the copy's worker downloads one picture at a time, and hands each over as it comes", async () => {
  const out = [];
  const gates = [];
  const fetched = [];
  const self = { postMessage: (m) => out.push(m) };
  const fetch = (url) => {
    fetched.push(url);
    return new Promise((r) => gates.push(() => r({ ok: true, blob: async () => ({ type: "text/plain" }) })));
  };
  new Function("self", "fetch", copyWorkerCode())(self, fetch);
  self.onmessage({ data: { id: 1, url: "http://mesa.test/a.png", width: 800 } });
  self.onmessage({ data: { id: 2, url: "http://mesa.test/b.png", width: 800 } });
  await settle();
  assert.deepEqual(fetched, ["http://mesa.test/a.png"]);
  gates.shift()();
  await settle();
  // The first's bytes handed over (and, not a picture, no copy); the next
  // download begins only now.
  assert.deepEqual(out.map((m) => [m.id, "blob" in m ? "bytes" : "copy"]), [
    [1, "bytes"],
    [1, "copy"],
  ]);
  assert.deepEqual(fetched, ["http://mesa.test/a.png", "http://mesa.test/b.png"]);
  gates.shift()();
  await settle();
  assert.equal(out.length, 4);
});
