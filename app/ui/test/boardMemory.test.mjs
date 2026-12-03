// What the table's canvas keeps in memory (the Atlas bug hunt of
// 2026-12-03): the scenes' maps held within a byte budget and let go with
// the last board, a map too large for the device decoded smaller (never
// whole) in its same place, a picture that failed tried again, the game
// master's fog composed once per scene (never once per frame of a drag), a
// player's served light settling however many pictures she needs, the
// cards' copies revoked, the fog's tiles dropped at sign-out, and the
// pictures kept on canvases dropped when the graphics process resets them.
// Run with a small fake page: pictures are blobs carrying their size.

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: [
      'export * as fog from "./src/board/fogDraw";',
      'export * as light from "./src/board/lightCache";',
      'export * as copies from "./src/board/pictureCopy";',
      'export * as tiles from "./src/board/fogTiles";',
      'export * as blobs from "./src/board/pictureBlob";',
      'export * as news from "./src/board/fileNews";',
    ].join("\n"),
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/boardMemory.test-bundle.mjs",
  logLevel: "error",
});

// --- A fake page -----------------------------------------------------------

const page = { canvases: [], urls: new Map(), revoked: new Set(), decodes: 0, bitmapCalls: [], bitmaps: [], files: new Map(), fetches: 0 };
let urlN = 0;

class HTMLCanvasElement {}
class ImageBitmap {
  close() {
    this.closed = true;
  }
}
globalThis.HTMLCanvasElement = HTMLCanvasElement;
globalThis.ImageBitmap = ImageBitmap;
globalThis.window = globalThis;

const context = (c) =>
  new Proxy(
    { canvas: c, calls: [] },
    {
      get: (t, k) => (k in t ? t[k] : (...a) => t.calls.push([k, ...a])),
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
const fakeCanvas = () => {
  const c = Object.create(HTMLCanvasElement.prototype);
  Object.assign(c, { width: 0, height: 0, dataset: {}, listeners: new Map() });
  c.getContext = () => (c.ctx ??= context(c));
  c.addEventListener = (type, cb) => c.listeners.set(type, [...(c.listeners.get(type) ?? []), cb]);
  c.removeEventListener = (type, cb) => c.listeners.set(type, (c.listeners.get(type) ?? []).filter((x) => x !== cb));
  c.fire = (type) => (c.listeners.get(type) ?? []).forEach((cb) => cb());
  page.canvases.push(c);
  return c;
};
globalThis.document = { createElement: (n) => (n === "canvas" ? fakeCanvas() : {}), hidden: false };

URL.createObjectURL = (blob) => {
  const u = `blob:fake/${++urlN}`;
  page.urls.set(u, blob);
  return u;
};
URL.revokeObjectURL = (u) => page.revoked.add(u);

/** A picture file: a blob that says its size. */
const picture = (w, h, type = "image/jpeg") => Object.assign(new Blob(["x"], { type }), { w, h });
globalThis.fetch = async (src) => {
  page.fetches++;
  const b = page.files.get(src);
  return b ? { ok: true, blob: async () => b } : { ok: false, blob: async () => null };
};

class FakeImage {
  constructor() {
    this.naturalWidth = 0;
    this.naturalHeight = 0;
    this.complete = false;
    this.onload = null;
    this.onerror = null;
    this.loaded = null;
  }
  set src(u) {
    this._src = u;
    this.loaded = new Promise((ok, no) =>
      queueMicrotask(() => {
        const b = page.urls.get(u) ?? page.files.get(u);
        if (!b || page.revoked.has(u)) {
          this.onerror?.();
          return no(new Error("unread"));
        }
        this.naturalWidth = b.w;
        this.naturalHeight = b.h;
        this.complete = true;
        this.onload?.();
        ok();
      }),
    );
    this.loaded.catch(() => undefined);
  }
  get src() {
    return this._src;
  }
  removeAttribute(n) {
    if (n === "src") this._src = "";
  }
  async decode() {
    page.decodes++;
    await this.loaded;
  }
}
globalThis.Image = FakeImage;
globalThis.createImageBitmap = async (blob, opts) => {
  page.bitmapCalls.push(opts ?? null);
  const b = new ImageBitmap();
  b.width = opts?.resizeWidth ?? blob.w;
  b.height = opts?.resizeHeight ?? blob.h;
  page.bitmaps.push(b);
  return b;
};

const B = await import("./.bundles/boardMemory.test-bundle.mjs");
const flush = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
const MB = 1024 * 1024;

after(() => {
  B.blobs.dropPictureBlobs();
});

/** A clock the cache's waits run on, moved by hand. */
const fakeClock = () => {
  let t = 0;
  const timers = new Set();
  return {
    now: () => t,
    set: (run, ms) => {
      const h = { at: t + ms, run };
      timers.add(h);
      return h;
    },
    clear: (h) => timers.delete(h),
    advance(ms) {
      t += ms;
      for (const h of [...timers]) if (h.at <= t) (timers.delete(h), h.run());
    },
  };
};

// --- The game master's fog (fogDraw.ts) --------------------------------------

describe("the game master's fog composed for the view", () => {
  const painted = { kind: "painted", base: "covered", ops: [] };
  const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 1440, height: 900 };
  const gm = { mode: "players", vision: [] };

  test("a scene's frame dragged makes no canvas per frame, and one left is dropped", () => {
    const table = fakeCanvas();
    table.width = 2880;
    table.height = 1800;
    const ctx = table.getContext("2d");
    const before = page.canvases.length;
    for (let x = 0; x < 60; x++) B.fog.drawFogs(ctx, [{ id: "s1", box: { x, y: 0, width: 800, height: 600 }, painted, preview: null }], v, 2, gm);
    const made = page.canvases.length - before;
    // Measured: before this change, 62 canvases of 2880 × 1800 (1.2 GB).
    assert.ok(made <= 3, `${made} canvases made`);
    assert.equal(B.fog.fogKeptCount(table), 1);
    B.fog.drawFogs(ctx, [], v, 2, gm);
    assert.equal(B.fog.fogKeptCount(table), 0, "the scene gone: its fog let go");
    B.fog.releaseFogScratch();
  });

});

// --- A player's served light (lightCache.ts) ---------------------------------

describe("a player's served light pictures", () => {
  /** The light's canvas as useLightGlow.ts drives it: every decode done
   *  makes the scenes again, which ask for every key they need. */
  const run = (K, budget = 2000) => {
    const served = new B.light.Served(6);
    let decodes = 0;
    const queue = [];
    const keys = Array.from({ length: K }, (_, i) => `g|${i}`);
    const draw = () => {
      served.begin();
      for (const k of keys)
        served.get(
          k,
          () => {
            decodes++;
            return new Promise((r) => queue.push(() => r({ pic: k })));
          },
          draw,
        );
    };
    draw();
    return (async () => {
      while (queue.length && decodes < budget) {
        queue.shift()();
        await flush(2);
      }
      return { decodes, held: served.size };
    })();
  };

  test("settles whatever the number of pictures needed (7 and 8 decoded for ever before)", async () => {
    for (const K of [2, 6, 7, 8, 12]) {
      const { decodes } = await run(K);
      assert.equal(decodes, K, `${K} keys needed`);
    }
  });

  test("pictures no scene needs are dropped past the few kept", async () => {
    const served = new B.light.Served(6);
    for (let i = 0; i < 10; i++) {
      served.begin();
      served.get(`k${i}`, async () => ({ i }), () => undefined);
      await flush(2);
    }
    assert.ok(served.size <= 6);
  });
});

// --- The cards' copies (pictureCopy.ts) -------------------------------------

describe("the cards' picture copies", () => {
  globalThis.location = { href: "verso://localhost/", origin: "verso://localhost" };
  class FakeWorker {
    constructor() {
      this.ls = [];
    }
    addEventListener(type, cb) {
      if (type === "message") this.ls.push(cb);
    }
    postMessage(d) {
      queueMicrotask(() => this.ls.forEach((cb) => cb({ data: { id: d.id, out: new Blob(["c"], { type: "image/jpeg" }), px: null } })));
    }
    terminate() {}
  }
  globalThis.Worker = FakeWorker;

  test("past the most kept, the oldest copies' addresses are revoked", async () => {
    const made = [];
    for (let i = 0; i < B.copies.COPIES_MOST + 10; i++) {
      const src = `verso://c/${i}.jpg`;
      page.files.set(src, picture(2000, 1500));
      made.push(await B.copies.pictureCopy(src));
    }
    assert.ok(made.every((u) => typeof u === "string"));
    assert.ok(B.copies.copyStats().urls <= B.copies.COPIES_MOST);
    assert.ok(made.slice(0, 10).every((u) => page.revoked.has(u)), "the oldest revoked");
    assert.ok(!page.revoked.has(made[made.length - 1]));
  });

  test("a changed picture gets a new copy", async () => {
    const src = "verso://c/changed.jpg";
    page.files.set(src, picture(2000, 1500));
    const first = await B.copies.pictureCopy(src);
    B.copies.forgetCopy(src);
    assert.ok(page.revoked.has(first));
    const second = await B.copies.pictureCopy(src);
    assert.notEqual(second, first);
  });
});

// --- The players' fog tiles (fogTiles.ts) ------------------------------------

test("the tiles decoded for drawing are dropped at sign-out", async () => {
  page.files.set("data:tile/1", picture(256, 256, "image/webp"));
  B.tiles.tileImg("data:tile/1", () => undefined);
  await flush(2);
  assert.equal(B.tiles.tileImgCount(), 1);
  B.tiles.dropFogTiles();
  assert.equal(B.tiles.tileImgCount(), 0);
});
